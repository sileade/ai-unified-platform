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

<!-- KANEO-PROCESS-DOCS:START -->

## Управляемая документация проекта и процессов

**Проект:** Claris AI — Enterprise AI Governance  
**Kaneo ID:** `bw8iwrdd35fz03ahsx9rbcb4`  
**Slug:** `CLA`  
**Текущий repository:** `ai-unified-platform`  
**Документационная ветка:** `kaneo-processes`  
**Количество этапов:** 11  
**Статус задач:** `To Do`

> Этот раздел синхронизирован с карточкой проекта и уникальными процессными задачами Kaneo. Рабочая default branch не изменяется; обновляется только документационная ветка.

### Назначение и контекст

Claris AI (AI Unified Platform) представляет собой управляющий слой корпоративного искусственного интеллекта. Платформа предоставляет инфраструктуру для маршрутизации, балансировки нагрузки, параллельного инференса и оркестрации множества провайдеров LLM.

Решение реализовано как монорепозиторий с использованием pnpm workspaces и Docker. Включает в себя умный AI-маршрутизатор, Telegram-бота, панель администратора и локального AI-ассистента. В настоящий момент публичная демонстрационная страница работает, заявлены более 15 модулей и 6-этапный pipeline.

Проект находится на стадии прототипа или подготовки пилота с уровнем готовности ядра 40%. Следующий ключевой этап заключается в обеспечении персистентности данных, интеграции реальных LLM, запуске операторского дашборда и выборе одного измеримого пилота для демонстрации ценности.

### Миссия

Обеспечить единую, масштабируемую и безопасную инфраструктуру для управления корпоративными AI-решениями любой сложности.

### Входит в scope

- Оркестрация внешних API и локальных моделей LLM
- Умная маршрутизация запросов с балансировкой нагрузки
- Параллельный инференс для выбора лучшего ответа
- Управление доступом на основе ролей (RBAC)
- Аудит и логирование AI-решений
- A/B тестирование моделей на реальном трафике
- Интеграция с Telegram для управления контентом
- Мониторинг и аналитика использования ресурсов

### Не входит в scope

- Разработка собственных фундаментальных LLM моделей
- Создание конечных бизнес-приложений вне рамок платформы
- Обучение моделей на пользовательских данных без явного согласия
- Предоставление публичного API для сторонних сервисов без авторизации

### Репозитории проекта

