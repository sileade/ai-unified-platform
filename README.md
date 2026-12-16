# AI Unified Platform

**Self-Learning LLM Orchestration with Parallel Inference, Adaptive Intelligence, and Full-Stack AI Management.**

---

`AI Unified Platform` is an open-source, self-hosted platform for building, deploying, and managing AI solutions of any complexity. It provides a complete infrastructure — from intelligent request routing to autonomous agents, self-learning optimization, and production monitoring — all deployable with a single command.

Built as a monorepo with `pnpm workspaces` and `Docker`, the platform unifies:

- **Intelligent AI Router** — A self-learning LLM gateway with 40+ server modules for routing, load balancing, parallel inference, and multi-provider orchestration.
- **Telegram Bot & Admin Panel** — Content generation, blog management, and conversational AI interface accessible through Telegram.
- **Local AI Assistant** — A deployment kit for setting up a complete local AI environment using OpenClaw and Ollama.
- **Deployment & Operations Kit** — Comprehensive scripts, Docker configurations, and monitoring stack for production-grade deployments.

---

## Key Features

### Intelligent Routing & Orchestration

- **Multi-Provider Gateway:** Route requests across 12+ provider types (OpenAI, Anthropic, Google, Mistral, Groq, Ollama, vLLM, LM Studio, and more) through a unified API.
- **Parallel Inference:** Send the same prompt to multiple models simultaneously and select the best response based on quality, speed, consensus, or cost.
- **Smart Fallback Chain:** 3-level AI availability (External API → Local Ollama → Built-in Rules Engine) ensures the system never goes offline.
- **A/B Testing:** Run controlled experiments to compare model performance on real traffic.

### Self-Learning & Adaptive Intelligence

- **Self-Learning Engine:** The platform continuously analyzes request patterns, response quality, latency, and cost to automatically optimize routing decisions. It learns which models perform best for specific categories of queries and adjusts routing weights accordingly.
- **Request Indexing & Caching:** Every request is analyzed, categorized, and indexed with full-text search. Similar queries are served from cache, reducing latency and cost.
- **Knowledge Base:** Automatically generates a knowledge base from high-quality request-response pairs, enabling the system to build institutional knowledge over time.
- **Context Summarizer:** Maintains conversation context across sessions, summarizes previous interactions, and compares new requests with historical context for enhanced prompt engineering.
- **Feedback Loop:** Users can rate responses, and the system incorporates this feedback to refine its routing patterns.

### Production Operations

- **Gateway Rate Limiting:** Configurable rate limits at global, per-user, per-tenant, per-provider, and per-endpoint scopes with three throttling strategies (reject, queue, degrade).
- **Incident Diagnostics:** Automated analysis of Prometheus metrics, Grafana dashboards, and Loki logs with AI-powered root cause analysis and remediation recommendations.
- **Budget Management:** Real-time cost tracking with configurable limits per provider, per day, and per month.
- **Health Monitoring:** Continuous provider health checks with automatic failover and recovery.
- **Resource Intelligence:** AI-driven autopilot for resource optimization, analyzing CPU, memory, and network usage to recommend scaling decisions.

### Developer Experience

- **Unified Docker Compose:** Three deployment profiles (`light`, `balanced`, `full`) for different environments.
- **One-Command Setup:** Interactive installer handles prerequisites, configuration, and deployment.
- **GraphQL & tRPC APIs:** Full API access to all platform capabilities.
- **WebSocket Dashboard:** Real-time streaming of metrics, logs, and events.
- **Plugin Marketplace:** Extensible architecture for adding custom modules.

---

## Architecture Overview

```
ai-unified-platform/
├── apps/
│   ├── router-ui/          # Main AI Router (React 19 + tRPC + 40+ server modules)
│   └── telegram-bot/       # Telegram Bot & Admin Panel
├── packages/
│   ├── db-schema/          # Shared Drizzle ORM schema (44 tables)
│   ├── shared-ui/          # Reusable UI components
│   ├── core-router/        # Go-based high-performance routing core (~20µs latency)
│   └── deployment-kit/     # Deployment scripts and configurations
├── docker/                 # Unified Docker infrastructure
│   ├── docker-compose.yml  # Multi-profile orchestration
│   ├── nginx/              # Reverse proxy configuration
│   ├── prometheus/         # Metrics collection
│   ├── grafana/            # Dashboards and visualization
│   └── loki/               # Log aggregation
├── helm/                   # Kubernetes Helm charts
└── scripts/                # Installation, update, and management scripts
```

