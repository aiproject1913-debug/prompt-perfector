-- ============================================================
-- DB_updated.sql
-- Run this in MySQL to create all tables needed for the
-- converted PromptForge project (replaces Supabase schema).
-- Usage: paste into MySQL Workbench or run:
--   mysql -u root -p < DB_updated.sql
-- ============================================================

CREATE DATABASE IF NOT EXISTS summary;
USE summary;

-- ── USERS (replaces Supabase auth.users) ─────────────────────
CREATE TABLE IF NOT EXISTS users (
    id           VARCHAR(36)  PRIMARY KEY,
    email        VARCHAR(100) NOT NULL UNIQUE,
    password_hash VARCHAR(64) NOT NULL,
    created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ── SESSIONS (replaces Supabase JWT tokens) ──────────────────
CREATE TABLE IF NOT EXISTS sessions (
    token      VARCHAR(36)  PRIMARY KEY,
    user_id    VARCHAR(36)  NOT NULL,
    expires_at DATETIME     NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- ── PROFILES (replaces Supabase public.profiles) ─────────────
CREATE TABLE IF NOT EXISTS profiles (
    user_id      VARCHAR(36)  PRIMARY KEY,
    display_name VARCHAR(100),
    avatar_url   TEXT,
    updated_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- ── PROMPT HISTORY (replaces Supabase public.prompt_history) ─
CREATE TABLE IF NOT EXISTS prompt_history (
    id             VARCHAR(36) PRIMARY KEY,
    user_id        VARCHAR(36) NOT NULL,
    original_query TEXT        NOT NULL,
    selected_prompt TEXT       NOT NULL,
    ai_response    LONGTEXT,
    created_at     DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- ── COLLECTIONS (replaces Supabase public.prompt_collections) ─
CREATE TABLE IF NOT EXISTS prompt_collections (
    id          VARCHAR(36)  PRIMARY KEY,
    user_id     VARCHAR(36)  NOT NULL,
    name        VARCHAR(200) NOT NULL,
    description TEXT,
    created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- ── COLLECTION PROMPTS (replaces Supabase public.collection_prompts) ─
CREATE TABLE IF NOT EXISTS collection_prompts (
    id            VARCHAR(36) PRIMARY KEY,
    collection_id VARCHAR(36) NOT NULL,
    prompt_text   TEXT        NOT NULL,
    label         VARCHAR(100),
    created_at    DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (collection_id) REFERENCES prompt_collections(id) ON DELETE CASCADE
);

-- ── LEGACY signup table (keep if original project uses it) ───
CREATE TABLE IF NOT EXISTS signup (
    username   VARCHAR(50),
    password   VARCHAR(50),
    contact_no VARCHAR(12),
    email_id   VARCHAR(50),
    address    VARCHAR(50)
);
