// Package main — High-performance AI Router Core written in Go.
//
// This is a sidecar process that handles the hot path of request routing
// with sub-millisecond latency. It communicates with the main TypeScript
// application via HTTP/gRPC for:
//
// 1. Fast provider selection based on cached signal weights
// 2. Request queuing and rate limiting
// 3. Circuit breaker pattern for provider failover
// 4. Real-time metrics collection
// 5. Health check orchestration
//
// Architecture:
//   TypeScript App (tRPC) → Go Router Core (HTTP :9090) → AI Providers
//
// The Go core handles the latency-critical routing decisions while
// the TypeScript app handles UI, LLM-based analysis, and database operations.
package main

import (
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os"
	"sync"
	"time"
)

// ─── Configuration ─────────────────────────────────────────────────

type Config struct {
	Port            int    `json:"port"`
	MetricsPort     int    `json:"metricsPort"`
	MaxProviders    int    `json:"maxProviders"`
	HealthInterval  int    `json:"healthIntervalSec"`
	CircuitBreaker  CBConfig `json:"circuitBreaker"`
}

type CBConfig struct {
	FailureThreshold   int `json:"failureThreshold"`
	RecoveryTimeoutSec int `json:"recoveryTimeoutSec"`
	HalfOpenMaxCalls   int `json:"halfOpenMaxCalls"`
}

var defaultConfig = Config{
	Port:           9090,
	MetricsPort:    9091,
	MaxProviders:   100,
	HealthInterval: 30,
	CircuitBreaker: CBConfig{
		FailureThreshold:   5,
		RecoveryTimeoutSec: 60,
		HalfOpenMaxCalls:   3,
	},
}

// ─── Provider Model ────────────────────────────────────────────────

type ProviderState int

const (
	ProviderActive ProviderState = iota
	ProviderInactive
	ProviderError
	ProviderCircuitOpen
	ProviderCircuitHalfOpen
)

type Provider struct {
	ID               int           `json:"id"`
	Name             string        `json:"name"`
	Type             string        `json:"type"`
	Model            string        `json:"model"`
	BaseURL          string        `json:"baseUrl"`
	Priority         int           `json:"priority"`
	State            ProviderState `json:"state"`
	AvgLatencyMs     float64       `json:"avgLatencyMs"`
	AvgScore         float64       `json:"avgScore"`
	TotalRequests    int64         `json:"totalRequests"`
	ErrorRate        float64       `json:"errorRate"`
	CostPerInputTok  float64       `json:"costPerInputToken"`
	CostPerOutputTok float64       `json:"costPerOutputToken"`
	RateLimit        int           `json:"rateLimit"`

	// Circuit breaker state
	ConsecutiveFailures int       `json:"consecutiveFailures"`
	LastFailure         time.Time `json:"lastFailure"`
	HalfOpenCalls       int       `json:"halfOpenCalls"`

	// Rate limiter state
	RequestsThisMinute int       `json:"requestsThisMinute"`
	MinuteResetAt      time.Time `json:"minuteResetAt"`

	mu sync.RWMutex
}

// ─── Router Core ───────────────────────────────────────────────────

type RouterCore struct {
	providers map[int]*Provider
	config    Config
	metrics   *MetricsCollector
	mu        sync.RWMutex
}

func NewRouterCore(config Config) *RouterCore {
	return &RouterCore{
		providers: make(map[int]*Provider),
		config:    config,
		metrics:   NewMetricsCollector(),
	}
}

// ─── Routing Decision ──────────────────────────────────────────────

type RouteRequest struct {
	Prompt         string            `json:"prompt"`
	Mode           string            `json:"mode"`       // single, parallel
	SignalWeights  map[string]float64 `json:"signalWeights"`
	PreferredID    int               `json:"preferredId"`
	FallbackIDs    []int             `json:"fallbackIds"`
	MaxLatencyMs   float64           `json:"maxLatencyMs"`
	MaxCostPerTok  float64           `json:"maxCostPerToken"`
	MinScore       float64           `json:"minScore"`
}

type RouteResponse struct {
	SelectedID      int     `json:"selectedId"`
	FallbackIDs     []int   `json:"fallbackIds"`
	Reasoning       string  `json:"reasoning"`
	Confidence      float64 `json:"confidence"`
	DecisionTimeUs  int64   `json:"decisionTimeUs"` // microseconds
}

