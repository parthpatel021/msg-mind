/**
 * All database logic for msg-tagger.
 *
 * Every function here takes plain values - no discord.js objects, no network
 * calls - and returns plain data, so handlers stay thin and nothing leaks a
 * live Prisma model into the UI layer.
 */
import { Prisma } from "@prisma/client";

import { prisma } from "../db.js";

// --- Limits ----------------------------------------------------------------

/** Discord caps autocomplete responses at 25 choices. */
export const AUTOCOMPLETE_LIMIT = 25;
/** Modal text inputs allow up to 4000 chars; the tag field is capped far lower. */
export const TAG_INPUT_MAX_LEN = 200;
/** Discord allows at most 5 applied tags on a forum post. */
export const MAX_FORUM_APPLIED_TAGS = 5;
/** Excerpts are stored at this length; the column matches. */
export const EXCERPT_MAX_LEN = 200;
/** Tag names are capped to keep them readable in embeds and autocomplete. */
export const TAG_NAME_MAX_LEN = 32;

/** Postgres unique-constraint violation. */
const UNIQUE_VIOLATION = "P2002";

const SLUG_STRIP_RE = /[^a-z0-9-]+/g;
const SLUG_COLLAPSE_RE = /-{2,}/g;

// --- Types -----------------------------------------------------------------

export type TagPermissionMode = "everyone" | "manage_messages" | "role";

export interface GuildSettingsView {
	guildId: string;
	mirrorForumId: string | null;
	tagPermissionMode: TagPermissionMode;
	tagRoleId: string | null;
}

export interface TagUsage {
	tagId: number;
	name: string;
	count: number;
}

/** One tag currently attached to a message, with its attribution. */
export interface MessageTagEntry {
	tagId: number;
	tagName: string;
	taggedBy: string;
	taggedAt: Date;
}

export interface TaggedMessage {
	id: number;
	tagId: number;
	tagName: string;
	guildId: string;
	channelId: string;
	messageId: string;
	messageAuthorId: string;
	taggedBy: string;
	taggedAt: Date;
	excerpt: string;
	jumpUrl: string;
	orphaned: boolean;
}

export interface SearchPage {
	items: TaggedMessage[];
	total: number;
	offset: number;
	limit: number;
	hasNext: boolean;
	hasPrev: boolean;
}

/** Outcome of attaching a batch of tags to one message. */
export interface ApplyResult {
	added: string[];
	duplicates: string[];
	invalid: string[];
}

export class InvalidTagNameError extends Error {
	constructor(public readonly raw: string) {
		super(`"${raw}" is not a usable tag name - use letters, numbers or dashes.`);
		this.name = "InvalidTagNameError";
	}
}

// --- Pure helpers (no DB) --------------------------------------------------

/**
 * Lowercase and slugify a tag name.
 *
 * `"  Bug Report! "` becomes `"bug-report"`. Returns `""` when nothing usable
 * is left, which callers treat as invalid input.
 */
export function normalizeTagName(raw: string): string {
	let name = raw.trim().toLowerCase().replaceAll("_", "-").replaceAll(" ", "-");
	name = name.replace(SLUG_STRIP_RE, "");
	name = name.replace(SLUG_COLLAPSE_RE, "-").replace(/^-+|-+$/g, "");
	return name.slice(0, TAG_NAME_MAX_LEN).replace(/^-+|-+$/g, "");
}

/**
 * Normalise a partial tag name typed into a search box.
 *
 * Looser than `normalizeTagName`: it keeps a trailing dash so `"needs-"` still
 * matches, and never returns anything that could act as a `LIKE` wildcard -
 * `%` and `_` do not survive the character filter.
 */
export function searchFragment(current: string): string {
	const fragment = current.trim().toLowerCase().replaceAll("_", "-").replaceAll(" ", "-");
	return fragment.replace(SLUG_STRIP_RE, "").slice(0, TAG_NAME_MAX_LEN);
}

/**
 * Split a comma-separated tag field into valid and invalid names.
 *
 * Order is preserved and duplicates are collapsed, so `"bug, Bug ,bug"` yields
 * a single `bug`.
 */
export function parseTagInput(raw: string, maxTags = 25): { valid: string[]; invalid: string[] } {
	const valid: string[] = [];
	const invalid: string[] = [];
	const seen = new Set<string>();

	for (const chunk of raw.slice(0, TAG_INPUT_MAX_LEN).split(",")) {
		const candidate = chunk.trim();
		if (candidate === "") continue;

		const name = normalizeTagName(candidate);
		if (name === "") {
			invalid.push(candidate);
			continue;
		}
		if (seen.has(name)) continue;

		seen.add(name);
		valid.push(name);
		if (valid.length >= maxTags) break;
	}

	return { valid, invalid };
}

/** Collapse a message body into a short, single-line excerpt. */
export function makeExcerpt(content: string, attachmentCount = 0, limit = EXCERPT_MAX_LEN): string {
	let text = content.split(/\s+/).filter(Boolean).join(" ");
	if (text === "" && attachmentCount > 0) {
		text = `[${attachmentCount} attachment${attachmentCount === 1 ? "" : "s"}]`;
	}
	if (text === "") text = "[no text content]";
	if (text.length > limit) text = `${text.slice(0, limit - 1).trimEnd()}…`;
	return text;
}

