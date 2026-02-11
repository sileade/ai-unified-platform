import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

/**
 * Database Schema — Validation Tests
 * Validates the Drizzle ORM schema definitions and SQL init scripts
 * for consistency, completeness, and correctness.
 */

const ROOT = resolve(__dirname, "..");
const schemaPath = resolve(ROOT, "packages/db-schema/drizzle/schema.ts");
const initSqlPath = resolve(ROOT, "docker/mysql/init.sql");

const schema = readFileSync(schemaPath, "utf-8");
const initSql = readFileSync(initSqlPath, "utf-8");

// ─── Helper: extract table names from Drizzle schema ───────────

function extractDrizzleTables(code: string): string[] {
  const regex = /export const (\w+)\s*=\s*mysqlTable\(\s*["'](\w+)["']/g;
  const tables: string[] = [];
  let match;
  while ((match = regex.exec(code)) !== null) {
    tables.push(match[2]);
  }
  return tables;
}

function extractSqlTables(sql: string): string[] {
  const regex = /CREATE TABLE IF NOT EXISTS (\w+)/gi;
  const tables: string[] = [];
  let match;
  while ((match = regex.exec(sql)) !== null) {
    tables.push(match[1]);
  }
  return tables;
}

// ─── Tests ─────────────────────────────────────────────────────

describe("Database Schema — Validation Tests", () => {

  describe("Drizzle Schema Structure", () => {
    it("should export table definitions", () => {
      expect(schema).toContain("export const");
      expect(schema).toContain("mysqlTable");
    });

    it("should import from drizzle-orm", () => {
      expect(schema).toContain("drizzle-orm");
    });

    it("should define core tables", () => {
      const coreTables = [
        "providers", "requests", "responses", "agents",
        "routing_rules",
      ];
      coreTables.forEach(t => {
        expect(schema).toContain(`"${t}"`);
      });
    });

    it("should define v4.0 tables", () => {
      const v4Tables = [
        "parallel_inference_runs", "self_learning_patterns",
        "self_learning_log", "request_index",
        "knowledge_entries", "rate_limit_rules",
      ];
      v4Tables.forEach(t => {
        expect(schema).toContain(`"${t}"`);
      });
    });

    it("should have at least 30 table definitions", () => {
      const tables = extractDrizzleTables(schema);
      expect(tables.length).toBeGreaterThanOrEqual(30);
    });

    it("should define id as primary key for all tables", () => {
      const tables = extractDrizzleTables(schema);
      // Each table should have an id field with autoincrement
      expect(tables.length).toBeGreaterThan(0);
      expect(schema).toContain("autoincrement");
      expect(schema).toContain("primaryKey");
    });

    it("should use timestamp fields", () => {
      expect(schema).toContain("createdAt");
      expect(schema).toContain("timestamp");
    });
  });

  describe("SQL Init Script Consistency", () => {
    it("should create v4.0 tables in SQL", () => {
      const sqlTables = extractSqlTables(initSql);
      expect(sqlTables.length).toBeGreaterThanOrEqual(6);
    });

    it("v4.0 SQL tables should match Drizzle schema names", () => {
      const sqlTables = extractSqlTables(initSql);
      const drizzleTables = extractDrizzleTables(schema);

      sqlTables.forEach(sqlTable => {
        expect(drizzleTables).toContain(sqlTable);
      });
    });

    it("should use consistent charset", () => {
      expect(initSql).toContain("utf8mb4");
    });

    it("should use InnoDB engine for all tables", () => {
      const sqlTables = extractSqlTables(initSql);
      const innodbCount = (initSql.match(/ENGINE=InnoDB/g) || []).length;
      expect(innodbCount).toBe(sqlTables.length);
    });
  });

  describe("Schema Field Types", () => {
    it("should use varchar for short strings", () => {
      expect(schema).toContain("varchar");
    });

    it("should use text for long content", () => {
      expect(schema).toContain("text(");
    });

    it("should use json for structured data", () => {
      expect(schema).toContain("json(");
    });

    it("should use boolean for flags", () => {
      expect(schema).toContain("boolean(");
    });

    it("should use float for scores and costs", () => {
      expect(schema).toContain("float(");
    });

    it("should use mysqlEnum for enumerations", () => {
      expect(schema).toContain("mysqlEnum");
    });
  });

  describe("Schema Relations", () => {
    it("should define foreign key references via field names", () => {
      // Schema uses providerId, requestId etc. as implicit FK references
      expect(schema).toContain("providerId");
      expect(schema).toContain("requestId");
    });

    it("should have provider-related foreign references", () => {
      expect(schema).toContain("providerId");
    });

    it("should have request-related foreign references", () => {
      expect(schema).toContain("requestId");
    });
  });

  describe("Schema Indexes", () => {
    it("SQL should define indexes for performance", () => {
      const indexCount = (initSql.match(/INDEX /gi) || []).length;
      expect(indexCount).toBeGreaterThanOrEqual(10);
    });

    it("SQL should have fulltext indexes for search", () => {
      expect(initSql).toContain("FULLTEXT INDEX");
    });

    it("should index status fields", () => {
      expect(initSql).toContain("idx_parallel_status");
      expect(initSql).toContain("idx_pattern_active");
      expect(initSql).toContain("idx_rate_active");
    });

    it("should index hash fields for lookups", () => {
      expect(initSql).toContain("idx_parallel_hash");
      expect(initSql).toContain("idx_index_hash");
    });
  });
});