// SelectProvider — the hot path, optimized for sub-millisecond latency
func (rc *RouterCore) SelectProvider(req RouteRequest) RouteResponse {
	start := time.Now()

	rc.mu.RLock()
	defer rc.mu.RUnlock()

	type scored struct {
		id    int
		score float64
	}

	var candidates []scored

	for _, p := range rc.providers {
		p.mu.RLock()

		// Skip unavailable providers
		if p.State != ProviderActive && p.State != ProviderCircuitHalfOpen {
			p.mu.RUnlock()
			continue
		}

		// Rate limit check
		if p.RateLimit > 0 && p.RequestsThisMinute >= p.RateLimit {
			p.mu.RUnlock()
			continue
		}

		// Circuit breaker: half-open limit
		if p.State == ProviderCircuitHalfOpen && p.HalfOpenCalls >= rc.config.CircuitBreaker.HalfOpenMaxCalls {
			p.mu.RUnlock()
			continue
		}

		// Calculate composite score
		score := float64(0)

		// Priority weight (0-20)
		score += float64(p.Priority) * 2.0

		// Quality weight (0-20)
		score += (p.AvgScore / 9.0) * 20.0

		// Latency penalty
		if req.MaxLatencyMs > 0 && p.AvgLatencyMs > req.MaxLatencyMs {
			score -= 15.0
		} else if p.AvgLatencyMs < 1000 {
			score += 10.0 * (1.0 - p.AvgLatencyMs/1000.0)
		}

		// Cost preference
		if req.MaxCostPerTok > 0 && p.CostPerInputTok > req.MaxCostPerTok {
			score -= 10.0
		}

		// Error rate penalty
		score -= p.ErrorRate * 30.0

		// Signal weights from TypeScript (pre-computed by Signal Engine)
		if w, ok := req.SignalWeights[fmt.Sprintf("provider_%d", p.ID)]; ok {
			score += w
		}

		// Preferred provider bonus
		if req.PreferredID == p.ID {
			score += 25.0
		}

		// Minimum score filter
		if req.MinScore > 0 && p.AvgScore < req.MinScore {
			score -= 20.0
		}

		p.mu.RUnlock()

		candidates = append(candidates, scored{id: p.ID, score: score})
	}

	if len(candidates) == 0 {
		return RouteResponse{
			SelectedID:     0,
			Reasoning:      "No available providers",
			Confidence:     0,
			DecisionTimeUs: time.Since(start).Microseconds(),
		}
	}

	// Sort by score (simple insertion sort for small N — faster than sort.Slice)
	for i := 1; i < len(candidates); i++ {
		key := candidates[i]
		j := i - 1
		for j >= 0 && candidates[j].score < key.score {
			candidates[j+1] = candidates[j]
			j--
		}
		candidates[j+1] = key
	}

	// Build response
	selected := candidates[0]
	var fallbacks []int
	for i := 1; i < len(candidates) && i <= 3; i++ {
		fallbacks = append(fallbacks, candidates[i].id)
	}

	maxScore := selected.score
	if maxScore <= 0 {
		maxScore = 1
	}

	return RouteResponse{
		SelectedID:     selected.id,
		FallbackIDs:    fallbacks,
		Reasoning:      fmt.Sprintf("Selected provider %d with score %.1f", selected.id, selected.score),
		Confidence:     min(selected.score/maxScore, 1.0),
		DecisionTimeUs: time.Since(start).Microseconds(),
	}
}

// ─── Circuit Breaker ───────────────────────────────────────────────

func (rc *RouterCore) RecordSuccess(providerID int) {
	rc.mu.RLock()
	p, exists := rc.providers[providerID]
	rc.mu.RUnlock()
	if !exists {
		return
	}

	p.mu.Lock()
	defer p.mu.Unlock()

	p.ConsecutiveFailures = 0
	if p.State == ProviderCircuitHalfOpen {
		p.State = ProviderActive
		p.HalfOpenCalls = 0
	}
	p.TotalRequests++

	rc.metrics.RecordRequest(providerID, true)
}

func (rc *RouterCore) RecordFailure(providerID int) {
	rc.mu.RLock()
	p, exists := rc.providers[providerID]
	rc.mu.RUnlock()
	if !exists {
		return
	}

	p.mu.Lock()
	defer p.mu.Unlock()

	p.ConsecutiveFailures++
	p.LastFailure = time.Now()
	p.TotalRequests++

	if p.ConsecutiveFailures >= rc.config.CircuitBreaker.FailureThreshold {
		p.State = ProviderCircuitOpen
		log.Printf("[CircuitBreaker] Provider %d (%s) circuit OPENED after %d failures",
			p.ID, p.Name, p.ConsecutiveFailures)
	}

	// Update error rate (exponential moving average)
	p.ErrorRate = p.ErrorRate*0.9 + 0.1

	rc.metrics.RecordRequest(providerID, false)
}

