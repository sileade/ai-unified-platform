# Architecture Deep Dive

This document provides a detailed look into the architecture of the `AI Unified Platform` monorepo.

## Monorepo Structure (`pnpm workspaces`)

The project uses `pnpm workspaces` to manage the multiple projects within this single repository. This approach allows for:

- **Shared Dependencies:** A single `pnpm-lock.yaml` file in the root, reducing duplication and ensuring consistent dependency versions across the workspace.
- **Cross-Package Linking:** Packages within the workspace can depend on each other directly. `pnpm` creates symlinks, so changes in one package are instantly available to others that depend on it.
- **Efficient Installation:** `pnpm`'s content-addressable store saves disk space and speeds up installation.

Our workspace is defined in `pnpm-workspace.yaml` and is split into two main categories:

- `apps/*`: These are the deployable applications, such as the main web UI or the Telegram bot. They are the consumers of the packages.
- `packages/*`: These are the shared libraries, components, and tools that provide functionality to the apps.

### Directory Layout

```
/ai-unified-platform
├── apps/
│   ├── router-ui/        # Main web app (React + tRPC + Express)
│   └── telegram-bot/     # Telegram bot (Grammy + tRPC)
│
├── packages/
│   ├── core-router/      # High-performance Go routing core
│   ├── db-schema/        # Shared Drizzle ORM database schema
│   ├── shared-ui/        # Shared React UI components
│   └── deployment-kit/   # Install scripts, Docker configs, etc.
│
├── docker/                 # Docker configs and assets
├── docs/                   # Project documentation
├── scripts/                # Top-level helper scripts
└── ...
```

## Core Components

### `apps/router-ui`

This is the heart of the platform. It is a full-stack TypeScript application that includes:

- **Frontend:** A `React` single-page application built with `Vite` that provides the main dashboard for configuring the router, viewing analytics, and managing models.
- **Backend:** An `Express` server with a `tRPC` API. tRPC allows us to have end-to-end typesafe APIs without the need for code generation.
- **Database:** It connects to the `MySQL` database using `Drizzle ORM` and the shared `@ai-platform/db-schema` package.

### `apps/telegram-bot`

This application uses the `grammy` library to create a Telegram bot. It is designed to be a lightweight interface to the AI platform. It does not contain any complex business logic itself; instead, it acts as a client to the `router-ui`'s tRPC API. This separation of concerns makes it easy to maintain and extend.

### `packages/db-schema`

This is one of the most critical shared packages. It contains the complete `Drizzle ORM` schema for the entire platform. By centralizing the database schema, we ensure that:

- All applications have a consistent view of the data model.
- Migrations are managed from a single location (`drizzle-kit`).
- There is a single source of truth for all database table and column definitions.

### `packages/shared-ui`

This package contains a library of `React` components built with `Radix UI` and `Tailwind CSS`. These are the building blocks for our user interfaces. By extracting them into a shared package, we ensure a consistent look and feel across all applications and avoid code duplication.

### `packages/deployment-kit`

This package contains all the logic and assets needed to deploy and manage the platform. It includes:

- The universal `install.sh`, `update.sh`, and `uninstall.sh` scripts.
- Templates for configuration files.
- Reference documentation and guides.

## Docker and Containerization

The entire platform is designed to be run via `Docker`. The `docker/docker-compose.yml` file is the single entry point for starting all services.

### Docker Compose Profiles

To provide flexibility and manage resource usage, we use **Docker Compose profiles**. This allows us to define different sets of services that can be started together.

- **`light`:** The bare minimum for development. Includes the `router-ui`, `telegram-bot`, and `mysql`.
- **`balanced`:** Adds `ollama` for local AI and `openclaw-gateway` for agent execution.
- **`full`:** The complete production setup. Adds the monitoring stack (`prometheus`, `grafana`, `loki`), `nginx` as a reverse proxy, and the `openclaw-sandbox`.

### Multi-Stage Dockerfiles

We use multi-stage builds in our `Dockerfile`s (e.g., `docker/Dockerfile.router`) to create lean, optimized production images. The typical stages are:

1.  **Builder Stage:** This stage installs all `devDependencies`, builds the application (e.g., using `vite build` and `esbuild`), and compiles any necessary assets.
2.  **Production Stage:** This is a clean, minimal base image. We copy only the built artifacts and the `node_modules` required for production from the builder stage. This results in a smaller, more secure image with a faster startup time.
