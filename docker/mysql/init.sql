-- AI Unified Platform — Database Initialization
-- This script runs on first container start.

-- Grant permissions
GRANT ALL PRIVILEGES ON ai_platform.* TO 'ai_platform'@'%';
FLUSH PRIVILEGES;

-- Set character encoding
ALTER DATABASE ai_platform CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ═══════════════════════════════════════════════════════════════════════
-- v4.0: Parallel Inference, Self-Learning, Request Index, Knowledge Base
-- ═══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS parallel_inference_runs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  requestHash VARCHAR(64) NOT NULL,
  prompt TEXT NOT NULL,
  systemPrompt TEXT,
  strategy ENUM('best_quality','fastest','consensus','cost_optimal','custom') NOT NULL DEFAULT 'best_quality',
  providerIds JSON NOT NULL,
  results JSON,
  winnerId INT,
  winnerContent TEXT,
  consensusScore FLOAT,
  totalLatencyMs INT,
  totalCost FLOAT,
  status ENUM('pending','running','completed','failed') NOT NULL DEFAULT 'pending',
  metadata JSON,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_parallel_status (status),
  INDEX idx_parallel_hash (requestHash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS self_learning_patterns (
  id INT AUTO_INCREMENT PRIMARY KEY,
  patternType ENUM('model_preference','cost_optimization','quality_trend','latency_pattern','error_pattern','prompt_category','time_pattern') NOT NULL,
  category VARCHAR(128),
  providerId INT,
  confidence FLOAT NOT NULL DEFAULT 0,
  sampleSize INT NOT NULL DEFAULT 0,
  patternData JSON NOT NULL,
  recommendation TEXT,
  appliedCount INT NOT NULL DEFAULT 0,
  successRate FLOAT NOT NULL DEFAULT 0,
  isActive BOOLEAN NOT NULL DEFAULT TRUE,
  lastUpdated TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_pattern_type (patternType),
  INDEX idx_pattern_category (category),
  INDEX idx_pattern_active (isActive)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS self_learning_log (
  id INT AUTO_INCREMENT PRIMARY KEY,
  patternId INT,
  action ENUM('pattern_created','pattern_updated','routing_adjusted','model_promoted','model_demoted','cache_hit','feedback_applied') NOT NULL,
  details JSON,
  impact JSON,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_learning_log_pattern (patternId),
  INDEX idx_learning_log_action (action)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS request_index (
  id INT AUTO_INCREMENT PRIMARY KEY,
  requestId INT,
  promptHash VARCHAR(64) NOT NULL,
  promptPreview VARCHAR(512) NOT NULL,
  promptLength INT NOT NULL,
  category VARCHAR(128),
  subcategory VARCHAR(128),
  language VARCHAR(16),
  sentiment ENUM('positive','negative','neutral','mixed'),
  complexity ENUM('simple','moderate','complex','expert'),
  keywords JSON,
  entities JSON,
  providerId INT,
  responseQuality FLOAT,
  responseLatencyMs INT,
  responseCost FLOAT,
  cachedResponseId INT,
  searchVector TEXT,
  accessCount INT NOT NULL DEFAULT 1,
  lastAccessedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_index_hash (promptHash),
  INDEX idx_index_category (category),
  INDEX idx_index_language (language),
  FULLTEXT INDEX idx_index_search (promptPreview)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS knowledge_entries (
  id INT AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(256) NOT NULL,
  content TEXT NOT NULL,
  source ENUM('auto_generated','manual','from_requests','imported') NOT NULL DEFAULT 'auto_generated',
  sourceRequestIds JSON,
  category VARCHAR(128),
  tags JSON,
  quality FLOAT NOT NULL DEFAULT 0,
  usageCount INT NOT NULL DEFAULT 0,
  isVerified BOOLEAN NOT NULL DEFAULT FALSE,
  searchVector TEXT,
  metadata JSON,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_knowledge_category (category),
  INDEX idx_knowledge_verified (isVerified),
  FULLTEXT INDEX idx_knowledge_search (title, content)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS rate_limit_rules (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(128) NOT NULL,
  scope ENUM('global','per_user','per_tenant','per_provider','per_endpoint') NOT NULL DEFAULT 'global',
  scopeId VARCHAR(128),
  maxRequests INT NOT NULL,
  windowSeconds INT NOT NULL,
  burstLimit INT,
  throttleStrategy ENUM('reject','queue','degrade') NOT NULL DEFAULT 'reject',
  isActive BOOLEAN NOT NULL DEFAULT TRUE,
  currentCount INT NOT NULL DEFAULT 0,
  windowStart TIMESTAMP,
  metadata JSON,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_rate_scope (scope),
  INDEX idx_rate_active (isActive)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