// RecoverCircuits checks if any open circuits should transition to half-open
func (rc *RouterCore) RecoverCircuits() {
	rc.mu.RLock()
	defer rc.mu.RUnlock()

	timeout := time.Duration(rc.config.CircuitBreaker.RecoveryTimeoutSec) * time.Second

	for _, p := range rc.providers {
		p.mu.Lock()
		if p.State == ProviderCircuitOpen && time.Since(p.LastFailure) > timeout {
			p.State = ProviderCircuitHalfOpen
			p.HalfOpenCalls = 0
			log.Printf("[CircuitBreaker] Provider %d (%s) circuit HALF-OPEN for recovery test",
				p.ID, p.Name)
		}
		p.mu.Unlock()
	}
}

// ─── Rate Limiter ──────────────────────────────────────────────────

func (rc *RouterCore) CheckRateLimit(providerID int) bool {
	rc.mu.RLock()
	p, exists := rc.providers[providerID]
	rc.mu.RUnlock()
	if !exists {
		return false
	}

	p.mu.Lock()
	defer p.mu.Unlock()

	now := time.Now()
	if now.After(p.MinuteResetAt) {
		p.RequestsThisMinute = 0
		p.MinuteResetAt = now.Add(time.Minute)
	}

	if p.RateLimit > 0 && p.RequestsThisMinute >= p.RateLimit {
		return false
	}

	p.RequestsThisMinute++
	return true
}

// ─── Provider Management ───────────────────────────────────────────

func (rc *RouterCore) RegisterProvider(p Provider) {
	rc.mu.Lock()
	defer rc.mu.Unlock()

	p.State = ProviderActive
	p.MinuteResetAt = time.Now().Add(time.Minute)
	rc.providers[p.ID] = &p
}

func (rc *RouterCore) UpdateProvider(id int, updates map[string]interface{}) {
	rc.mu.RLock()
	p, exists := rc.providers[id]
	rc.mu.RUnlock()
	if !exists {
		return
	}

	p.mu.Lock()
	defer p.mu.Unlock()

	if v, ok := updates["priority"].(float64); ok {
		p.Priority = int(v)
	}
	if v, ok := updates["avgScore"].(float64); ok {
		p.AvgScore = v
	}
	if v, ok := updates["avgLatencyMs"].(float64); ok {
		p.AvgLatencyMs = v
	}
	if v, ok := updates["state"].(float64); ok {
		p.State = ProviderState(int(v))
	}
}

func (rc *RouterCore) RemoveProvider(id int) {
	rc.mu.Lock()
	defer rc.mu.Unlock()
	delete(rc.providers, id)
}

func (rc *RouterCore) ListProviders() []*Provider {
	rc.mu.RLock()
	defer rc.mu.RUnlock()

	result := make([]*Provider, 0, len(rc.providers))
	for _, p := range rc.providers {
		result = append(result, p)
	}
	return result
}

// ─── Metrics Collector ─────────────────────────────────────────────

type MetricsCollector struct {
	totalRequests    int64
	totalSuccesses   int64
	totalFailures    int64
	avgDecisionTimeUs int64
	providerHits     map[int]int64
	mu               sync.RWMutex
}

func NewMetricsCollector() *MetricsCollector {
	return &MetricsCollector{
		providerHits: make(map[int]int64),
	}
}

func (mc *MetricsCollector) RecordRequest(providerID int, success bool) {
	mc.mu.Lock()
	defer mc.mu.Unlock()

	mc.totalRequests++
	if success {
		mc.totalSuccesses++
	} else {
		mc.totalFailures++
	}
	mc.providerHits[providerID]++
}

func (mc *MetricsCollector) RecordDecisionTime(us int64) {
	mc.mu.Lock()
	defer mc.mu.Unlock()

	// Exponential moving average
	if mc.avgDecisionTimeUs == 0 {
		mc.avgDecisionTimeUs = us
	} else {
		mc.avgDecisionTimeUs = (mc.avgDecisionTimeUs*9 + us) / 10
	}
}