export function buildJumpUrl(guildId: string, channelId: string, messageId: string): string {
	return `https://discord.com/channels/${guildId}/${channelId}/${messageId}`;
}

/**
 * Evaluate a guild's tag-permission mode against one member.
 *
 * Manage Messages is always sufficient - a moderator is never locked out of
 * their own server by a misconfigured role gate.
 */
export function userCanTag(
	settings: GuildSettingsView,
	options: { hasManageMessages: boolean; memberRoleIds?: Iterable<string> },
): boolean {
	if (options.hasManageMessages) return true;

	switch (settings.tagPermissionMode) {
		case "everyone":
			return true;
		case "manage_messages":
			return false;
		case "role": {
			if (settings.tagRoleId === null) return false;
			const roles = new Set(options.memberRoleIds ?? []);
			return roles.has(settings.tagRoleId);
		}
		default:
			return false;
	}
}

// --- Guild settings --------------------------------------------------------

const DEFAULT_SETTINGS = (guildId: string): GuildSettingsView => ({
	guildId,
	mirrorForumId: null,
	tagPermissionMode: "everyone",
	tagRoleId: null,
});

/** Stored settings, or defaults for a guild that has none yet. */
export async function getGuildSettings(guildId: string): Promise<GuildSettingsView> {
	const row = await prisma.guildSettings.findUnique({ where: { guildId } });
	if (row === null) return DEFAULT_SETTINGS(guildId);

	return {
		guildId: row.guildId,
		mirrorForumId: row.mirrorForumId,
		tagPermissionMode: row.tagPermissionMode as TagPermissionMode,
		tagRoleId: row.tagRoleId,
	};
}

/** Create or update a guild's settings. Omitted fields are left unchanged. */
export async function upsertGuildSettings(
	guildId: string,
	changes: {
		mirrorForumId?: string | null;
		tagPermissionMode?: TagPermissionMode;
		tagRoleId?: string | null;
	},
): Promise<GuildSettingsView> {
	const row = await prisma.guildSettings.upsert({
		where: { guildId },
		create: { guildId, ...changes },
		update: changes,
	});

	return {
		guildId: row.guildId,
		mirrorForumId: row.mirrorForumId,
		tagPermissionMode: row.tagPermissionMode as TagPermissionMode,
		tagRoleId: row.tagRoleId,
	};
}

// --- Tags ------------------------------------------------------------------

export async function findTag(guildId: string, name: string) {
	const normalized = normalizeTagName(name);
	if (normalized === "") return null;
	return prisma.tag.findUnique({ where: { guildId_name: { guildId, name: normalized } } });
}

/**
 * Fetch a tag by name, creating it if absent.
 *
 * Two people tagging the same message at once would otherwise race on the
 * (guildId, name) unique constraint, so a constraint violation falls back to a
 * re-select rather than surfacing as an error.
 */
export async function getOrCreateTag(guildId: string, name: string, createdBy: string) {
	const normalized = normalizeTagName(name);
	if (normalized === "") throw new InvalidTagNameError(name);

	const existing = await findTag(guildId, normalized);
	if (existing !== null) return existing;

	try {
		return await prisma.tag.create({ data: { guildId, name: normalized, createdBy } });
	} catch (error) {
		if (
			error instanceof Prisma.PrismaClientKnownRequestError &&
			error.code === UNIQUE_VIOLATION
		) {
			const raced = await findTag(guildId, normalized);
			if (raced !== null) return raced;
		}
		throw error;
	}
}

/**
 * All tags in a guild with usage counts, most-used first.
 *
 * `search` narrows the list to tags whose name contains that fragment.
 * Orphaned links are excluded from the counts but the tag itself still shows,
 * so a tag whose messages were all deleted appears with a count of 0.
 */
export async function listTags(
	guildId: string,
	options: { search?: string | null; limit?: number } = {},
): Promise<TagUsage[]> {
	const fragment = options.search ? searchFragment(options.search) : "";

	const tags = await prisma.tag.findMany({
		where: {
			guildId,
			...(fragment === "" ? {} : { name: { contains: fragment } }),
		},
		select: {
			id: true,
			name: true,
			_count: { select: { messageTags: { where: { orphaned: false } } } },
		},
	});

	const usages = tags.map(tag => ({
		tagId: tag.id,
		name: tag.name,
		count: tag._count.messageTags,
	}));

	usages.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
	return options.limit === undefined ? usages : usages.slice(0, options.limit);
}

/**
 * Tag names for an autocomplete response, capped at Discord's 25 choices.
 *
 * Matching is a substring match on the normalised fragment; ordering is by
 * usage so the tags people actually use surface first.
 */
export async function autocompleteTags(
	guildId: string,
	current: string,
	limit = AUTOCOMPLETE_LIMIT,
): Promise<string[]> {
	const usages = await listTags(guildId, {
		search: current,
		limit: Math.min(limit, AUTOCOMPLETE_LIMIT),
	});
	return usages.map(usage => usage.name);
}

