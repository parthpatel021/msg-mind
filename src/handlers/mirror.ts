/**
 * Forum mirroring (off unless a guild sets `mirrorForumId`).
 *
 * When enabled, tagging a message also opens a post in a forum channel carrying
 * the *native* Discord forum tags whose names match, plus a jump link home.
 *
 * Two hard rules from the API: a forum post accepts at most 5 applied tags, and
 * a tag must already exist in the forum's `availableTags` - bots cannot invent
 * them on the fly. Anything that does not match is skipped silently.
 */
import {
	ChannelType,
	DiscordAPIError,
	type Client,
	type ForumChannel,
	type GuildForumTag,
} from "discord.js";

import { child } from "../logger.js";
import {
	MAX_FORUM_APPLIED_TAGS,
	getGuildSettings,
	makeExcerpt,
	normalizeTagName,
} from "../services/tagService.js";
import type { Handler } from "./types.js";

const log = child("mirror");

/** Discord caps thread names at 100 characters. */
export const MAX_THREAD_NAME = 100;

/**
 * Match wanted tag names against a forum's tags, case-insensitively.
 * Returns at most `MAX_FORUM_APPLIED_TAGS` ids; unmatched names are dropped.
 */
export function matchForumTags(available: GuildForumTag[], wanted: string[]): string[] {
	const byName = new Map(available.map(tag => [tag.name.trim().toLowerCase(), tag]));
	const matched: string[] = [];
	const seen = new Set<string>();

	for (const name of wanted) {
		const candidate =
			byName.get(normalizeTagName(name)) ?? byName.get(name.trim().toLowerCase());
		if (candidate !== undefined && !seen.has(candidate.id)) {
			seen.add(candidate.id);
			matched.push(candidate.id);
		}
		if (matched.length >= MAX_FORUM_APPLIED_TAGS) break;
	}

	return matched;
}

export function buildThreadName(excerpt: string, tagNames: string[]): string {
	const base =
		excerpt.split(/\s+/).filter(Boolean).join(" ") || tagNames.join(", ") || "Tagged message";
	return base.length > MAX_THREAD_NAME
		? `${base.slice(0, MAX_THREAD_NAME - 1).trimEnd()}…`
		: base;
}

/**
 * Read the target forum from the guild's own settings row.
 *
 * Mirroring is off until `mirrorForumId` is set for that guild - there is no
 * global default, so a channel ID is never hardcoded or read from the
 * environment.
 */
async function resolveForum(client: Client, guildId: string): Promise<ForumChannel | null> {
	const settings = await getGuildSettings(guildId);
	const forumId = settings.mirrorForumId;
	if (forumId === null) return null;

	try {
		const channel = await client.channels.fetch(forumId);
		if (channel === null || channel.type !== ChannelType.GuildForum) {
			log.warn({ guildId, forumId }, "mirror target is not a forum channel");
			return null;
		}
		return channel;
	} catch (error) {
		if (error instanceof DiscordAPIError) {
			log.warn({ guildId, forumId, code: error.code }, "mirror forum unavailable");
			return null;
		}
		throw error;
	}
}

export interface MirrorInput {
	guildId: string;
	channelId: string;
	messageId: string;
	authorId: string;
	excerpt: string;
	jumpUrl: string;
	tagNames: string[];
}

/** Create the forum post. Resolves to null whenever mirroring is skipped. */
export async function mirrorMessage(client: Client, input: MirrorInput): Promise<string | null> {
	if (input.tagNames.length === 0) return null;

	const forum = await resolveForum(client, input.guildId);
	if (forum === null) return null;

	const appliedTags = matchForumTags([...forum.availableTags], input.tagNames);
	if (appliedTags.length === 0) {
		// Nothing matched the forum's own tags - skip silently, by design.
		log.debug({ guildId: input.guildId, wanted: input.tagNames }, "no matching forum tags");
		return null;
	}

	const excerpt = makeExcerpt(input.excerpt);
	const content =
		`Tagged message from <@${input.authorId}> in <#${input.channelId}>\n` +
		`${input.jumpUrl}\n\n> ${excerpt}`;

	try {
		const thread = await forum.threads.create({
			name: buildThreadName(excerpt, input.tagNames),
			message: { content, allowedMentions: { parse: [] } },
			appliedTags,
			reason: "msg-tagger forum mirror",
		});
		log.info({ guildId: input.guildId, threadId: thread.id, appliedTags }, "mirrored message");
		return thread.id;
	} catch (error) {
		if (error instanceof DiscordAPIError) {
			log.warn(
				{ guildId: input.guildId, forumId: forum.id, code: error.code },
				"mirror failed - the bot may lack Create Public Threads / Send Messages in Threads",
			);
			return null;
		}
		throw error;
	}
}

export const handler: Handler = { name: "mirror" };
export default handler;
