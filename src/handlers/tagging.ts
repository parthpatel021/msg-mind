/**
 * Message context menus: "Tag message" and "View tags".
 *
 * Discord allows at most **5 message-type context-menu commands per app**; this
 * module registers 2, leaving room.
 *
 * Neither needs the MESSAGE_CONTENT privileged intent: for a context-menu
 * interaction Discord sends the target message in the interaction's resolved
 * data, so `targetMessage.content` is populated regardless of the intent.
 *
 * A modal submit arrives as a separate interaction that carries no resolved
 * data, so the pieces we need are stashed under a nonce in the `custom_id`.
 */
import {
	ActionRowBuilder,
	ApplicationCommandType,
	ContextMenuCommandBuilder,
	InteractionContextType,
	MessageFlags,
	ModalBuilder,
	PermissionFlagsBits,
	TextInputBuilder,
	TextInputStyle,
	type MessageContextMenuCommandInteraction,
	type ModalSubmitInteraction,
} from "discord.js";

import { MAX_TAGS_PER_MESSAGE, MODAL_TTL_MS } from "../config.js";
import { child } from "../logger.js";
import {
	TAG_INPUT_MAX_LEN,
	addTagsToMessage,
	getGuildSettings,
	getMessageTags,
	makeExcerpt,
	parseTagInput,
	userCanTag,
} from "../services/tagService.js";
import { TtlStore, nextNonce } from "../sessions.js";
import { buildMessageTagsEmbed } from "../ui/embeds.js";
import { mirrorMessage } from "./mirror.js";
import type { Handler } from "./types.js";

const log = child("tagging");

const MODAL_PREFIX = "tag-msg";
const TAGS_FIELD = "tags";

interface PendingTag {
	guildId: string;
	channelId: string;
	messageId: string;
	authorId: string;
	excerpt: string;
	jumpUrl: string;
}

const pending = new TtlStore<PendingTag>(MODAL_TTL_MS);

async function tagMessage(interaction: MessageContextMenuCommandInteraction): Promise<void> {
	const guildId = interaction.guildId;
	if (guildId === null) {
		await interaction.reply({
			content: "Tagging only works inside a server.",
			flags: MessageFlags.Ephemeral,
		});
		return;
	}

	const member = interaction.member;
	const hasManageMessages =
		interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages) ?? false;
	const roleIds =
		member !== null && "roles" in member && "cache" in member.roles
			? [...member.roles.cache.keys()]
			: [];

	const settings = await getGuildSettings(guildId);
	if (!userCanTag(settings, { hasManageMessages, memberRoleIds: roleIds })) {
		await interaction.reply({
			content: "You don't have permission to tag messages in this server.",
			flags: MessageFlags.Ephemeral,
		});
		return;
	}

	const message = interaction.targetMessage;
	const existing = await getMessageTags(guildId, message.id);

	const nonce = nextNonce();
	pending.set(nonce, {
		guildId,
		channelId: message.channelId,
		messageId: message.id,
		authorId: message.author.id,
		excerpt: makeExcerpt(message.content, message.attachments.size),
		jumpUrl: message.url,
	});

	const input = new TextInputBuilder()
		.setCustomId(TAGS_FIELD)
		.setLabel("Tags (comma separated)")
		.setPlaceholder("bug, needs-review, docs")
		.setStyle(TextInputStyle.Short)
		.setRequired(true)
		// Discord allows 4000 chars; a tag list has no business being that long.
		.setMaxLength(TAG_INPUT_MAX_LEN);

	// Pre-fill so re-tagging is additive rather than a guessing game.
	const prefill = existing.map(entry => entry.tagName).join(", ");
	if (prefill !== "" && prefill.length <= TAG_INPUT_MAX_LEN) input.setValue(prefill);

	const modal = new ModalBuilder()
		.setCustomId(`${MODAL_PREFIX}:${nonce}`)
		.setTitle("Tag message")
		.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(input));

	await interaction.showModal(modal);
}

async function handleModal(interaction: ModalSubmitInteraction): Promise<void> {
	const nonce = interaction.customId.split(":")[1] ?? "";
	const context = pending.get(nonce);

	if (context === null) {
		await interaction.reply({
			content:
				"That tagging session expired. Right-click the message and choose **Tag message** again.",
			flags: MessageFlags.Ephemeral,
		});
		return;
	}
	pending.delete(nonce);

	const raw = interaction.fields.getTextInputValue(TAGS_FIELD);
	const { valid, invalid } = parseTagInput(raw, MAX_TAGS_PER_MESSAGE);

	if (valid.length === 0) {
		await interaction.reply({
			content:
				"No usable tag names in that input. Use letters, numbers or dashes " +
				"(e.g. `bug, needs-review`).",
			flags: MessageFlags.Ephemeral,
		});
		return;
	}

	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const result = await addTagsToMessage({
		guildId: context.guildId,
		channelId: context.channelId,
		messageId: context.messageId,
		messageAuthorId: context.authorId,
		taggedBy: interaction.user.id,
		tagNames: valid,
		excerpt: context.excerpt,
		jumpUrl: context.jumpUrl,
		maxTags: MAX_TAGS_PER_MESSAGE,
	});

	log.info(
		{
			guildId: context.guildId,
			messageId: context.messageId,
			added: result.added,
			duplicates: result.duplicates,
		},
		"tags applied",
	);

	const parts: string[] = [];
	if (result.added.length > 0) {
		parts.push(`✅ Tagged with ${result.added.map(n => `\`${n}\``).join(", ")}`);
	}
	if (result.duplicates.length > 0) {
		parts.push(`Already had ${result.duplicates.map(n => `\`${n}\``).join(", ")}`);
	}
	const skipped = [...result.invalid, ...invalid];
	if (skipped.length > 0) {
		parts.push(
			`Skipped ${skipped
				.slice(0, 5)
				.map(n => `\`${n}\``)
				.join(", ")}`,
		);
	}

	await interaction.editReply({ content: parts.join("\n") || "Nothing to do." });

	if (result.added.length > 0) {
		// Mirroring must never break tagging.
		try {
			await mirrorMessage(interaction.client, {
				guildId: context.guildId,
				channelId: context.channelId,
				messageId: context.messageId,
				authorId: context.authorId,
				excerpt: context.excerpt,
				jumpUrl: context.jumpUrl,
				tagNames: result.added,
			});
		} catch (error) {
			log.warn({ err: error, messageId: context.messageId }, "mirror failed");
		}
	}
}

async function viewTags(interaction: MessageContextMenuCommandInteraction): Promise<void> {
	const guildId = interaction.guildId;
	if (guildId === null) {
		await interaction.reply({
			content: "Tagging only works inside a server.",
			flags: MessageFlags.Ephemeral,
		});
		return;
	}

	await interaction.deferReply({ flags: MessageFlags.Ephemeral });
	const entries = await getMessageTags(guildId, interaction.targetMessage.id);
	await interaction.editReply({
		embeds: [buildMessageTagsEmbed(entries, interaction.targetMessage.url)],
	});
}

export const handler: Handler = {
	name: "tagging",
	messageMenu: [
		{
			data: new ContextMenuCommandBuilder()
				.setName("Tag message")
				.setType(ApplicationCommandType.Message)
				.setContexts(InteractionContextType.Guild),
			execute: tagMessage,
		},
		{
			data: new ContextMenuCommandBuilder()
				.setName("View tags")
				.setType(ApplicationCommandType.Message)
				.setContexts(InteractionContextType.Guild),
			execute: viewTags,
		},
	],
	modals: [{ prefix: MODAL_PREFIX, execute: handleModal }],
};

export default handler;
