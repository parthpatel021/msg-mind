/**
 * Configuration.
 *
 * Deployment-specific values come from the environment; product decisions are
 * fixed constants below. No token, guild ID or channel ID is ever hardcoded.
 */
import "dotenv/config";

/** Default number of results on a `/find` page. */
export const DEFAULT_SEARCH_LIMIT = 25;
/** Hard ceiling on page size (an embed holds 25 fields, so that caps it lower). */
export const MAX_SEARCH_LIMIT = 100;
/** Most tags a single modal submission may apply to one message. */
export const MAX_TAGS_PER_MESSAGE = 25;

/** Logging level and format. */
export const LOG_LEVEL = "info";
export const LOG_JSON = false;

/**
 * Permissions the bot itself needs:
 * View Channels (1<<10) + Send Messages (1<<11) + Embed Links (1<<14)
 * + Read Message History (1<<16).
 */
export const BASE_PERMISSIONS = 84992n;
/** The above plus Create Public Threads (1<<35) and Send Messages in Threads (1<<38). */
export const MIRROR_PERMISSIONS = 309237730304n;

/** How long a `/find` paginator stays usable, and how long a pending modal is remembered. */
export const PAGINATOR_TTL_MS = 180_000;
export const MODAL_TTL_MS = 900_000;

/** A missing or malformed setting. Reported as a one-line message, not a stack. */
export class ConfigError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "ConfigError";
	}
}

function optionalId(raw: string | undefined): string | null {
	const value = (raw ?? "").trim();
	return value === "" ? null : value;
}

/**
 * Normalise a Postgres URL.
 *
 * Platform-provided URLs often use the `postgres://` scheme, and a `.env` left
 * over from the Python version may carry a `+asyncpg` driver suffix; Prisma
 * wants neither.
 */
function normaliseDatabaseUrl(raw: string | undefined): string {
	let url = (raw ?? "").trim().replace("+asyncpg", "").replace("+psycopg2", "");
	if (url.startsWith("postgres://")) {
		url = `postgresql://${url.slice("postgres://".length)}`;
	}
	return url;
}

export interface Settings {
	readonly discordToken: string;
	/** Application ID - used to build the invite URL and to register commands. */
	readonly applicationId: string | null;
	readonly databaseUrl: string;
}

export const settings: Settings = {
	discordToken: (process.env.DISCORD_TOKEN ?? "").trim(),
	applicationId: optionalId(process.env.DISCORD_APPLICATION_ID),
	databaseUrl: normaliseDatabaseUrl(process.env.DATABASE_URL),
};

// Prisma reads DATABASE_URL from the environment itself, so hand the
// normalised value back before any client is constructed.
if (settings.databaseUrl !== "") {
	process.env.DATABASE_URL = settings.databaseUrl;
}

export function requireToken(): string {
	if (settings.discordToken === "") {
		throw new ConfigError(
			"DISCORD_TOKEN is not set. Copy .env.example to .env and fill it in.",
		);
	}
	return settings.discordToken;
}

export function requireApplicationId(): string {
	if (settings.applicationId === null) {
		throw new ConfigError(
			"DISCORD_APPLICATION_ID is not set. Copy .env.example to .env and fill it in.",
		);
	}
	return settings.applicationId;
}

export function requireDatabaseUrl(): string {
	if (settings.databaseUrl === "") {
		throw new ConfigError(
			"DATABASE_URL is not set. msg-tagger needs a PostgreSQL connection string, e.g. " +
				"postgresql://msgtagger:msgtagger@localhost:5432/msgtagger",
		);
	}
	return settings.databaseUrl;
}

export function buildInviteUrl(applicationId: string, permissions = BASE_PERMISSIONS): string {
	return (
		`https://discord.com/api/oauth2/authorize?client_id=${applicationId}` +
		`&permissions=${permissions}&scope=bot%20applications.commands`
	);
}