### Server Modules (40+)

| Category | Modules |
|---|---|
| **Routing & Inference** | `routerEngine`, `parallelInference`, `loadDistributor`, `multiChannelOrchestrator`, `providerAdapter`, `providerDiscovery` |
| **Intelligence** | `selfLearningEngine`, `requestIndexer`, `contextSummarizer`, `aiAnalyzer`, `decisionEngine`, `predictiveAnalytics`, `queryOptimizer` |
| **Quality & Safety** | `haluGuard`, `qualityEvaluator`, `signalEngine`, `embeddedModel`, `fallbackRules` |
| **Operations** | `incidentDiagnostics`, `rateLimiter`, `budgetManager`, `healthScheduler`, `recoveryManager`, `retryEngine`, `resourceIntelligence` |
| **Integration** | `mcpGateway`, `webhookManager`, `graphql`, `streamingManager`, `websocketDashboard`, `messageBroker`, `eventBus` |
| **Management** | `tenantManager`, `pluginMarketplace`, `modularLora`, `fineTuningPipeline`, `trainingExport`, `abTesting`, `memoryEngine` |

### Database Schema (44 Tables)

The platform uses a comprehensive MySQL/TiDB schema managed by Drizzle ORM, covering:

- Provider management and health tracking
- Request/response logging and analytics
- AI decision audit trail
- Self-learning patterns and feedback
- Request indexing with full-text search
- Knowledge base with quality scoring
- Rate limiting rules
- A/B test sessions and results
- Webhook configurations
- System settings and tenant management

---

## Getting Started

### Prerequisites

- **Docker** and **Docker Compose** v2+
- `git`, `curl`, and `bash`
- Minimum 4 GB RAM (light), 8 GB RAM (balanced), 16 GB RAM (full)

### Installation

1. **Clone the repository:**

    ```bash
    git clone https://github.com/sileade/ai-unified-platform.git
    cd ai-unified-platform
    ```

2. **Run the installer:**

    ```bash
    bash scripts/install.sh
    ```

    The interactive installer will guide you through selecting a deployment profile and configuring your environment.

3. **Access the platform:**

    | Service | URL | Profile |
    |---|---|---|
    | AI Router Dashboard | `http://localhost:5000` | All |
    | Telegram Bot | Via Telegram | All |
    | Grafana Monitoring | `http://localhost:3000` | Full |
    | Prometheus Metrics | `http://localhost:9090` | Full |

### Deployment Profiles

| Profile | Services | Use Case |
|---|---|---|
| **light** | Router UI, MySQL, Telegram Bot | Development, prototyping, MVPs |
| **balanced** | Light + Ollama, OpenClaw, Sandbox | Local AI development with agents |
| **full** | Balanced + Nginx, Prometheus, Grafana, Loki | Production deployment with monitoring |

---

## Use-Case Tree

| User Profile | Scenario | Profile | Key Modules |
|---|---|---|---|
| **Developer** | Prototype an AI agent with local models | `balanced` | Router, Ollama, OpenClaw |
| **Developer** | Compare model performance with A/B testing | `balanced` | Parallel Inference, A/B Testing |
| **Data Scientist** | Fine-tune routing based on query patterns | `balanced` | Self-Learning Engine, Request Indexer |
| **DevOps Engineer** | Deploy monitored AI gateway in production | `full` | Router, Nginx, Prometheus, Grafana |
| **DevOps Engineer** | Automate incident response | `full` | Incident Diagnostics, Resource Intelligence |
| **Product Owner** | Build AI-powered Telegram bot MVP | `light` | Telegram Bot, Router |
| **Product Owner** | Reduce AI costs with smart caching | `balanced` | Request Indexer, Knowledge Base, Budget Manager |
| **Enterprise** | Multi-tenant AI platform with rate limiting | `full` | Tenant Manager, Rate Limiter, Gateway |
| **Enterprise** | Build internal knowledge base from AI interactions | `full` | Knowledge Base, Context Summarizer |
| **Researcher** | Benchmark multiple LLMs on same prompts | `balanced` | Parallel Inference, Quality Evaluator |

---

## Management Scripts

```bash
# Install
bash scripts/install.sh

# Update to latest version
bash scripts/update.sh

# Uninstall
bash scripts/uninstall.sh
```

---

## Documentation

