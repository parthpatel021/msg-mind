/**
 * `/find` and `/tags` - searching tagged messages.
 *
 * Command and option names are lowercase and within Discord's limits (names
 * <= 32 chars, descriptions <= 100). Autocomplete never returns more than 25
 * choices.
 */
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ChannelType,
	InteractionContextType,
	MessageFlags,
	SlashCommandBuilder,
	type AutocompleteInteraction,
	type ButtonInteraction,
	type ChatInputCommandInteraction,
} from "discord.js";

import { DEFAULT_SEARCH_LIMIT, MAX_SEARCH_LIMIT, PAGINATOR_TTL_MS } from "../config.js";
import { child } from "../logger.js";
import {
	autocompleteTags,
	listTags,
	markMessageOrphaned,
	normalizeTagName,
	searchFragment,
	searchMessages,
	type SearchPage,
} from "../services/tagService.js";
import { TtlStore, nextNonce } from "../sessions.js";
import { buildSearchEmbed, buildTagsEmbed } from "../ui/embeds.js";
import type { Handler } from "./types.js";

const log = child("search");

/** An embed holds 25 fields, so a page can never usefully exceed 25 results. */
export const MAX_PAGE_SIZE = 25;

const BUTTON_PREFIX = "find";

interface PageSession {
	ownerId: string;
	guildId: string;
	tagName: string;
	authorId: string | null;
	channelId: string | null;
	pageSize: number;
	offset: number;
}

const sessions = new TtlStore<PageSession>(PAGINATOR_TTL_MS);

function buttons(
	nonce: string,
	page: SearchPage,
	disabled = false,
): ActionRowBuilder<ButtonBuilder> {
	const current = Math.floor(page.offset / page.limit) + 1;
	const totalPages = Math.max(1, Math.ceil(page.total / page.limit));

	return new ActionRowBuilder<ButtonBuilder>().addComponents(
		new ButtonBuilder()
			.setCustomId(`${BUTTON_PREFIX}:${nonce}:prev`)
			.setLabel("◀ Prev")
			.setStyle(ButtonStyle.Secondary)
			.setDisabled(disabled || !page.hasPrev),
		new ButtonBuilder()
			.setCustomId(`${BUTTON_PREFIX}:${nonce}:page`)
			.setLabel(`Page ${current}/${totalPages}`)
			.setStyle(ButtonStyle.Secondary)
			.setDisabled(true),
		new ButtonBuilder()
			.setCustomId(`${BUTTON_PREFIX}:${nonce}:next`)
			.setLabel("Next ▶")
			.setStyle(ButtonStyle.Secondary)
			.setDisabled(disabled || !page.hasNext),
	);
}

async function fetchPage(session: PageSession, offset: number): Promise<SearchPage> {
	return searchMessages({
		guildId: session.guildId,
		tagName: session.tagName,
		authorId: session.authorId,
		channelId: session.channelId,
		limit: session.pageSize,
		offset: Math.max(0, offset),
	});
}

async function tagAutocomplete(interaction: AutocompleteInteraction): Promise<void> {
	if (interaction.guildId === null) {
		await interaction.respond([]);
		return;
	}
	try {
		const focused = interaction.options.getFocused();
		const names = await autocompleteTags(interaction.guildId, focused);
		await interaction.respond(names.map(name => ({ name, value: name })));
	} catch (error) {
		// Autocomplete must never raise at the user.
		log.warn({ err: error }, "autocomplete failed");
		await interaction.respond([]).catch(() => undefined);
	}
}

async function find(interaction: ChatInputCommandInteraction): Promise<void> {
	const guildId = interaction.guildId;
	if (guildId === null) return;

	const tag = interaction.options.getString("tag", true);
	const author = interaction.options.getUser("author");
	const channel = interaction.options.getChannel("channel");
	const limit = interaction.options.getInteger("limit");

	const pageSize = Math.min(limit ?? DEFAULT_SEARCH_LIMIT, MAX_SEARCH_LIMIT, MAX_PAGE_SIZE);

	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const session: PageSession = {
		ownerId: interaction.user.id,
		guildId,
		tagName: tag,
		authorId: author?.id ?? null,
		channelId: channel?.id ?? null,
		pageSize,
		offset: 0,
	};

	const page = await fetchPage(session, 0);
	const tagName = normalizeTagName(tag) || tag;
	const embed = buildSearchEmbed(page, {
		tagName,
		authorId: session.authorId,
		channelId: session.channelId,
	});

	if (page.items.length === 0) {
		await interaction.editReply({ embeds: [embed] });
		return;
	}

	const nonce = nextNonce();
	sessions.set(nonce, session);
	await interaction.editReply({ embeds: [embed], components: [buttons(nonce, page)] });
}

