# MsgMind 🧠

A Discord bot that listens to messages, classifies them using AI (Groq free tier) with a rule-based fallback, stores them in PostgreSQL, and lets you search and analyze them via slash commands.

## Features

- **Message Classification** — Groq LLaMA 3.1 8B (free) + keyword rule-based fallback
- **Categories**: `bug`, `feature`, `question`, `discussion`, `other`
- **PostgreSQL Storage** — full message metadata + full-text search index
- **Slash Commands**: `/search` and `/stats`

---

## Setup

### 1. Prerequisites

- Node.js 18+
- PostgreSQL database
- [Discord Bot](https://discord.com/developers/applications) with `MESSAGE CONTENT INTENT` enabled
- [Groq API Key](https://console.groq.com) (free, no credit card)

### 2. Clone & Install

```bash
cd msg-mind
npm install
```

### 3. Configure Environment

```bash
cp .env.example .env
# Edit .env with your values
```

| Variable | Description |
|---|---|
| `DISCORD_TOKEN` | Bot token from Discord Developer Portal |
| `DISCORD_CLIENT_ID` | Application ID (under General Information) |
| `DISCORD_GUILD_ID` | Your server/guild ID (for instant command registration) |
| `DATABASE_URL` | PostgreSQL connection string |
| `GROQ_API_KEY` | Free API key from https://console.groq.com |
| `USE_AI_CLASSIFIER` | `true` to use Groq AI, `false` for rules only |

### 4. Create Database

```bash
psql -U youruser -d yourdb -f schema.sql
```

### 5. Register Slash Commands

```bash
npm run deploy-commands
```

### 6. Run the Bot

```bash
# Development (hot reload via ts-node)
npm run dev

# Production
npm run build && npm start
```

---

## Slash Commands

### `/search`
Search stored messages.

| Option | Type | Description |
|---|---|---|
| `category` | string | Filter by: `bug`, `feature`, `question`, `discussion`, `other` |
| `keyword` | string | Filter by text content |

Examples:
```
/search category:bug
/search keyword:payment
/search category:feature keyword:API
```

### `/stats`
Show a visual breakdown of message categories for your server.

---

## Architecture

```
Discord Message
    ↓
messageCreate event
    ↓
classifyMessage service
    ├── Groq AI (llama-3.1-8b-instant) ← primary
    └── Rule-based keywords             ← fallback
    ↓
saveMessage → PostgreSQL
    ↓
/search or /stats → Discord embed
```

---

## Enabling MESSAGE CONTENT INTENT

1. Go to [Discord Developer Portal](https://discord.com/developers/applications)
2. Select your application → **Bot**
3. Enable **Message Content Intent** under Privileged Gateway Intents
4. Save

---

## Discord Bot Permissions

When adding the bot to your server, ensure it has:
- `Read Messages / View Channels`
- `Send Messages`
- `Use Slash Commands`
- `Embed Links`
