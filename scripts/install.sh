#!/bin/bash
#
# AI Unified Platform — Universal Installer
#
# Usage:
#   bash scripts/install.sh              # Interactive mode
#   bash scripts/install.sh --profile light   # Non-interactive with profile
#
set -e

# ── Color Codes ────────────────────────────────────────────
C_RESET='\e[0m'
C_RED='\e[31m'
C_GREEN='\e[32m'
C_YELLOW='\e[33m'
C_BLUE='\e[34m'
C_BOLD='\e[1m'
C_CYAN='\e[36m'

info()    { echo -e "${C_BLUE}${C_BOLD}[INFO]${C_RESET} $1"; }
success() { echo -e "${C_GREEN}${C_BOLD}[OK]${C_RESET} $1"; }
warn()    { echo -e "${C_YELLOW}${C_BOLD}[WARN]${C_RESET} $1"; }
error()   { echo -e "${C_RED}${C_BOLD}[ERROR]${C_RESET} $1"; exit 1; }

# ── Banner ─────────────────────────────────────────────────
echo -e "${C_BOLD}${C_CYAN}"
echo "╔══════════════════════════════════════════════════════╗"
echo "║       AI Unified Platform — Universal Installer      ║"
echo "║                                                      ║"
echo "║  Router · Telegram Bot · OpenClaw · Monitoring       ║"
echo "╚══════════════════════════════════════════════════════╝"
echo -e "${C_RESET}"

# ── Parse Arguments ────────────────────────────────────────
PROFILE=""
while [[ $# -gt 0 ]]; do
    case $1 in
        --profile) PROFILE="$2"; shift 2 ;;
        *) shift ;;
    esac
done

# ── 1. Check Prerequisites ────────────────────────────────
info "Step 1/6: Checking prerequisites..."

command -v docker >/dev/null 2>&1 || error "Docker is not installed. Please install it first."

if docker compose version >/dev/null 2>&1; then
    DOCKER_COMPOSE_CMD="docker compose"
elif docker-compose version >/dev/null 2>&1; then
    DOCKER_COMPOSE_CMD="docker-compose"
else
    error "Docker Compose is not installed."
fi

command -v curl >/dev/null 2>&1 || error "curl is not installed."
success "All prerequisites are satisfied."

# ── 2. Select Profile ─────────────────────────────────────
info "Step 2/6: Selecting deployment profile..."

if [ -z "$PROFILE" ]; then
    echo ""
    echo -e "${C_BOLD}Available profiles:${C_RESET}"
    echo ""
    echo -e "  ${C_GREEN}1) light${C_RESET}    — Router + MySQL + Bot"
    echo -e "                ~512MB RAM. Best for development and testing."
    echo ""
    echo -e "  ${C_YELLOW}2) balanced${C_RESET} — + Ollama + OpenClaw Agent"
    echo -e "                ~2GB RAM. Best for small teams and staging."
    echo ""
    echo -e "  ${C_RED}3) full${C_RESET}     — + Monitoring (Grafana, Prometheus, Loki) + Nginx + Sandbox"
    echo -e "                ~4GB RAM. Best for production."
    echo ""
    read -p "Select profile [1/2/3] (default: 2): " profile_choice
    case "$profile_choice" in
        1) PROFILE="light" ;;
        3) PROFILE="full" ;;
        *) PROFILE="balanced" ;;
    esac
fi

success "Profile selected: ${PROFILE}"

# ── 3. Configure Environment ──────────────────────────────
info "Step 3/6: Configuring environment..."

ENV_FILE=".env"
if [ -f "$ENV_FILE" ]; then
    warn ".env file already exists."
    read -p "Reuse existing settings? (Y/n): " reuse
    if [[ ! "$reuse" =~ ^[Nn]$ ]]; then
        source "$ENV_FILE"
        success "Reusing existing .env configuration."
    else
        cp .env.example "$ENV_FILE"
    fi
else
    cp .env.example "$ENV_FILE"
fi

# Set profile
sed -i "s|^ROUTER_PROFILE=.*|ROUTER_PROFILE=${PROFILE}|" "$ENV_FILE"

# Interactive configuration for balanced/full profiles
if [[ "$PROFILE" == "balanced" || "$PROFILE" == "full" ]]; then
    # Check if Ollama host needs configuration
    source "$ENV_FILE"
    if [[ "$OLLAMA_HOST" == "ollama:11434" ]]; then
        echo ""
        read -p "Use bundled Ollama container or external? [bundled/external] (default: bundled): " ollama_choice
        if [[ "$ollama_choice" == "external" ]]; then
            read -p "Enter Ollama host address (e.g., 192.168.1.100:11434): " ollama_addr
            if [ -n "$ollama_addr" ]; then
                info "Testing connection to http://${ollama_addr}..."
                if curl -s --connect-timeout 5 "http://${ollama_addr}/api/tags" > /dev/null 2>&1; then
                    success "Connected to Ollama at ${ollama_addr}"
                    sed -i "s|^OLLAMA_HOST=.*|OLLAMA_HOST=${ollama_addr}|" "$ENV_FILE"
                else
                    warn "Could not connect. You can update OLLAMA_HOST in .env later."
                fi
            fi
        fi
    fi
fi

