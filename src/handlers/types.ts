/** Shapes the bot's registry understands. Every handler module exports a `Handler`. */
import type {
	AutocompleteInteraction,
	ButtonInteraction,
	ChatInputCommandInteraction,
	ContextMenuCommandBuilder,
	MessageContextMenuCommandInteraction,
	ModalSubmitInteraction,
	SlashCommandBuilder,
	SlashCommandOptionsOnlyBuilder,
	SlashCommandSubcommandsOnlyBuilder,
} from "discord.js";

export type AnySlashBuilder =
	| SlashCommandBuilder
	| SlashCommandOptionsOnlyBuilder
	| SlashCommandSubcommandsOnlyBuilder;

export interface SlashCommand {
	data: AnySlashBuilder;
	execute(interaction: ChatInputCommandInteraction): Promise<void>;
	autocomplete?(interaction: AutocompleteInteraction): Promise<void>;
}

export interface MessageMenuCommand {
	data: ContextMenuCommandBuilder;
	execute(interaction: MessageContextMenuCommandInteraction): Promise<void>;
}

/** Matched against the part of a `custom_id` before the first colon. */
export interface ComponentHandler {
	prefix: string;
	execute(interaction: ButtonInteraction): Promise<void>;
}

export interface ModalHandler {
	prefix: string;
	execute(interaction: ModalSubmitInteraction): Promise<void>;
}

export interface EventHandler {
	name: string;
	once?: boolean;
	execute(...args: unknown[]): Promise<void> | void;
}

export interface Handler {
	name: string;
	slash?: SlashCommand[];
	messageMenu?: MessageMenuCommand[];
	components?: ComponentHandler[];
	modals?: ModalHandler[];
	events?: EventHandler[];
}
