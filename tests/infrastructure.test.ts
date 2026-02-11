import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "fs";
import { resolve } from "path";

const ROOT = resolve(__dirname, "..");

function readFile(path: string): string {
  const fullPath = resolve(ROOT, path);
  if (!existsSync(fullPath)) return "";
  return readFileSync(fullPath, "utf-8");
}

describe("Infrastructure — Configuration Tests", () => {

  describe("Docker Compose", () => {
    const compose = readFile("docker/docker-compose.yml");

    it("should exist", () => {
      expect(compose.length).toBeGreaterThan(0);
    });

    it("should define all 12 services", () => {
      const services = [
        "router-ui", "telegram-bot", "mysql", "ollama",
        "openclaw-gateway", "openclaw-sandbox", "prometheus",
        "node-exporter", "loki", "promtail", "grafana", "nginx",
      ];
      services.forEach(svc => {
        expect(compose).toContain(svc + ":");
      });
    });

    it("should define healthcheck for critical services", () => {
      // router-ui, mysql, openclaw-gateway should have healthchecks
      const healthcheckCount = (compose.match(/healthcheck:/g) || []).length;
      expect(healthcheckCount).toBeGreaterThanOrEqual(3);
    });

    it("should define all required volumes", () => {
      const volumes = ["mysql-data", "router-data", "router-cache", "ollama-models", "prometheus-data", "loki-data", "grafana-data"];
      volumes.forEach(vol => {
        expect(compose).toContain(vol);
      });
    });

    it("should define both networks", () => {
      expect(compose).toContain("platform-net");
      expect(compose).toContain("monitoring-net");
    });

    it("should use profiles for optional services", () => {
      expect(compose).toContain("profiles:");
      expect(compose).toContain("- balanced");
      expect(compose).toContain("- full");
    });

    it("should set restart policy for all services", () => {
      const restartCount = (compose.match(/restart: unless-stopped/g) || []).length;
      expect(restartCount).toBeGreaterThanOrEqual(10);
    });

    it("should use environment variable defaults", () => {
      expect(compose).toContain("${ROUTER_PORT:-5000}");
      expect(compose).toContain("${MYSQL_PASSWORD:-ai_platform_secret}");
    });
  });

  describe("Environment Configuration", () => {
    const envExample = readFile(".env.example");

    it("should exist", () => {
      expect(envExample.length).toBeGreaterThan(0);
    });

    it("should define all required variables", () => {
      const requiredVars = [
        "ROUTER_PROFILE", "MYSQL_ROOT_PASSWORD", "MYSQL_PASSWORD",
        "ROUTER_PORT", "OPENAI_API_KEY", "OLLAMA_HOST",
        "TELEGRAM_BOT_TOKEN", "BUDGET_LIMIT_DAILY",
      ];
      requiredVars.forEach(v => {
        expect(envExample).toContain(v);
      });
    });

    it("should have comments for each section", () => {
      const sections = ["Database", "Application Ports", "AI Provider", "Local AI", "Telegram", "Budget"];
      sections.forEach(s => {
        expect(envExample.toLowerCase()).toContain(s.toLowerCase());
      });
    });

    it("should not contain actual secrets", () => {
      // Passwords should be placeholder values
      expect(envExample).not.toMatch(/ghp_[A-Za-z0-9]{36}/); // GitHub tokens
      expect(envExample).not.toMatch(/sk-[A-Za-z0-9]{48}/); // OpenAI keys
    });
  });

  describe("Nginx Configuration", () => {
    const nginx = readFile("docker/nginx/nginx.conf");

    it("should exist", () => {
      expect(nginx.length).toBeGreaterThan(0);
    });

    it("should define upstream servers", () => {
      expect(nginx).toContain("upstream router");
      expect(nginx).toContain("upstream grafana");
      expect(nginx).toContain("upstream go_router");
    });

    it("should include security headers", () => {
      expect(nginx).toContain("X-Frame-Options");
      expect(nginx).toContain("X-Content-Type-Options");
      expect(nginx).toContain("X-XSS-Protection");
    });

    it("should configure rate limiting", () => {
      expect(nginx).toContain("limit_req_zone");
      expect(nginx).toContain("limit_req zone");
    });

    it("should support WebSocket", () => {
      expect(nginx).toContain("Upgrade");
      expect(nginx).toContain("Connection");
    });

    it("should support streaming for Go Router", () => {
      expect(nginx).toContain("proxy_buffering off");
      expect(nginx).toContain("chunked_transfer_encoding on");
    });

    it("should have health check endpoint", () => {
      expect(nginx).toContain("location /health");
    });
  });

  describe("MySQL Init Script", () => {
    const initSql = readFile("docker/mysql/init.sql");

    it("should exist", () => {
      expect(initSql.length).toBeGreaterThan(0);
    });

    it("should grant privileges", () => {
      expect(initSql).toContain("GRANT ALL PRIVILEGES");
    });

    it("should set UTF-8 encoding", () => {
      expect(initSql).toContain("utf8mb4");
    });

    it("should create v4.0 tables", () => {
      const tables = [
        "parallel_inference_runs", "self_learning_patterns",
        "self_learning_log", "request_index",
        "knowledge_entries", "rate_limit_rules",
      ];
      tables.forEach(t => {
        expect(initSql).toContain(t);
      });
    });

    it("should use CREATE TABLE IF NOT EXISTS", () => {
      const createCount = (initSql.match(/CREATE TABLE IF NOT EXISTS/g) || []).length;
      expect(createCount).toBeGreaterThanOrEqual(6);
    });

    it("should define indexes for all tables", () => {
      const indexCount = (initSql.match(/INDEX /g) || []).length;
      expect(indexCount).toBeGreaterThanOrEqual(10);
    });

    it("should use InnoDB engine", () => {
      const innodbCount = (initSql.match(/ENGINE=InnoDB/g) || []).length;
      expect(innodbCount).toBeGreaterThanOrEqual(6);
    });
  });

  describe("Prometheus Configuration", () => {
    const prom = readFile("docker/prometheus/prometheus.yml");

    it("should exist", () => {
      expect(prom.length).toBeGreaterThan(0);
    });

    it("should define scrape configs", () => {
      expect(prom).toContain("scrape_configs");
    });

    it("should scrape router metrics", () => {
      expect(prom).toContain("router");
    });
  });

  describe("Install Script", () => {
    const install = readFile("scripts/install.sh");

    it("should exist", () => {
      expect(install.length).toBeGreaterThan(0);
    });

    it("should check for Docker", () => {
      expect(install).toContain("docker");
    });

    it("should support profile selection", () => {
      expect(install).toContain("--profile");
      expect(install).toContain("light");
      expect(install).toContain("balanced");
      expect(install).toContain("full");
    });

    it("should have error handling", () => {
      expect(install).toContain("set -e");
    });

    it("should run health checks", () => {
      expect(install).toContain("health");
    });

    it("should be executable (shebang)", () => {
      expect(install).toMatch(/^#!/);
    });
  });

  describe("Dockerfiles", () => {
    const routerDockerfile = readFile("docker/Dockerfile.router");
    const botDockerfile = readFile("docker/Dockerfile.bot");

    it("should have router Dockerfile", () => {
      expect(routerDockerfile.length).toBeGreaterThan(0);
    });

    it("should have bot Dockerfile", () => {
      expect(botDockerfile.length).toBeGreaterThan(0);
    });

    it("router Dockerfile should be multi-stage", () => {
      const fromCount = (routerDockerfile.match(/^FROM /gm) || []).length;
      expect(fromCount).toBeGreaterThanOrEqual(2);
    });

    it("router Dockerfile should use non-root user", () => {
      expect(routerDockerfile).toContain("USER");
      expect(routerDockerfile).toContain("appuser");
    });

    it("router Dockerfile should use tini", () => {
      expect(routerDockerfile).toContain("tini");
    });

    it("router Dockerfile should expose correct ports", () => {
      expect(routerDockerfile).toContain("EXPOSE 5000 9090");
    });
  });

  describe("File Structure", () => {
    it("should have pnpm workspace config", () => {
      expect(existsSync(resolve(ROOT, "pnpm-workspace.yaml"))).toBe(true);
    });

    it("should have root package.json", () => {
      expect(existsSync(resolve(ROOT, "package.json"))).toBe(true);
    });

    it("should have vitest config", () => {
      expect(existsSync(resolve(ROOT, "vitest.config.ts"))).toBe(true);
    });

    it("should have README", () => {
      expect(existsSync(resolve(ROOT, "README.md"))).toBe(true);
    });

    it("should have docs directory", () => {
      expect(existsSync(resolve(ROOT, "docs"))).toBe(true);
    });

    it("should have all app directories", () => {
      expect(existsSync(resolve(ROOT, "apps/router-ui"))).toBe(true);
      expect(existsSync(resolve(ROOT, "apps/telegram-bot"))).toBe(true);
    });

    it("should have all package directories", () => {
      expect(existsSync(resolve(ROOT, "packages/db-schema"))).toBe(true);
      expect(existsSync(resolve(ROOT, "packages/shared-ui"))).toBe(true);
      expect(existsSync(resolve(ROOT, "packages/core-router"))).toBe(true);
      expect(existsSync(resolve(ROOT, "packages/deployment-kit"))).toBe(true);
    });
  });
});