- **[Introduction](./docs/01-introduction.md)** — Project vision and goals
- **[Getting Started Guide](./docs/02-getting-started.md)** — Detailed installation walkthrough
- **[Use-Case Tree](./docs/03-use-cases.md)** — Scenarios and configuration guides
- **[Architecture Deep Dive](./docs/04-architecture.md)** — Monorepo structure and service interactions

---

## Contributing

We welcome contributions from the community. Whether it's a bug report, a new feature, or improvements to the documentation, please feel free to open an issue or submit a pull request.

## License

This project is licensed under the **MIT License**. See the [LICENSE](LICENSE) file for details.

<!-- audit-2026-12-16:start -->
## 🔎 Состояние репозитория (аудит 16.12.2026)

| Параметр | Значение |
|---|---|
| Статус | **Сборка не работает.** Монорепозиторий pnpm (apps/router-ui, apps/telegram-bot, packages/*), собранный из кода `ai-router` v3.0 и других проектов; репозиторий **публичный**; последний коммит 03.09.2026 |
| Стек | TypeScript/React (216), TypeScript (132), Shell (9), HTML (2), CSS (2) |
| Объём | 431 файлов, ~67081 строк кода |
| CI | GitHub Actions не настроены. |

### Исправлено в рамках ревью

- `packages/deployment-kit/scripts/harden_server.sh`, `health_check.sh`, `incident_snapshot.sh` начинались и заканчивались строкой `'''` (остаток Python-строки, из которой скрипты были скопированы). Bash трактовал её как команду — скрипты были неработоспособны. Удалено, ShellCheck без ошибок.

### Известные проблемы и рекомендации

- **`pnpm build` падает.** `apps/telegram-bot` вызывает `vite build`, но не объявляет `vite`, `react`, `react-dom`, `@tanstack/react-query`, `@trpc/react-query`, Radix UI (~25 пакетов) и др. — всего около 40 зависимостей. `apps/router-ui` использует `vite-plugin-manus-runtime`, 27 пакетов `@radix-ui/*`, а также `@apollo/server`, `@graphql-tools/schema`, `graphql-subscriptions`, `graphql-ws`, `ws` и React Native/Expo (из каталога мобильного приложения), не объявленные в `package.json`. Полный список: см. PR.
- `apps/router-ui/server` — тот же код, что и в `ai-router` v3.0: импорты несуществующих функций (`getSignalStats`, `getHaluGuardStats`, `callTool`, `createStreamingManager`, `db` и др.) и ~180 ошибок TypeScript. Даже после добавления зависимостей серверная сборка (esbuild) не пройдёт без доработки модулей.
- Рекомендация: либо довести v3 до рабочего состояния в `ai-router` и затем перенести в монорепозиторий, либо откатить router-ui к последней собиравшейся версии ai-router. Это отдельная задача на несколько дней.
- README описывает «40+ серверных модулей» и «44 таблицы» как готовую функциональность — до восстановления сборки стоит пометить проект как экспериментальный.
- Тегов на GitHub нет.

### Переменные окружения

Переменные, которые читает код (найдены автоматически; значения — в `.env`, в репозиторий не коммитить):

- **BUDGET**: `BUDGET_LIMIT_DAILY`, `BUDGET_LIMIT_MONTHLY`
- **BUILT**: `BUILT_IN_FORGE_API_KEY`, `BUILT_IN_FORGE_API_URL`
- **DATABASE**: `DATABASE_URL`
- **GO**: `GO_ROUTER_PORT`
- **GRAFANA**: `GRAFANA_API_KEY`, `GRAFANA_URL`
- **JWT**: `JWT_SECRET`
- **LOKI**: `LOKI_URL`
- **NODE**: `NODE_ENV`
- **OAUTH**: `OAUTH_SERVER_URL`
- **OLLAMA**: `OLLAMA_MODEL`, `OLLAMA_URL`
- **OPENAI**: `OPENAI_API_KEY`
- **OWNER**: `OWNER_OPEN_ID`
- **PORT**: `PORT`
- **PROMETHEUS**: `PROMETHEUS_URL`
- **TELEGRAM**: `TELEGRAM_ALLOWED_USERS`, `TELEGRAM_BOT_TOKEN`
- **TEST**: `TEST_BASE_URL`
- **VITE**: `VITE_APP_ID`, `VITE_FRONTEND_FORGE_API_KEY`, `VITE_FRONTEND_FORGE_API_URL`, `VITE_OAUTH_PORTAL_URL`, `VITE_TG_BOT_USERNAME`

Шаблон: `.env.example` → скопируйте в `.env` и заполните.

<!-- audit-2026-12-16:end -->
