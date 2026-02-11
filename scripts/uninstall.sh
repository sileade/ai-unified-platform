#!/bin/bash
#
# AI Unified Platform — Uninstall Script
#
set -e

C_RESET='\e[0m'; C_RED='\e[31m'; C_YELLOW='\e[33m'; C_BOLD='\e[1m'
warn()  { echo -e "${C_YELLOW}${C_BOLD}[WARN]${C_RESET} $1"; }
error() { echo -e "${C_RED}${C_BOLD}[ERROR]${C_RESET} $1"; }

echo -e "${C_RED}${C_BOLD}AI Unified Platform — Uninstall${C_RESET}"
echo ""

warn "This will stop all containers and remove all data volumes."
read -p "Are you sure? (y/N): " confirm
if [[ ! "$confirm" =~ ^[Yy]$ ]]; then
    echo "Aborted."
    exit 0
fi

echo "Stopping containers..."
cd docker
docker compose down -v --remove-orphans 2>/dev/null || true
cd ..

echo "Removing generated configs..."
rm -f docker/openclaw/openclaw.json 2>/dev/null || true

echo ""
echo "Uninstall complete. The .env file and source code have been preserved."
echo "To fully remove: rm -rf $(pwd)"