// --- Message <-> tag links -------------------------------------------------

/**
 * Attach one or more tags to a message.
 *
 * Re-tagging with a name the message already carries is a no-op reported back
 * as a duplicate, not an error.
 */
export async function addTagsToMessage(input: {
	guildId: string;
	channelId: string;
	messageId: string;
	messageAuthorId: string;
	taggedBy: string;
	tagNames: string[];
	excerpt: string;
	jumpUrl?: string;
	maxTags?: number;
}): Promise<ApplyResult> {
	const added: string[] = [];
	const duplicates: string[] = [];
	const invalid: string[] = [];

	const maxTags = input.maxTags ?? 25;
	const jumpUrl = input.jumpUrl ?? buildJumpUrl(input.guildId, input.channelId, input.messageId);
	const excerpt = input.excerpt.slice(0, EXCERPT_MAX_LEN);

	for (const rawName of input.tagNames.slice(0, maxTags)) {
		const name = normalizeTagName(rawName);
		if (name === "") {
			invalid.push(rawName);
			continue;
		}

		const tag = await getOrCreateTag(input.guildId, name, input.taggedBy);

		try {
			await prisma.messageTag.create({
				data: {
					tagId: tag.id,
					guildId: input.guildId,
					channelId: input.channelId,
					messageId: input.messageId,
					messageAuthorId: input.messageAuthorId,
					taggedBy: input.taggedBy,
					excerpt,
					jumpUrl,
				},
			});
			added.push(name);
		} catch (error) {
			if (
				error instanceof Prisma.PrismaClientKnownRequestError &&
				error.code === UNIQUE_VIOLATION
			) {
				duplicates.push(name);
				continue;
			}
			throw error;
		}
	}

	return { added, duplicates, invalid };
}

/** Tags currently on a message, oldest first, with who added each. */
export async function getMessageTags(
	guildId: string,
	messageId: string,
): Promise<MessageTagEntry[]> {
	const rows = await prisma.messageTag.findMany({
		where: { guildId, messageId },
		orderBy: [{ taggedAt: "asc" }, { id: "asc" }],
		include: { tag: { select: { id: true, name: true } } },
	});

	return rows.map(row => ({
		tagId: row.tag.id,
		tagName: row.tag.name,
		taggedBy: row.taggedBy,
		taggedAt: row.taggedAt,
	}));
}

/**
 * Newest-first page of messages carrying `tagName`.
 *
 * An unknown tag returns an empty page rather than throwing - search is a
 * read-only query and a typo should not look like an error.
 */
export async function searchMessages(input: {
	guildId: string;
	tagName: string;
	authorId?: string | null;
	channelId?: string | null;
	limit?: number;
	offset?: number;
	includeOrphaned?: boolean;
}): Promise<SearchPage> {
	const normalized = normalizeTagName(input.tagName);
	const limit = Math.max(1, input.limit ?? 25);
	const offset = Math.max(0, input.offset ?? 0);

	if (normalized === "") {
		return { items: [], total: 0, offset, limit, hasNext: false, hasPrev: offset > 0 };
	}

	const where: Prisma.MessageTagWhereInput = {
		guildId: input.guildId,
		tag: { name: normalized },
		...(input.authorId ? { messageAuthorId: input.authorId } : {}),
		...(input.channelId ? { channelId: input.channelId } : {}),
		...(input.includeOrphaned === true ? {} : { orphaned: false }),
	};

	const [total, rows] = await Promise.all([
		prisma.messageTag.count({ where }),
		prisma.messageTag.findMany({
			where,
			orderBy: [{ taggedAt: "desc" }, { id: "desc" }],
			take: limit,
			skip: offset,
			include: { tag: { select: { name: true } } },
		}),
	]);

	const items: TaggedMessage[] = rows.map(row => ({
		id: row.id,
		tagId: row.tagId,
		tagName: row.tag.name,
		guildId: row.guildId,
		channelId: row.channelId,
		messageId: row.messageId,
		messageAuthorId: row.messageAuthorId,
		taggedBy: row.taggedBy,
		taggedAt: row.taggedAt,
		excerpt: row.excerpt,
		jumpUrl: row.jumpUrl,
		orphaned: row.orphaned,
	}));

	return {
		items,
		total,
		offset,
		limit,
		hasNext: offset + items.length < total,
		hasPrev: offset > 0,
	};
}

/**
 * Flag every link to a message whose source has been deleted.
 *
 * Search filters these out instead of rendering a jump link that 404s.
 */
export async function markMessageOrphaned(
	guildId: string,
	messageIds: string | string[],
	orphaned = true,
): Promise<number> {
	const ids = Array.isArray(messageIds) ? messageIds : [messageIds];
	if (ids.length === 0) return 0;

	const result = await prisma.messageTag.updateMany({
		where: { guildId, messageId: { in: ids }, orphaned: !orphaned },
		data: { orphaned },
	});
	return result.count;
}