- **ai-unified-platform**: [Forgejo](https://git.nodkeys.com/ilea/ai-unified-platform) · [GitHub](https://github.com/sileade/ai-unified-platform) · [Process branch](https://git.nodkeys.com/ilea/ai-unified-platform/src/branch/kaneo-processes/README.md)

### Компоненты

| Компонент | Роль | Подтверждение/проверка |
|---|---|---|
| Intelligent AI Router | Самообучающийся LLM-шлюз с 40+ серверными модулями для маршрутизации и оркестрации. | Упоминается в README как 'Intelligent AI Router' и в списке модулей. |
| Telegram Bot & Admin Panel | Интерфейс для генерации контента, управления блогом и взаимодействия с AI. | Упоминается в README как 'Telegram Bot & Admin Panel'. |
| Local AI Assistant | Комплект для развертывания локальной AI-среды с использованием OpenClaw и Ollama. | Упоминается в README как 'Local AI Assistant'. |
| Deployment & Operations Kit | Скрипты, Docker-конфигурации и стек мониторинга для production-развертывания. | Упоминается в README как 'Deployment & Operations Kit'. |

### Зависимости

- Docker и Docker Compose v2+ для развертывания
- Внешние API провайдеров LLM (OpenAI, Anthropic и др.)
- Локальные инференс-серверы (Ollama, vLLM, LM Studio)
- MySQL/TiDB для хранения данных и Drizzle ORM
- Prometheus, Grafana и Loki для мониторинга и логирования

### Карта процесса

| № | Код | Этап | Приоритет | Контрольная точка |
|---:|---|---|---|---|
| 1 | `[CLA-P01]` | Claris AI — Enterprise AI Governance — Подготовка окружения и верификация текущей кодовой базы | `high` | [CLA-P01-C01] Claris AI — Enterprise AI Governance — контроль результата «Claris AI — Enterprise AI Governance — Подготовка окружения и верификация текущей кодовой базы»: Доступность Router UI по адресу http://localhost:5000 без критических ошибок в логах. |
| 2 | `[CLA-P02]` | Claris AI — Enterprise AI Governance — Аудит реализации персистентности данных в Drizzle ORM | `high` | [CLA-P02-C01] Claris AI — Enterprise AI Governance — контроль результата «Claris AI — Enterprise AI Governance — Аудит реализации персистентности данных в Drizzle ORM»: Наличие задокументированных сценариев потери или искажения данных при перезапуске сервисов. |
| 3 | `[CLA-P03]` | Claris AI — Enterprise AI Governance — Доработка механизма персистентности и миграция схемы | `high` | [CLA-P03-C01] Claris AI — Enterprise AI Governance — контроль результата «Claris AI — Enterprise AI Governance — Доработка механизма персистентности и миграция схемы»: Успешное прохождение тестов на сохранение контекста после жесткой перезагрузки контейнеров. |
| 4 | `[CLA-P04]` | Claris AI — Enterprise AI Governance — Интеграция и тестирование реальных провайдеров LLM | `high` | [CLA-P04-C01] Claris AI — Enterprise AI Governance — контроль результата «Claris AI — Enterprise AI Governance — Интеграция и тестирование реальных провайдеров LLM»: Успешная маршрутизация запроса к внешнему API и получение ответа менее чем за 5 секунд. |
| 5 | `[CLA-P05]` | Claris AI — Enterprise AI Governance — Настройка и запуск операторского дашборда | `high` | [CLA-P05-C01] Claris AI — Enterprise AI Governance — контроль результата «Claris AI — Enterprise AI Governance — Настройка и запуск операторского дашборда»: Отображение актуальных данных о запросах и затратах на дашбордах Grafana. |
| 6 | `[CLA-P06]` | Claris AI — Enterprise AI Governance — Проектирование сценария измеримого пилота | `medium` | [CLA-P06-C01] Claris AI — Enterprise AI Governance — контроль результата «Claris AI — Enterprise AI Governance — Проектирование сценария измеримого пилота»: Утвержденный документ с описанием сценария пилота и измеримыми метриками успеха. |
| 7 | `[CLA-P07]` | Claris AI — Enterprise AI Governance — Настройка маршрутизации и A/B тестирования для пилота | `medium` | [CLA-P07-C01] Claris AI — Enterprise AI Governance — контроль результата «Claris AI — Enterprise AI Governance — Настройка маршрутизации и A/B тестирования для пилота»: Наличие данных о результатах A/B тестирования в базе данных и на дашбордах. |
| 8 | `[CLA-P08]` | Claris AI — Enterprise AI Governance — Проведение нагрузочного тестирования пилотной конфигурации | `high` | [CLA-P08-C01] Claris AI — Enterprise AI Governance — контроль результата «Claris AI — Enterprise AI Governance — Проведение нагрузочного тестирования пилотной конфигурации»: Платформа обрабатывает ожидаемую нагрузку без деградации времени ответа более чем на 20%. |
| 9 | `[CLA-P09]` | Claris AI — Enterprise AI Governance — Запуск пилота и сбор обратной связи | `urgent` | [CLA-P09-C01] Claris AI — Enterprise AI Governance — контроль результата «Claris AI — Enterprise AI Governance — Запуск пилота и сбор обратной связи»: Первые 100 успешных запросов от реальных пользователей пилота зафиксированы в системе. |
| 10 | `[CLA-P10]` | Claris AI — Enterprise AI Governance — Анализ результатов пилота и оценка метрик успеха | `high` | [CLA-P10-C01] Claris AI — Enterprise AI Governance — контроль результата «Claris AI — Enterprise AI Governance — Анализ результатов пилота и оценка метрик успеха»: Сводный отчет содержит четкий вывод о достижении или недостижении целей пилота. |
| 11 | `[CLA-P11]` | Claris AI — Enterprise AI Governance — Принятие решения Go/No-Go и планирование масштабирования | `high` | [CLA-P11-C01] Claris AI — Enterprise AI Governance — контроль результата «Claris AI — Enterprise AI Governance — Принятие решения Go/No-Go и планирование масштабирования»: Официально зафиксированное решение Go/No-Go в протоколе встречи. |

### Детальные этапы

#### [CLA-P01] Claris AI — Enterprise AI Governance — Подготовка окружения и верификация текущей кодовой базы

**Приоритет:** `high`

**Цель этапа**

Подтвердить развертываемость текущего ядра (40% готовности) в профиле 'balanced'.

**Входы и зависимости**

- Репозиторий ai-unified-platform (ветка main)
- Docker Compose конфигурация
- Скрипты установки (scripts/install.sh)

**Шаги выполнения**

1. [CLA-P01-S01] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Подготовка окружения и верификация текущей кодовой базы»: Клонировать репозиторий ai-unified-platform и переключиться на ветку main.
2. [CLA-P01-S02] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Подготовка окружения и верификация текущей кодовой базы»: Запустить интерактивный инсталлятор (scripts/install.sh) с выбором профиля 'balanced'.
3. [CLA-P01-S03] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Подготовка окружения и верификация текущей кодовой базы»: Проверить успешность запуска контейнеров Router UI, MySQL, Telegram Bot, Ollama и OpenClaw.
4. [CLA-P01-S04] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Подготовка окружения и верификация текущей кодовой базы»: Зафиксировать текущие версии зависимостей и возможные предупреждения при сборке.

**Контрольная точка**

[CLA-P01-C01] Claris AI — Enterprise AI Governance — контроль результата «Claris AI — Enterprise AI Governance — Подготовка окружения и верификация текущей кодовой базы»: Доступность Router UI по адресу http://localhost:5000 без критических ошибок в логах.

**Критерии приёмки**

- [CLA-P01-A01] Для результата «Claris AI — Enterprise AI Governance — Подготовка окружения и верификация текущей кодовой базы»: Скрипт установки завершается без ошибок.
- [CLA-P01-A02] Для результата «Claris AI — Enterprise AI Governance — Подготовка окружения и верификация текущей кодовой базы»: Все контейнеры профиля 'balanced' находятся в статусе 'running'.
- [CLA-P01-A03] Для результата «Claris AI — Enterprise AI Governance — Подготовка окружения и верификация текущей кодовой базы»: Router UI отвечает HTTP 200 на главной странице.

**Артефакты**

- Отчет о развертывании профиля 'balanced'
- Логи запуска контейнеров

**Риски и откат**

Риск: несовместимость версий Docker или зависимостей. Откат: очистка созданных контейнеров и томов, возврат к предыдущему состоянию окружения.

#### [CLA-P02] Claris AI — Enterprise AI Governance — Аудит реализации персистентности данных в Drizzle ORM

**Приоритет:** `high`

**Цель этапа**

Выявить пробелы в текущей схеме БД (44 таблицы) и реализации сохранения контекста.

**Входы и зависимости**

- Пакет db-schema (Drizzle ORM)
- Код модулей contextSummarizer и memoryEngine
- Отчет о развертывании из [CLA-01]

**Шаги выполнения**

1. [CLA-P02-S01] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Аудит реализации персистентности данных в Drizzle ORM»: Проанализировать структуру 44 таблиц в пакете db-schema на предмет полноты связей.
2. [CLA-P02-S02] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Аудит реализации персистентности данных в Drizzle ORM»: Проверить реализацию записи и чтения истории запросов в модуле memoryEngine.
3. [CLA-P02-S03] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Аудит реализации персистентности данных в Drizzle ORM»: Протестировать сохранение контекста диалогов между сессиями в Router UI.
4. [CLA-P02-S04] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Аудит реализации персистентности данных в Drizzle ORM»: Сформировать список необходимых доработок для обеспечения полной персистентности.

**Контрольная точка**

[CLA-P02-C01] Claris AI — Enterprise AI Governance — контроль результата «Claris AI — Enterprise AI Governance — Аудит реализации персистентности данных в Drizzle ORM»: Наличие задокументированных сценариев потери или искажения данных при перезапуске сервисов.

**Критерии приёмки**

- [CLA-P02-A01] Для результата «Claris AI — Enterprise AI Governance — Аудит реализации персистентности данных в Drizzle ORM»: Схема базы данных полностью проанализирована.
- [CLA-P02-A02] Для результата «Claris AI — Enterprise AI Governance — Аудит реализации персистентности данных в Drizzle ORM»: Выявлены и описаны минимум 2 сценария сбоя персистентности.
- [CLA-P02-A03] Для результата «Claris AI — Enterprise AI Governance — Аудит реализации персистентности данных в Drizzle ORM»: Список доработок содержит конкретные задачи для пакета db-schema.

**Артефакты**

- Аудит-отчет по схеме БД
- Список задач на доработку персистентности

**Риски и откат**

Риск: выявление архитектурных ограничений в текущей схеме. Откат: не требуется (задача исследовательская).

#### [CLA-P03] Claris AI — Enterprise AI Governance — Доработка механизма персистентности и миграция схемы

**Приоритет:** `high`

**Цель этапа**

Обеспечить надежное сохранение истории запросов и контекста диалогов.

**Входы и зависимости**

- Список задач на доработку из [CLA-02]
- Пакет db-schema
- Модуль memoryEngine

**Шаги выполнения**

1. [CLA-P03-S01] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Доработка механизма персистентности и миграция схемы»: Внести необходимые изменения в схему Drizzle ORM (пакет db-schema).
2. [CLA-P03-S02] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Доработка механизма персистентности и миграция схемы»: Сгенерировать и применить миграции базы данных.
3. [CLA-P03-S03] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Доработка механизма персистентности и миграция схемы»: Обновить логику сохранения и извлечения данных в модуле memoryEngine.
4. [CLA-P03-S04] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Доработка механизма персистентности и миграция схемы»: Провести интеграционное тестирование сохранения контекста при эмуляции сбоев.

**Контрольная точка**

[CLA-P03-C01] Claris AI — Enterprise AI Governance — контроль результата «Claris AI — Enterprise AI Governance — Доработка механизма персистентности и миграция схемы»: Успешное прохождение тестов на сохранение контекста после жесткой перезагрузки контейнеров.

**Критерии приёмки**

- [CLA-P03-A01] Для результата «Claris AI — Enterprise AI Governance — Доработка механизма персистентности и миграция схемы»: Миграции БД применяются без ошибок.
- [CLA-P03-A02] Для результата «Claris AI — Enterprise AI Governance — Доработка механизма персистентности и миграция схемы»: История запросов корректно сохраняется и отображается после перезапуска сервисов.
- [CLA-P03-A03] Для результата «Claris AI — Enterprise AI Governance — Доработка механизма персистентности и миграция схемы»: Тесты на персистентность завершаются успешно.

**Артефакты**

- Файлы миграций Drizzle ORM
- Обновленный код пакета db-schema и модуля memoryEngine

**Риски и откат**

Риск: потеря существующих данных при миграции. Откат: восстановление базы данных из резервной копии перед применением миграций.

#### [CLA-P04] Claris AI — Enterprise AI Governance — Интеграция и тестирование реальных провайдеров LLM

**Приоритет:** `high`

**Цель этапа**

Подключить и верифицировать работу минимум двух внешних API (например, OpenAI, Anthropic).

**Входы и зависимости**

- Модуль providerAdapter
- Документация внешних API
- Тестовые ключи доступа к API

**Шаги выполнения**

1. [CLA-P04-S01] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Интеграция и тестирование реальных провайдеров LLM»: Настроить учетные данные для выбранных провайдеров LLM в конфигурации платформы.
2. [CLA-P04-S02] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Интеграция и тестирование реальных провайдеров LLM»: Проверить корректность работы модуля providerAdapter с реальными API.
3. [CLA-P04-S03] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Интеграция и тестирование реальных провайдеров LLM»: Выполнить тестовые запросы через Router UI и убедиться в получении валидных ответов.
4. [CLA-P04-S04] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Интеграция и тестирование реальных провайдеров LLM»: Протестировать работу Smart Fallback Chain при эмуляции недоступности основного провайдера.

**Контрольная точка**

[CLA-P04-C01] Claris AI — Enterprise AI Governance — контроль результата «Claris AI — Enterprise AI Governance — Интеграция и тестирование реальных провайдеров LLM»: Успешная маршрутизация запроса к внешнему API и получение ответа менее чем за 5 секунд.

**Критерии приёмки**

- [CLA-P04-A01] Для результата «Claris AI — Enterprise AI Governance — Интеграция и тестирование реальных провайдеров LLM»: Учетные данные провайдеров безопасно хранятся и применяются.
- [CLA-P04-A02] Для результата «Claris AI — Enterprise AI Governance — Интеграция и тестирование реальных провайдеров LLM»: Запросы успешно обрабатываются реальными LLM.
- [CLA-P04-A03] Для результата «Claris AI — Enterprise AI Governance — Интеграция и тестирование реальных провайдеров LLM»: Механизм fallback корректно переключает запросы на локальную модель при сбое.

**Артефакты**

- Конфигурация провайдеров (без секретов)
- Отчет о тестировании интеграции с LLM

**Риски и откат**

Риск: блокировка аккаунтов или превышение лимитов API. Откат: отключение интеграции с внешними API и возврат к использованию только локальных моделей.

#### [CLA-P05] Claris AI — Enterprise AI Governance — Настройка и запуск операторского дашборда

**Приоритет:** `high`

**Цель этапа**

Обеспечить мониторинг метрик, логов и затрат в реальном времени.

**Входы и зависимости**

- Модули websocketDashboard и budgetManager
- Профиль развертывания 'full' (Prometheus, Grafana, Loki)
- Успешная интеграция LLM из [CLA-04]

**Шаги выполнения**

1. [CLA-P05-S01] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Настройка и запуск операторского дашборда»: Развернуть стек мониторинга (профиль 'full'), включая Prometheus, Grafana и Loki.
2. [CLA-P05-S02] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Настройка и запуск операторского дашборда»: Настроить сбор метрик из Router UI и модулей интеграции.
3. [CLA-P05-S03] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Настройка и запуск операторского дашборда»: Сконфигурировать дашборды в Grafana для отображения статистики запросов, задержек и затрат.
4. [CLA-P05-S04] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Настройка и запуск операторского дашборда»: Проверить работу модуля websocketDashboard для стриминга событий в реальном времени.

**Контрольная точка**

[CLA-P05-C01] Claris AI — Enterprise AI Governance — контроль результата «Claris AI — Enterprise AI Governance — Настройка и запуск операторского дашборда»: Отображение актуальных данных о запросах и затратах на дашбордах Grafana.

**Критерии приёмки**

- [CLA-P05-A01] Для результата «Claris AI — Enterprise AI Governance — Настройка и запуск операторского дашборда»: Стек мониторинга успешно развернут и функционирует.
- [CLA-P05-A02] Для результата «Claris AI — Enterprise AI Governance — Настройка и запуск операторского дашборда»: Метрики корректно собираются и визуализируются.
- [CLA-P05-A03] Для результата «Claris AI — Enterprise AI Governance — Настройка и запуск операторского дашборда»: Дашборды содержат информацию о затратах (Budget Manager) и состоянии провайдеров.

**Артефакты**

- Конфигурации Prometheus и Grafana
- Экспортированные JSON-файлы дашбордов

**Риски и откат**

Риск: высокая нагрузка на систему со стороны стека мониторинга. Откат: остановка контейнеров мониторинга и возврат к профилю 'balanced'.

#### [CLA-P06] Claris AI — Enterprise AI Governance — Проектирование сценария измеримого пилота

**Приоритет:** `medium`

**Цель этапа**

Определить бизнес-кейс, метрики успеха и целевую аудиторию для пилотного запуска.

**Входы и зависимости**

- Use-Case Tree из README
- Текущий статус платформы (персистентность, LLM, дашборд)
- Бизнес-требования к пилоту

**Шаги выполнения**

1. [CLA-P06-S01] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Проектирование сценария измеримого пилота»: Выбрать один сценарий из Use-Case Tree (например, 'Build internal knowledge base from AI interactions').
2. [CLA-P06-S02] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Проектирование сценария измеримого пилота»: Определить целевые метрики пилота (например, снижение затрат, улучшение качества ответов).
3. [CLA-P06-S03] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Проектирование сценария измеримого пилота»: Сформировать план развертывания пилота для ограниченной группы пользователей.
4. [CLA-P06-S04] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Проектирование сценария измеримого пилота»: Согласовать сценарий и метрики с заинтересованными сторонами.

**Контрольная точка**

[CLA-P06-C01] Claris AI — Enterprise AI Governance — контроль результата «Claris AI — Enterprise AI Governance — Проектирование сценария измеримого пилота»: Утвержденный документ с описанием сценария пилота и измеримыми метриками успеха.

**Критерии приёмки**

- [CLA-P06-A01] Для результата «Claris AI — Enterprise AI Governance — Проектирование сценария измеримого пилота»: Сценарий пилота четко определен и реализуем на текущей версии платформы.
- [CLA-P06-A02] Для результата «Claris AI — Enterprise AI Governance — Проектирование сценария измеримого пилота»: Метрики успеха измеримы с помощью настроенного операторского дашборда.
- [CLA-P06-A03] Для результата «Claris AI — Enterprise AI Governance — Проектирование сценария измеримого пилота»: План развертывания содержит сроки и ответственных.

**Артефакты**

- Документ 'План пилотного запуска'
- Список целевых метрик

**Риски и откат**

Риск: выбор нереализуемого сценария. Откат: пересмотр сценария и выбор альтернативного из Use-Case Tree.

#### [CLA-P07] Claris AI — Enterprise AI Governance — Настройка маршрутизации и A/B тестирования для пилота

**Приоритет:** `medium`

**Цель этапа**

Сконфигурировать платформу для проведения контролируемого эксперимента в рамках пилота.

**Входы и зависимости**

- План пилотного запуска из [CLA-06]
- Модули abTesting и parallelInference
- Операторский дашборд

**Шаги выполнения**

1. [CLA-P07-S01] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Настройка маршрутизации и A/B тестирования для пилота»: Настроить правила маршрутизации запросов для целевой группы пользователей пилота.
2. [CLA-P07-S02] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Настройка маршрутизации и A/B тестирования для пилота»: Сконфигурировать A/B тестирование для сравнения производительности двух различных моделей LLM.
3. [CLA-P07-S03] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Настройка маршрутизации и A/B тестирования для пилота»: Настроить параллельный инференс для критичных запросов, требующих высокой точности.
4. [CLA-P07-S04] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Настройка маршрутизации и A/B тестирования для пилота»: Проверить корректность сбора метрик по результатам A/B тестирования.

**Контрольная точка**

[CLA-P07-C01] Claris AI — Enterprise AI Governance — контроль результата «Claris AI — Enterprise AI Governance — Настройка маршрутизации и A/B тестирования для пилота»: Наличие данных о результатах A/B тестирования в базе данных и на дашбордах.

**Критерии приёмки**

- [CLA-P07-A01] Для результата «Claris AI — Enterprise AI Governance — Настройка маршрутизации и A/B тестирования для пилота»: Правила маршрутизации корректно применяются к целевой группе.
- [CLA-P07-A02] Для результата «Claris AI — Enterprise AI Governance — Настройка маршрутизации и A/B тестирования для пилота»: Запросы распределяются между моделями согласно настройкам A/B тестирования.
- [CLA-P07-A03] Для результата «Claris AI — Enterprise AI Governance — Настройка маршрутизации и A/B тестирования для пилота»: Метрики качества и скорости ответов собираются для каждой модели.

**Артефакты**

- Конфигурация маршрутизации и A/B тестирования
- Отчет о проверке сбора метрик

**Риски и откат**

Риск: некорректная настройка маршрутизации, влияющая на других пользователей. Откат: отключение правил A/B тестирования и возврат к стандартной маршрутизации.

#### [CLA-P08] Claris AI — Enterprise AI Governance — Проведение нагрузочного тестирования пилотной конфигурации

**Приоритет:** `high`

**Цель этапа**

Убедиться, что платформа выдержит ожидаемую нагрузку во время пилотного запуска.

**Входы и зависимости**

- Пилотная конфигурация платформы
- Инструменты нагрузочного тестирования (например, k6 или JMeter)
- Профиль развертывания 'full'

**Шаги выполнения**

1. [CLA-P08-S01] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Проведение нагрузочного тестирования пилотной конфигурации»: Разработать сценарии нагрузочного тестирования, имитирующие поведение пользователей пилота.
2. [CLA-P08-S02] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Проведение нагрузочного тестирования пилотной конфигурации»: Запустить нагрузочные тесты с постепенным увеличением количества одновременных запросов.
3. [CLA-P08-S03] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Проведение нагрузочного тестирования пилотной конфигурации»: Отслеживать использование ресурсов (CPU, память, сеть) и метрики производительности в Grafana.
4. [CLA-P08-S04] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Проведение нагрузочного тестирования пилотной конфигурации»: Проанализировать результаты и выявить узкие места в производительности платформы.

**Контрольная точка**

[CLA-P08-C01] Claris AI — Enterprise AI Governance — контроль результата «Claris AI — Enterprise AI Governance — Проведение нагрузочного тестирования пилотной конфигурации»: Платформа обрабатывает ожидаемую нагрузку без деградации времени ответа более чем на 20%.

**Критерии приёмки**

- [CLA-P08-A01] Для результата «Claris AI — Enterprise AI Governance — Проведение нагрузочного тестирования пилотной конфигурации»: Сценарии нагрузочного тестирования покрывают основные функции пилота.
- [CLA-P08-A02] Для результата «Claris AI — Enterprise AI Governance — Проведение нагрузочного тестирования пилотной конфигурации»: Результаты тестирования задокументированы, включая максимальную пропускную способность.
- [CLA-P08-A03] Для результата «Claris AI — Enterprise AI Governance — Проведение нагрузочного тестирования пилотной конфигурации»: Узкие места идентифицированы и предложены варианты их устранения.

**Артефакты**

- Сценарии нагрузочного тестирования
- Отчет о результатах нагрузочного тестирования

**Риски и откат**

Риск: падение платформы во время тестирования. Откат: перезапуск сервисов и снижение интенсивности тестовой нагрузки.

#### [CLA-P09] Claris AI — Enterprise AI Governance — Запуск пилота и сбор обратной связи

**Приоритет:** `urgent`

**Цель этапа**

Предоставить доступ к платформе целевой группе пользователей и начать сбор данных.

**Входы и зависимости**

- План пилотного запуска
- Успешные результаты нагрузочного тестирования из [CLA-08]
- Целевая группа пользователей

**Шаги выполнения**

1. [CLA-P09-S01] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Запуск пилота и сбор обратной связи»: Активировать пилотную конфигурацию для целевой группы пользователей.
2. [CLA-P09-S02] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Запуск пилота и сбор обратной связи»: Провести онбординг пользователей, предоставив инструкции по работе с платформой.
3. [CLA-P09-S03] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Запуск пилота и сбор обратной связи»: Начать непрерывный мониторинг метрик пилота через операторский дашборд.
4. [CLA-P09-S04] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Запуск пилота и сбор обратной связи»: Организовать каналы сбора качественной обратной связи (например, через Telegram-бота).

**Контрольная точка**

[CLA-P09-C01] Claris AI — Enterprise AI Governance — контроль результата «Claris AI — Enterprise AI Governance — Запуск пилота и сбор обратной связи»: Первые 100 успешных запросов от реальных пользователей пилота зафиксированы в системе.

**Критерии приёмки**

- [CLA-P09-A01] Для результата «Claris AI — Enterprise AI Governance — Запуск пилота и сбор обратной связи»: Пользователи имеют доступ к платформе и могут выполнять запросы.
- [CLA-P09-A02] Для результата «Claris AI — Enterprise AI Governance — Запуск пилота и сбор обратной связи»: Метрики пилота отображаются на дашбордах в реальном времени.
- [CLA-P09-A03] Для результата «Claris AI — Enterprise AI Governance — Запуск пилота и сбор обратной связи»: Каналы сбора обратной связи функционируют.

**Артефакты**

- Инструкции для пользователей пилота
- Журнал запуска пилота

**Риски и откат**

Риск: критические ошибки в работе платформы у реальных пользователей. Откат: оперативная приостановка пилота и возврат пользователей на предыдущие решения.

#### [CLA-P10] Claris AI — Enterprise AI Governance — Анализ результатов пилота и оценка метрик успеха

**Приоритет:** `high`

**Цель этапа**

Сравнить фактические результаты пилота с целевыми метриками.

**Входы и зависимости**

- Данные операторского дашборда
- Собранная обратная связь от пользователей
- Список целевых метрик из [CLA-06]

**Шаги выполнения**

1. [CLA-P10-S01] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Анализ результатов пилота и оценка метрик успеха»: Выгрузить и агрегировать данные о производительности, затратах и качестве ответов за период пилота.
2. [CLA-P10-S02] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Анализ результатов пилота и оценка метрик успеха»: Проанализировать качественную обратную связь от пользователей.
3. [CLA-P10-S03] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Анализ результатов пилота и оценка метрик успеха»: Сравнить фактические показатели с целевыми метриками, определенными на этапе проектирования.
4. [CLA-P10-S04] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Анализ результатов пилота и оценка метрик успеха»: Подготовить сводный аналитический отчет о результатах пилота.

**Контрольная точка**

[CLA-P10-C01] Claris AI — Enterprise AI Governance — контроль результата «Claris AI — Enterprise AI Governance — Анализ результатов пилота и оценка метрик успеха»: Сводный отчет содержит четкий вывод о достижении или недостижении целей пилота.

**Критерии приёмки**

- [CLA-P10-A01] Для результата «Claris AI — Enterprise AI Governance — Анализ результатов пилота и оценка метрик успеха»: Данные корректно агрегированы и проанализированы.
- [CLA-P10-A02] Для результата «Claris AI — Enterprise AI Governance — Анализ результатов пилота и оценка метрик успеха»: Отчет включает количественные (метрики) и качественные (отзывы) показатели.
- [CLA-P10-A03] Для результата «Claris AI — Enterprise AI Governance — Анализ результатов пилота и оценка метрик успеха»: Сформулированы объективные выводы об успешности пилота.

**Артефакты**

- Сводный аналитический отчет о результатах пилота
- Презентация с ключевыми выводами

**Риски и откат**

Риск: недостаточность данных для объективной оценки. Откат: продление сроков пилота для сбора дополнительной статистики.

#### [CLA-P11] Claris AI — Enterprise AI Governance — Принятие решения Go/No-Go и планирование масштабирования

**Приоритет:** `high`

**Цель этапа**

Определить дальнейшую судьбу проекта на основе результатов пилота.

**Входы и зависимости**

- Сводный аналитический отчет из [CLA-10]
- Заинтересованные стороны (стейкхолдеры)
- Паспорт проекта

**Шаги выполнения**

1. [CLA-P11-S01] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Принятие решения Go/No-Go и планирование масштабирования»: Провести встречу со стейкхолдерами для презентации результатов пилота.
2. [CLA-P11-S02] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Принятие решения Go/No-Go и планирование масштабирования»: Обсудить выявленные проблемы, риски и потенциал масштабирования платформы.
3. [CLA-P11-S03] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Принятие решения Go/No-Go и планирование масштабирования»: Принять формальное решение Go/No-Go о дальнейшем развитии и внедрении.
4. [CLA-P11-S04] Claris AI — Enterprise AI Governance — этап «Claris AI — Enterprise AI Governance — Принятие решения Go/No-Go и планирование масштабирования»: В случае решения 'Go', разработать высокоуровневый план масштабирования платформы.

**Контрольная точка**

[CLA-P11-C01] Claris AI — Enterprise AI Governance — контроль результата «Claris AI — Enterprise AI Governance — Принятие решения Go/No-Go и планирование масштабирования»: Официально зафиксированное решение Go/No-Go в протоколе встречи.

**Критерии приёмки**

- [CLA-P11-A01] Для результата «Claris AI — Enterprise AI Governance — Принятие решения Go/No-Go и планирование масштабирования»: Встреча со стейкхолдерами проведена.
- [CLA-P11-A02] Для результата «Claris AI — Enterprise AI Governance — Принятие решения Go/No-Go и планирование масштабирования»: Решение Go/No-Go обосновано результатами пилота.
- [CLA-P11-A03] Для результата «Claris AI — Enterprise AI Governance — Принятие решения Go/No-Go и планирование масштабирования»: При положительном решении сформирован план масштабирования.

**Артефакты**

- Протокол встречи с решением Go/No-Go
- Высокоуровневый план масштабирования (опционально)
- Обновленный паспорт проекта

**Риски и откат**

Риск: разногласия между стейкхолдерами при принятии решения. Откат: назначение дополнительного этапа анализа или повторного пилота с измененными условиями.

### Ключевые риски

| Риск | Влияние | Мера | Триггер отката |
|---|---|---|---|
| Нестабильность работы внешних API провайдеров LLM. | Задержки или отказы в обслуживании запросов пользователей. | Использование Smart Fallback Chain (External API → Local Ollama → Built-in Rules Engine). | Падение успешности запросов к внешним API ниже 95%. |
| Проблемы с персистентностью данных при масштабировании. | Потеря контекста диалогов или истории запросов. | Проведение нагрузочного тестирования базы данных и оптимизация схемы Drizzle ORM. | Ошибки записи в базу данных или превышение времени отклика. |
| Сложность настройки локального окружения для новых разработчиков. | Увеличение времени онбординга и снижение скорости разработки. | Поддержка интерактивного инсталлятора и различных профилей развертывания (light, balanced, full). | Массовые жалобы на проблемы с установкой платформы. |

### Эксплуатационные контроли

| Контроль | Доказательство | Периодичность/триггер |
|---|---|---|
| Мониторинг доступности провайдеров LLM. | Метрики в Prometheus и дашборды в Grafana. | Непрерывно (каждую минуту). |
| Анализ логов маршрутизации и ошибок инференса. | Записи в Loki и отчеты модуля Incident Diagnostics. | Ежедневно. |
| Контроль бюджета и затрат на использование API. | Отчеты модуля Budget Manager. | Еженедельно. |

### Стратегия проверки

- Проверка работы публичной демонстрационной страницы и доступности заявленных модулей.
- Тестирование 6-этапного pipeline на различных сценариях использования.
- Валидация работы ролевой модели доступа (RBAC) и функций аудита.
- Оценка производительности параллельного инференса и самообучающейся оптимизации.
- Проверка корректности сохранения и восстановления контекста диалогов.

### Примечания к документации

- Необходимо сохранить структуру README, включая описание профилей развертывания (light, balanced, full) и сценариев использования (Use-Case Tree). Уточнить статус готовности модулей и персистентности данных.

### Связи

- Kaneo: https://kaneo.nodkeys.com/project/bw8iwrdd35fz03ahsx9rbcb4
- Forgejo: https://git.nodkeys.com/ilea/ai-unified-platform
- GitHub: https://github.com/sileade/ai-unified-platform
- Git policy: двусторонняя fast-forward-only; force-push запрещён; divergence требует ручного merge.

<!-- KANEO-PROCESS-DOCS:END -->
