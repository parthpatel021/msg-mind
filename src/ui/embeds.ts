/**
 * Embed builders.
 *
 * Built defensively against Discord's documented limits: 25 fields,
 * 1024 chars per field value, 256 per field name, 6000 chars total.
 */
import { EmbedBuilder } from "discord.js";

import type { MessageTagEntry, SearchPage, TagUsage } from "../services/tagService.js";

export const MAX_FIELDS = 25;
export const MAX_FIELD_NAME = 256;
export const MAX_FIELD_VALUE = 1024;
export const MAX_EMBED_TOTAL = 6000;
export const MAX_DESCRIPTION = 4096;

/** Leave room for the footer and title added after the fields. */
const TOTAL_BUDGET = MAX_EMBED_TOTAL - 400;

const EMBED_COLOR = 0x5865f2; // blurple

export function clip(text: string, limit: number): string {
	return text.length <= limit ? text : `${text.slice(0, limit - 1).trimEnd()}…`;
}

function utcStamp(date: Date): string {
	return date.toISOString().slice(0, 16).replace("T", " ");
}

/** Render one page of search results, newest first. */
export function buildSearchEmbed(
	page: SearchPage,
	options: { tagName: string; authorId?: string | null; channelId?: string | null },
): EmbedBuilder {
	const filters: string[] = [];
	if (options.authorId) filters.push(`author <@${options.authorId}>`);
	if (options.channelId) filters.push(`channel <#${options.channelId}>`);
	const suffix = filters.length > 0 ? ` · ${filters.join(" · ")}` : "";

	const embed = new EmbedBuilder()
		.setColor(EMBED_COLOR)
		.setTitle(clip(`Messages tagged \`${options.tagName}\``, MAX_FIELD_NAME));

	if (page.items.length === 0) {
		return embed.setDescription(
			clip(`No messages tagged \`${options.tagName}\`${suffix}.`, MAX_DESCRIPTION),
		);
	}

	const description = clip(
		`${page.total} result${page.total === 1 ? "" : "s"}${suffix}`,
		MAX_DESCRIPTION,
	);
	embed.setDescription(description);

	let total = (embed.data.title ?? "").length + description.length;
	let shown = 0;

	for (const [index, item] of page.items.entries()) {
		if (shown >= MAX_FIELDS) break;

		const name = clip(
			`${page.offset + index + 1}. ${utcStamp(item.taggedAt)} UTC`,
			MAX_FIELD_NAME,
		);
		const excerpt = clip(item.excerpt || "[no text content]", MAX_FIELD_VALUE - 160);
		const value = clip(
			`${excerpt}\n<@${item.messageAuthorId}> in <#${item.channelId}> · ` +
				`[jump](${item.jumpUrl})`,
			MAX_FIELD_VALUE,
		);

		if (total + name.length + value.length > TOTAL_BUDGET) break;
		total += name.length + value.length;
		embed.addFields({ name, value, inline: false });
		shown += 1;
	}

	return embed.setFooter({
		text: `Showing ${page.offset + 1}-${page.offset + shown} of ${page.total}`,
	});
}

/** `/tags` - every tag in the guild with its usage count. */
export function buildTagsEmbed(
	usages: TagUsage[],
	options: { guildName?: string | null; search?: string | null } = {},
): EmbedBuilder {
	let title = options.guildName ? `Tags in ${options.guildName}` : "Tags";
	if (options.search) title += ` matching “${options.search}”`;

	const embed = new EmbedBuilder().setColor(EMBED_COLOR).setTitle(clip(title, MAX_FIELD_NAME));

	if (usages.length === 0) {
		return embed.setDescription(
			options.search
				? `No tags matching \`${options.search}\`. Run \`/tags\` with no filter to see them all.`
				: "No tags yet. Right-click a message → Apps → **Tag message**.",
		);
	}

	const lines: string[] = [];
	let length = 0;
	for (const usage of usages) {
		const line = `\`${usage.name}\` — ${usage.count}`;
		if (length + line.length + 1 > MAX_DESCRIPTION - 100) break;
		lines.push(line);
		length += line.length + 1;
	}

	embed.setDescription(lines.join("\n"));

	const noun = options.search ? "match" : "tag";
	const plural = usages.length === 1 ? "" : options.search ? "es" : "s";
	let footer = `${usages.length} ${noun}${plural}`;
	if (lines.length < usages.length) footer += ` · showing first ${lines.length}`;

	return embed.setFooter({ text: footer });
}

/** `View tags` - what is on this message and who put it there. */
export function buildMessageTagsEmbed(
	entries: MessageTagEntry[],
	jumpUrl?: string | null,
): EmbedBuilder {
	const embed = new EmbedBuilder().setColor(EMBED_COLOR).setTitle("Tags on this message");

	if (entries.length === 0) {
		let text = "This message has no tags yet.";
		if (jumpUrl) text += `\n[jump to message](${jumpUrl})`;
		return embed.setDescription(text);
	}

	const lines = entries.slice(0, MAX_FIELDS).map(entry => {
		const stamp = Math.floor(entry.taggedAt.getTime() / 1000);
		return `\`${entry.tagName}\` — added by <@${entry.taggedBy}> <t:${stamp}:R>`;
	});

	let description = lines.join("\n");
	if (entries.length > MAX_FIELDS) description += `\n…and ${entries.length - MAX_FIELDS} more`;
	if (jumpUrl) description += `\n\n[jump to message](${jumpUrl})`;

	return embed.setDescription(clip(description, MAX_DESCRIPTION));
}
