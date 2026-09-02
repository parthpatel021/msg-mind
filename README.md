# msg-tagger

**msg-tagger** is a Discord bot that lets server members attach arbitrary tags to
individual messages in normal text channels — something Discord's API doesn't support natively —
and then search those messages back by tag.

Tags live in msg-tagger's own database and point at messages by ID, so tagging works in any channel
the bot can see, without touching the message itself.

- **Stack:** Node.js 20+, TypeScript (strict), discord.js 14, Prisma 5, PostgreSQL, pino
- **Privileged intents:** none
- **Multi-server:** yes — one process serves every guild, and all data is scoped per guild

---

## Contents

- [Quick start](#quick-start)
- [Inviting the bot](#inviting-the-bot)
- [Commands](#commands)
- [Configuration](#configuration)
- [Forum mirroring](#forum-mirroring)
- [Project layout](#project-layout)
- [Development](#development)

---

## Quick start

```bash
npm install
```

Copy the environment template and fill it in:

```bash
cp .env.example .env
```

Set `DISCORD_TOKEN` and `DISCORD_APPLICATION_ID` (Discord Developer Portal → your application →
**Bot** and **General Information**), plus a PostgreSQL `DATABASE_URL`. Create the schema:

```bash
npx prisma migrate deploy
```

Then run it:

```bash
npm run dev
```

Commands are registered **globally** on every start, so each server the bot joins gets them with
no per-server setup. A global sync can take up to an hour to propagate the first time.

To skip the sync call on a restart where the command tree hasn't changed:

```bash
npm run start:nosync
```

---

## Inviting the bot

Invite URL template — substitute your application's ID for `{APPLICATION_ID}`:

```
https://discord.com/api/oauth2/authorize?client_id={APPLICATION_ID}&permissions=84992&scope=bot%20applications.commands
```

Or have the bot print it for you, filled in from `.env`:

```bash
npm run invite
```

### Required permissions

| Permission           | Bit     | Value | Why it's needed                            |
| -------------------- | ------- | ----- | ------------------------------------------ |
| View Channels        | 1 << 10 | 1024  | See the channels whose messages get tagged |
| Send Messages        | 1 << 11 | 2048  | Post replies and follow-ups                |
| Embed Links          | 1 << 14 | 16384 | Render `/find` and `/tags` result embeds   |
| Read Message History | 1 << 16 | 65536 | Resolve jump links and older messages      |

**Permissions integer: `84992`**

Both scopes are required: `bot` and `applications.commands`. The `applications.commands` scope is
what makes slash commands and the right-click **Apps** menu appear — a bot invited without it will
join the server and do nothing.

### With forum mirroring enabled

Mirroring needs two extra permissions **in the forum channel**:

| Permission               | Bit     | Value        |
| ------------------------ | ------- | ------------ |
| Create Public Threads    | 1 << 35 | 34359738368  |
| Send Messages in Threads | 1 << 38 | 274877906944 |

**Permissions integer with mirroring: `309237730304`**

---

## Commands

### Message context menus

Right-click (or long-press) a message → **Apps**:

| Command       | What it does                                                    |
| ------------- | --------------------------------------------------------------- |
| `Tag message` | Opens a modal for a comma-separated tag list and saves the tags  |
| `View tags`   | Shows the tags currently on that message and who added each      |

Neither needs the MESSAGE_CONTENT intent: for a context-menu interaction Discord includes the
target message in the interaction's resolved data, so the bot can read its text regardless.

> Discord allows a maximum of **5 message-type context-menu commands per application**.
> msg-tagger uses 2 of them.

### Slash commands

| Command                                          | What it does                                                                    |
| ------------------------------------------------ | ------------------------------------------------------------------------------- |
| `/find tag:<name> [author:] [channel:] [limit:]` | Matching messages, newest first, with excerpts and jump links                   |
| `/tags [search:<text>]`                          | Tags in the server with usage counts, most-used first; `search` filters the list |

Notes:

- The `tag` option is **autocompleted** from tags already used in that server (Discord caps
  autocomplete at 25 suggestions).
- `/tags search:` filters the listing to tags whose name *contains* what you typed — `bug` matches
  both `bug` and `bug-report`, and `review` matches `needs-review`. It's autocompleted too, so it
  doubles as a type-ahead search box. The filter is normalised the same way tag names are, so
  `Bug Report`, `bug_report` and `bug-report` all find the same thing.
- `/find` results are paginated with **Prev/Next** buttons. The buttons only respond to the person
  who ran the command, and the result set expires after 3 minutes.
- Every reply is **ephemeral** — only the person who ran the command sees it.
- Tags are **add-only**: there is no command to remove a tag from a message, rename a tag or delete
  one. Corrections have to be made in the database directly (`npm run studio` opens Prisma Studio).

### Tag names

Tag names are lowercased and slugified: `"  Bug Report! "` becomes `bug-report`, and underscores
and spaces become dashes. Names are capped at 32 characters and must contain at least one letter,
number or dash — an input of only emoji or punctuation is rejected. Tags are unique per server, so
two servers can each have their own `bug` tag.

---

## Configuration

All deployment configuration comes from the environment (or a `.env` file). Nothing is hardcoded.

| Variable                   | Required | Purpose                                             |
| -------------------------- | -------- | --------------------------------------------------- |
| `DISCORD_TOKEN`            | yes      | Bot token                                           |
| `DISCORD_APPLICATION_ID`   | yes      | Application ID; invite URL and command registration |
| `DATABASE_URL`             | yes      | PostgreSQL connection string                        |

`DATABASE_URL` accepts a bare `postgres://` scheme, and strips a `+asyncpg` suffix left over from
the Python version, so an existing URL usually works unchanged.

Search page sizes, the per-message tag cap and logging (INFO, console format) are fixed constants
in [`src/config.ts`](src/config.ts) rather than environment variables — change them there if you
need to.

### CLI flags

```bash
node dist/index.js                # run the bot, syncing commands globally (the default)
node dist/index.js --no-sync      # run without touching the command tree
node dist/index.js --sync-only    # sync commands globally and exit
node dist/index.js --invite-url   # print the invite URL and exit
node dist/index.js --help
```

---

## Forum mirroring

Mirroring is configured **per guild**, by setting `mirror_forum_id` on that guild's
`guild_settings` row to a forum channel's ID. There is no environment variable and no global
default — a channel ID is never hardcoded.

When set, tagging a message also opens a post in that forum containing a jump link back to the
original, carrying **native Discord forum tags** matched by name against the forum's
`availableTags`.

Two API rules shape the behaviour:

- A forum post accepts **at most 5 applied tags** — extras are dropped.
- Bots cannot create forum tags on the fly; a tag must already exist in the forum's settings. If
  none of the message's tags match any of the forum's tags, mirroring is **skipped silently**.

Create the tags you care about in the forum channel's settings first, spelled the same as your
msg-tagger tags.

There is no slash command for this yet — set the column with `npm run studio`, or call
`upsertGuildSettings(guildId, { mirrorForumId })` from the service layer.

---

## Project layout

```
prisma/
  schema.prisma      # data model + migrations
src/
  config.ts          # env vars and fixed constants
  logger.ts          # pino
  db.ts              # Prisma client singleton
  bot.ts             # client, handler registry, interaction routing, command sync
  index.ts           # CLI entrypoint, graceful shutdown
  sessions.ts        # TTL store backing modals and pagination
  handlers/
    tagging.ts       # context menus + modal
    search.ts        # /find, /tags, autocomplete, pagination, orphaning
    mirror.ts        # forum mirroring
  services/
    tagService.ts    # all DB logic — handlers contain no queries
  ui/
    embeds.ts        # embed builders, defensive against Discord's limits
```

Business logic lives in `services/`; handlers are thin adapters that translate between discord.js
objects and plain values. Every service function takes plain values and returns plain data — no
discord.js objects, no network calls.

### Data model

| Table            | Contents                                                                                                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `guild_settings` | `guild_id` (PK), `mirror_forum_id`, `tag_permission_mode`, `tag_role_id`                                                                                                   |
| `tag`            | `id`, `guild_id`, `name` (lowercased/slugified), `color`, `created_by`, `created_at` — unique on `(guild_id, name)`                                                        |
| `message_tag`    | link row with `channel_id`, `message_id`, `message_author_id`, `tagged_by`, `tagged_at`, `excerpt` (≤200 chars), `jump_url`, `orphaned` — unique on `(tag_id, message_id)` |

`message_tag` carries an index on `(guild_id, tag_id, tagged_at DESC)` — the exact shape of the
`/find` query.

**Snowflakes are stored as `VARCHAR(20)`, not `BIGINT`.** A Discord ID exceeds
`Number.MAX_SAFE_INTEGER`, so a numeric column would risk silently corrupting IDs in JavaScript.

**Deleted messages.** When a tagged message is deleted, the `messageDelete` event marks its rows
`orphaned` and search filters them out. Handling it on the event, rather than discovering a 404
mid-render, is why `/find` never has to recover from a deleted message while building an embed:
search reads stored excerpts and jump links and makes no API calls at all. The rows are kept
rather than deleted so counts stay auditable.

---

## Development

```bash
npm run lint            # tsc --noEmit, strict
npm run build           # prisma generate + tsc
npm run migrate:dev     # create + apply a migration after editing schema.prisma
npm run studio          # browse the database
make help               # list every Make target
```

TypeScript runs with `strict`, `noUncheckedIndexedAccess` and `noImplicitOverride`.