func (mc *MetricsCollector) GetMetrics() map[string]interface{} {
	mc.mu.RLock()
	defer mc.mu.RUnlock()

	successRate := float64(0)
	if mc.totalRequests > 0 {
		successRate = float64(mc.totalSuccesses) / float64(mc.totalRequests)
	}

	return map[string]interface{}{
		"totalRequests":      mc.totalRequests,
		"totalSuccesses":     mc.totalSuccesses,
		"totalFailures":      mc.totalFailures,
		"successRate":        successRate,
		"avgDecisionTimeUs":  mc.avgDecisionTimeUs,
		"providerHitCounts":  mc.providerHits,
	}
}

// ─── HTTP API ──────────────────────────────────────────────────────

func (rc *RouterCore) StartHTTPServer() {
	mux := http.NewServeMux()

	// Health check
	mux.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {
		json.NewEncoder(w).Encode(map[string]interface{}{
			"status":    "healthy",
			"uptime":    time.Since(time.Now()).String(),
			"providers": len(rc.providers),
		})
	})

	// Route request — the hot path
	mux.HandleFunc("/route", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}

		var req RouteRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}

		resp := rc.SelectProvider(req)
		rc.metrics.RecordDecisionTime(resp.DecisionTimeUs)

		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("X-Decision-Time-Us", fmt.Sprintf("%d", resp.DecisionTimeUs))
		json.NewEncoder(w).Encode(resp)
	})

	// Record success/failure
	mux.HandleFunc("/record/success", func(w http.ResponseWriter, r *http.Request) {
		var body struct{ ProviderID int `json:"providerId"` }
		json.NewDecoder(r.Body).Decode(&body)
		rc.RecordSuccess(body.ProviderID)
		w.WriteHeader(http.StatusOK)
	})

	mux.HandleFunc("/record/failure", func(w http.ResponseWriter, r *http.Request) {
		var body struct{ ProviderID int `json:"providerId"` }
		json.NewDecoder(r.Body).Decode(&body)
		rc.RecordFailure(body.ProviderID)
		w.WriteHeader(http.StatusOK)
	})

	// Provider management
	mux.HandleFunc("/providers", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			json.NewEncoder(w).Encode(rc.ListProviders())
		case http.MethodPost:
			var p Provider
			json.NewDecoder(r.Body).Decode(&p)
			rc.RegisterProvider(p)
			w.WriteHeader(http.StatusCreated)
		default:
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		}
	})

	// Metrics endpoint
	mux.HandleFunc("/metrics", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(rc.metrics.GetMetrics())
	})

	// Rate limit check
	mux.HandleFunc("/ratelimit/check", func(w http.ResponseWriter, r *http.Request) {
		var body struct{ ProviderID int `json:"providerId"` }
		json.NewDecoder(r.Body).Decode(&body)
		allowed := rc.CheckRateLimit(body.ProviderID)
		json.NewEncoder(w).Encode(map[string]bool{"allowed": allowed})
	})

	// Start circuit breaker recovery goroutine
	go func() {
		ticker := time.NewTicker(time.Duration(rc.config.CircuitBreaker.RecoveryTimeoutSec/2) * time.Second)
		defer ticker.Stop()
		for range ticker.C {
			rc.RecoverCircuits()
		}
	}()

	addr := fmt.Sprintf(":%d", rc.config.Port)
	log.Printf("[GoRouterCore] Starting high-performance router on %s", addr)
	log.Printf("[GoRouterCore] Circuit breaker: threshold=%d, recovery=%ds",
		rc.config.CircuitBreaker.FailureThreshold,
		rc.config.CircuitBreaker.RecoveryTimeoutSec)

	if err := http.ListenAndServe(addr, mux); err != nil {
		log.Fatalf("[GoRouterCore] Failed to start: %v", err)
	}
}

// ─── Main ──────────────────────────────────────────────────────────

func main() {
	config := defaultConfig

	// Override port from env
	if port := os.Getenv("GO_ROUTER_PORT"); port != "" {
		fmt.Sscanf(port, "%d", &config.Port)
	}

	core := NewRouterCore(config)

	log.Println("[GoRouterCore] AI Neural Router — High-Performance Routing Core")
	log.Println("[GoRouterCore] Target latency: <20µs per routing decision")

	core.StartHTTPServer()
}

func min(a, b float64) float64 {
	if a < b {
		return a
	}
	return b
}
