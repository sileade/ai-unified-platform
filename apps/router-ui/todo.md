# AI Neural Router - Project TODO

## Database & Schema
- [x] Providers table (name, type, apiKey, baseUrl, model, status, config)
- [x] Requests table (prompt, mode, status, selectedProvider, finalScore, retryCount)
- [x] Responses table (requestId, providerId, content, score, latency, tokens)
- [x] Agents table (name, systemPrompt, providers, config, createdBy)
- [x] Training boxes table (providerId, requestId, responseId, score, category)
- [x] Routing rules table (pattern, priority, preferredProvider, minScore)
- [x] Analytics/metrics aggregation views
- [x] System logs table (Dozzle-style logging)
- [x] AI analysis sessions table (per-branch and global analysis)
- [x] AI decisions table (automated decisions with reasoning)
- [x] Provider health snapshots table (periodic health checks)
- [x] Webhooks table (notification endpoints)
- [x] A/B test sessions table
- [x] System settings table
- [x] Provider groups table

## Backend Core
- [x] Provider Manager - CRUD for AI providers, health checks, API key management
- [x] Router Engine - intelligent request distribution based on rules and history
- [x] Quality Evaluator - LLM judge scoring responses 0-9, auto-resubmit if < 7
- [x] Parallel Processor - send request to multiple providers simultaneously
- [x] Training Box system - accumulate history per provider for learning
- [x] Agent Mode - custom AI agents with system prompts and processing logic
- [x] Owner notifications for critical events (low quality, API errors, limits)
- [x] AI Analyzer Engine — self-learning module analyzing branches and global picture
- [x] Decision Engine — automated decision-making based on provider state analysis
- [x] Recovery Manager — detect failures and rehabilitate providers
- [x] Event Logger — real-time structured logging system
- [x] Extended Provider Adapter (local/remote, model discovery, rate limiting)
- [x] Webhook Manager — send notifications to Telegram, Slack, Discord, custom URLs
- [x] A/B Testing Engine — compare providers on identical requests
- [x] Training Export — JSONL and CSV export for fine-tuning
- [x] Health Scheduler — periodic health checks with configurable intervals

## tRPC API Routes
- [x] providers router (list, create, update, remove, test connection, discoverModels, templates)
- [x] requests router (send, get, list with filters)
- [x] agents router (list, create, update, remove, execute)
- [x] analytics router (metrics, provider stats, quality trends)
- [x] chat router (send message, stream response, select mode)
- [x] routing router (rules CRUD, auto-routing logic)
- [x] trainingBox router (view per-provider history, exportJsonl, exportCsv, stats)
- [x] logs router (stream, history, search)
- [x] analyzer router (listSessions, getAnalysis, insights)
- [x] decisions router (list, applyDecision, rollback)
- [x] health router (status, runChecks, scheduler.status/start/stop)
- [x] webhookRoutes router (list, create, update, remove, eventTypes)
- [x] abTests router (list, create, getResults)
- [x] providerGroups router (list, create, update, remove)
- [x] settings router (list, upsert)

## Frontend Pages
- [x] Dashboard - overview stats, recent requests, provider health
- [x] Chat interface - test requests with mode selection (single/parallel/agent)
- [x] Providers management page - add/edit/remove AI providers (local/remote support)
- [x] Agents management page - create/configure AI agents
- [x] Analytics page - quality metrics, response times, usage charts
- [x] Training Box viewer - per-provider request/response/score history with export
- [x] Routing Rules configuration page
- [x] Logs page (Dozzle-style real-time log viewer with filters)
- [x] AI Analyzer page (branch analysis, global insights, learning history)
- [x] Decisions page (automated decisions log with reasoning)
- [x] Health Monitor page (provider status, failure detection, recovery actions)
- [x] Settings page - system config, webhooks, health scheduler, provider groups
- [x] A/B Testing page - create and compare provider tests

## Design & UX
- [x] Dark theme with cyberpunk/tech aesthetic
- [x] DashboardLayout with sidebar navigation
- [x] Mobile-responsive design
- [x] Loading states and error handling
- [x] Real-time status indicators for providers
- [x] Updated sidebar with all new pages

## Testing
- [x] Vitest tests for Quality Evaluator logic (6 tests)
- [x] Vitest tests for Router Engine logic (via routers test)
- [x] Vitest tests for tRPC procedures (13 tests)
- [x] Auth logout test (1 test)
- [x] AI Analyzer, Decision Engine, Recovery Manager tests (7 tests)
- [x] Provider Adapter tests (3 tests)
- [x] Webhook Manager tests (2 tests)
- [x] Training Export tests (1 test)
- [x] Health Scheduler tests (2 tests)
- [x] A/B Testing tests (1 test)
- [x] Router tests for new routes (6 tests)
- **Total: 43 tests passing**

## Features Completed

### Batch 1 - Core System
- [x] Multi-provider routing (single/parallel/agent modes)
- [x] Quality evaluation with auto-retry
- [x] Training box per provider
- [x] Dashboard and analytics
- [x] Chat interface with mode selection

### Batch 2 - AI Analyzer & Self-Learning
- [x] Event logging (Dozzle-style)
- [x] AI analysis sessions (per-branch and global)
- [x] Decision engine with automated actions
- [x] Recovery manager with failure detection
- [x] Health monitoring with snapshots
- [x] Logs, Analyzer, Decisions, Health Monitor pages

### Batch 3 - Advanced Features
- [x] Export Training Box (JSONL and CSV)
- [x] Automatic health check scheduler
- [x] Webhook integration (Telegram, Slack, Discord, custom)
- [x] Settings page with system configuration
- [x] A/B testing for provider comparison
- [x] Extended provider types (local/remote)
- [x] Model auto-discovery
- [x] Provider groups and pools
- [x] Rate limiting per provider
- [x] Cost tracking

## Documentation
- [x] Comprehensive README.md with:
  - Feature overview
  - Architecture diagram
  - Quick start guide
  - Configuration reference
  - API documentation
  - Usage examples
  - Troubleshooting guide
  - Roadmap

## Deployment & GitHub
- [ ] Push to GitHub repository
- [ ] Set up GitHub Actions CI/CD
- [ ] Create GitHub releases
- [ ] Set up issue templates

## Future Enhancements (Roadmap)
- [ ] Streaming responses in chat
- [ ] Advanced cost optimization
- [ ] Multi-tenant support
- [ ] GraphQL API
- [ ] Mobile app
- [ ] Kubernetes deployment
- [ ] Advanced analytics with ML predictions
- [ ] Custom LLM fine-tuning pipeline
- [ ] Batch request processing
- [ ] Advanced network discovery
- [ ] Provider failover strategies
- [ ] Custom provider plugins