# Telegram bot token
source "$ENV_FILE"
if [ -z "$TELEGRAM_BOT_TOKEN" ]; then
    echo ""
    read -p "Enter Telegram Bot Token (optional, press Enter to skip): " tg_token
    if [ -n "$tg_token" ]; then
        sed -i "s|^TELEGRAM_BOT_TOKEN=.*|TELEGRAM_BOT_TOKEN=${tg_token}|" "$ENV_FILE"
    fi
fi

# Generate secrets if not set
source "$ENV_FILE"
if [ -z "$OPENCLAW_TOKEN" ]; then
    OPENCLAW_TOKEN=$(openssl rand -hex 16 2>/dev/null || head -c 32 /dev/urandom | xxd -p | head -c 32)
    sed -i "s|^OPENCLAW_TOKEN=.*|OPENCLAW_TOKEN=${OPENCLAW_TOKEN}|" "$ENV_FILE"
fi

success "Environment configured."

# ── 4. Generate Configs ───────────────────────────────────
info "Step 4/6: Generating configuration files..."

source "$ENV_FILE"

# Generate OpenClaw config if needed
if [[ "$PROFILE" == "balanced" || "$PROFILE" == "full" ]]; then
    mkdir -p docker/openclaw
    if command -v jq >/dev/null 2>&1; then
        jq -n \
          --arg model "ollama/${OLLAMA_MODEL:-qwen3-coder}" \
          --arg baseURL "http://${OLLAMA_HOST}/v1" \
          --arg botToken "${TELEGRAM_BOT_TOKEN}" \
          --arg gwToken "${OPENCLAW_TOKEN}" \
          '{
            "gateway": {
              "mode": "local",
              "port": 18789,
              "bind": "0.0.0.0",
              "auth": { "mode": "token", "token": $gwToken }
            },
            "agents": {
              "defaults": {
                "model": $model,
                "workspace": "/home/node/.openclaw/workspace"
              }
            },
            "models": {
              "providers": {
                "ollama": {
                  "type": "openai-compatible",
                  "baseURL": $baseURL,
                  "apiKey": "ollama"
                }
              }
            },
            "channels": {
              "telegram": {
                "botToken": $botToken
              }
            }
          }' > docker/openclaw/openclaw.json
        success "OpenClaw config generated."
    else
        warn "jq not found. Skipping OpenClaw config generation. Install jq and re-run."
    fi
fi

success "All configurations generated."

# ── 5. Start Services ─────────────────────────────────────
info "Step 5/6: Starting Docker services (profile: ${PROFILE})..."

cd docker

echo "Pulling latest images..."
COMPOSE_PROFILES=${PROFILE} $DOCKER_COMPOSE_CMD pull 2>/dev/null || true

echo "Starting containers..."
COMPOSE_PROFILES=${PROFILE} $DOCKER_COMPOSE_CMD up -d

cd ..

# ── 6. Health Check ───────────────────────────────────────
info "Step 6/6: Running health checks..."

echo "Waiting for services to start..."
sleep 10

ROUTER_HEALTHY=false
for i in {1..12}; do
    if curl -sf http://localhost:${ROUTER_PORT:-5000}/api/health > /dev/null 2>&1; then
        ROUTER_HEALTHY=true
        break
    fi
    echo "  Waiting... (attempt $i/12)"
    sleep 5
done

echo ""
echo -e "${C_BOLD}${C_CYAN}╔══════════════════════════════════════════════════════╗${C_RESET}"
echo -e "${C_BOLD}${C_CYAN}║         AI Unified Platform is running!              ║${C_RESET}"
echo -e "${C_BOLD}${C_CYAN}╚══════════════════════════════════════════════════════╝${C_RESET}"
echo ""

if $ROUTER_HEALTHY; then
    success "AI Router Dashboard: http://$(hostname -I 2>/dev/null | awk '{print $1}' || echo 'localhost'):${ROUTER_PORT:-5000}"
else
    warn "Router is still starting. Check logs: docker compose -f docker/docker-compose.yml logs -f router-ui"
fi

if [ -n "$TELEGRAM_BOT_TOKEN" ]; then
    success "Telegram Bot: Active. Start chatting with your bot!"
else
    warn "Telegram Bot: Disabled (no token provided)."
fi

if [[ "$PROFILE" == "balanced" || "$PROFILE" == "full" ]]; then
    success "Ollama: http://$(hostname -I 2>/dev/null | awk '{print $1}' || echo 'localhost'):${OLLAMA_PORT:-11434}"
    success "OpenClaw Gateway: Port ${OPENCLAW_PORT:-18789}"
fi

if [[ "$PROFILE" == "full" ]]; then
    success "Grafana: http://$(hostname -I 2>/dev/null | awk '{print $1}' || echo 'localhost'):${GRAFANA_PORT:-3000}"
    success "Prometheus: http://$(hostname -I 2>/dev/null | awk '{print $1}' || echo 'localhost'):${PROMETHEUS_PORT:-9090}"
fi

echo ""
echo -e "${C_BOLD}Useful commands:${C_RESET}"
echo "  View logs:     docker compose -f docker/docker-compose.yml logs -f"
echo "  Stop:          docker compose -f docker/docker-compose.yml down"
echo "  Update:        bash scripts/update.sh"
echo "  Uninstall:     bash scripts/uninstall.sh"
echo ""
