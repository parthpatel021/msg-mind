-- MsgMind Database Schema
-- Run this against your PostgreSQL database before starting the bot

CREATE TABLE IF NOT EXISTS messages (
  id               SERIAL PRIMARY KEY,
  discord_message_id VARCHAR(20) UNIQUE NOT NULL,
  content          TEXT NOT NULL,
  author_id        VARCHAR(20) NOT NULL,
  author_username  VARCHAR(100) NOT NULL,
  channel_id       VARCHAR(20) NOT NULL,
  guild_id         VARCHAR(20) NOT NULL,
  category         VARCHAR(50) NOT NULL DEFAULT 'other',
  tags             TEXT[] NOT NULL DEFAULT '{}',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_messages_category ON messages(category);
CREATE INDEX IF NOT EXISTS idx_messages_created_at ON messages(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_author_id ON messages(author_id);
CREATE INDEX IF NOT EXISTS idx_messages_guild_id ON messages(guild_id);

-- Full-text search index for content
CREATE INDEX IF NOT EXISTS idx_messages_content_fts
  ON messages USING gin(to_tsvector('english', content));

-- Dynamic Categories
CREATE TABLE IF NOT EXISTS categories (
  id          SERIAL PRIMARY KEY,
  name        VARCHAR(50) UNIQUE NOT NULL,
  description TEXT,
  keywords    TEXT[] NOT NULL DEFAULT '{}',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed initial categories if table is empty
INSERT INTO categories (name, description, keywords)
SELECT 'bug', 'error reports, crashes, things not working, exception traces', ARRAY['error', 'issue', 'fail', 'crash', 'broken', 'bug', 'exception', 'not working', 'problem', 'fix']
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'bug');

INSERT INTO categories (name, description, keywords)
SELECT 'feature', 'feature requests, ideas for new functionality, enhancement proposals', ARRAY['add', 'implement', 'support', 'request', 'enhance', 'new', 'feature', 'build', 'extend', 'integrate']
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'feature');

INSERT INTO categories (name, description, keywords)
SELECT 'question', 'questions asking how, why, what, requests for help or explanation', ARRAY['why', 'how', 'what', 'when', 'where', 'help', 'explain', 'anyone know', 'can someone', '?']
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'question');

INSERT INTO categories (name, description, keywords)
SELECT 'discussion', 'opinions, debates, proposals to discuss, general conversation', ARRAY['think', 'discuss', 'opinion', 'thoughts', 'idea', 'suggestion', 'proposal', 'consider', 'debate']
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'discussion');

INSERT INTO categories (name, description, keywords)
SELECT 'other', 'anything that does not fit or generic chat', ARRAY[]::TEXT[]
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'other');
