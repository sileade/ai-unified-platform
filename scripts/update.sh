#!/bin/bash
#
# AI Unified Platform — Update Script
#
set -e

C_RESET='\e[0m'; C_GREEN='\e[32m'; C_BLUE='\e[34m'; C_BOLD='\e[1m'; C_CYAN='\e[36m'
info()    { echo -e "${C_BLUE}${C_BOLD}[INFO]${C_RESET} $1"; }
success() { echo -e "${C_GREEN}${C_BOLD}[OK]${C_RESET} $1"; }

echo -e "${C_BOLD}${C_CYAN}AI Unified Platform — Update${C_RESET}"
echo ""

# Load config
source .env 2>/dev/null || true
PROFILE="${ROUTER_PROFILE:-balanced}"

info "Pulling latest code..."
git pull origin main 2>/dev/null || true

info "Pulling latest Docker images..."
cd docker
COMPOSE_PROFILES=${PROFILE} docker compose pull 2>/dev/null || true

info "Restarting services..."
COMPOSE_PROFILES=${PROFILE} docker compose up -d --build
cd ..

success "Update complete! Profile: ${PROFILE}"
echo ""