async function paginate(interaction: ButtonInteraction): Promise<void> {
	const [, nonce = "", action = ""] = interaction.customId.split(":");
	const session = sessions.get(nonce);

	if (session === null) {
		await interaction.reply({
			content: "These results expired. Run `/find` again.",
			flags: MessageFlags.Ephemeral,
		});
		return;
	}

	// Buttons belong to whoever ran the command.
	if (interaction.user.id !== session.ownerId) {
		await interaction.reply({
			content: "These buttons belong to whoever ran the command.",
			flags: MessageFlags.Ephemeral,
		});
		return;
	}

	const delta = action === "next" ? session.pageSize : -session.pageSize;
	const page = await fetchPage(session, session.offset + delta);

	session.offset = page.offset;
	sessions.set(nonce, session);

	await interaction.update({
		embeds: [
			buildSearchEmbed(page, {
				tagName: normalizeTagName(session.tagName) || session.tagName,
				authorId: session.authorId,
				channelId: session.channelId,
			}),
		],
		components: [buttons(nonce, page)],
	});
}

async function tags(interaction: ChatInputCommandInteraction): Promise<void> {
	const guildId = interaction.guildId;
	if (guildId === null) return;

	const search = interaction.options.getString("search");
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const usages = await listTags(guildId, { search });
	await interaction.editReply({
		embeds: [
			buildTagsEmbed(usages, {
				guildName: interaction.guild?.name ?? null,
				search: search ? searchFragment(search) : null,
			}),
		],
	});
}

/**
 * Mark links to a deleted message as orphaned so search skips them.
 *
 * Doing this on the delete event, rather than discovering a 404 mid-render, is
 * why `/find` cannot fail on a message that no longer exists: it renders from
 * stored excerpts and jump links and makes no API calls at all.
 */
async function onMessageDelete(guildId: string | null, messageIds: string[]): Promise<void> {
	if (guildId === null || messageIds.length === 0) return;
	const changed = await markMessageOrphaned(guildId, messageIds);
	if (changed > 0) log.info({ guildId, rows: changed }, "orphaned deleted message links");
}

export const handler: Handler = {
	name: "search",
	slash: [
		{
			data: new SlashCommandBuilder()
				.setName("find")
				.setDescription("Find messages by tag, newest first.")
				.setContexts(InteractionContextType.Guild)
				.addStringOption(option =>
					option
						.setName("tag")
						.setDescription("The tag to search for.")
						.setRequired(true)
						.setAutocomplete(true),
				)
				.addUserOption(option =>
					option
						.setName("author")
						.setDescription("Only show messages written by this user."),
				)
				.addChannelOption(option =>
					option
						.setName("channel")
						.setDescription("Only show messages from this channel.")
						.addChannelTypes(
							ChannelType.GuildText,
							ChannelType.GuildAnnouncement,
							ChannelType.PublicThread,
							ChannelType.PrivateThread,
							ChannelType.GuildForum,
						),
				)
				.addIntegerOption(option =>
					option
						.setName("limit")
						.setDescription("Results per page (1-25).")
						.setMinValue(1)
						.setMaxValue(MAX_PAGE_SIZE),
				),
			execute: find,
			autocomplete: tagAutocomplete,
		},
		{
			data: new SlashCommandBuilder()
				.setName("tags")
				.setDescription("List tags in this server by usage.")
				.setContexts(InteractionContextType.Guild)
				.addStringOption(option =>
					option
						.setName("search")
						.setDescription("Filter the list to tags containing this text.")
						.setAutocomplete(true),
				),
			execute: tags,
			autocomplete: tagAutocomplete,
		},
	],
	components: [{ prefix: BUTTON_PREFIX, execute: paginate }],
	events: [
		{
			name: "messageDelete",
			execute: async (...args: unknown[]) => {
				const message = args[0] as { id: string; guildId: string | null };
				await onMessageDelete(message.guildId, [message.id]);
			},
		},
		{
			name: "messageDeleteBulk",
			execute: async (...args: unknown[]) => {
				const collection = args[0] as Map<string, { id: string; guildId: string | null }>;
				const messages = [...collection.values()];
				const guildId = messages[0]?.guildId ?? null;
				await onMessageDelete(
					guildId,
					messages.map(message => message.id),
				);
			},
		},
	],
};

export default handler;
