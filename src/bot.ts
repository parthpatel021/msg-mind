/** msg-tagger client: handler registry, interaction routing and command sync. */
import {
	Client,
	Events,
	GatewayIntentBits,
	MessageFlags,
	Partials,
	REST,
	Routes,
	type Interaction,
	type RESTPostAPIApplicationCommandsJSONBody,
} from "discord.js";

import { child } from "./logger.js";
import searchHandler from "./handlers/search.js";
import mirrorHandler from "./handlers/mirror.js";
import taggingHandler from "./handlers/tagging.js";
import type {
	ComponentHandler,
	Handler,
	MessageMenuCommand,
	ModalHandler,
	SlashCommand,
} from "./handlers/types.js";

const log = child("bot");

/** Handlers load in this order. */
export const HANDLERS: Handler[] = [taggingHandler, searchHandler, mirrorHandler];

export class Registry {
	readonly slash = new Map<string, SlashCommand>();
	readonly messageMenu = new Map<string, MessageMenuCommand>();
	readonly components: ComponentHandler[] = [];
	readonly modals: ModalHandler[] = [];

	constructor(handlers: Handler[] = HANDLERS) {
		for (const handler of handlers) {
			for (const command of handler.slash ?? []) this.slash.set(command.data.name, command);
			for (const menu of handler.messageMenu ?? [])
				this.messageMenu.set(menu.data.name, menu);
			this.components.push(...(handler.components ?? []));
			this.modals.push(...(handler.modals ?? []));
		}
	}

	/** Every command in the shape Discord's API expects. */
	toJSON(): RESTPostAPIApplicationCommandsJSONBody[] {
		return [
			...[...this.slash.values()].map(c => c.data.toJSON()),
			...[...this.messageMenu.values()].map(c => c.data.toJSON()),
		] as RESTPostAPIApplicationCommandsJSONBody[];
	}
}

export function createClient(): Client {
	return new Client({
		// GuildMessages is NOT privileged and is what delivers messageDelete, which
		// is how tagged-but-deleted messages get marked orphaned. MessageContent is
		// privileged and deliberately never requested.
		intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages],
		// Without this, deletes of uncached messages never reach us.
		partials: [Partials.Message],
		allowedMentions: { parse: [] },
	});
}

async function routeInteraction(registry: Registry, interaction: Interaction): Promise<void> {
	if (interaction.isChatInputCommand()) {
		await registry.slash.get(interaction.commandName)?.execute(interaction);
		return;
	}

	if (interaction.isAutocomplete()) {
		await registry.slash.get(interaction.commandName)?.autocomplete?.(interaction);
		return;
	}

	if (interaction.isMessageContextMenuCommand()) {
		await registry.messageMenu.get(interaction.commandName)?.execute(interaction);
		return;
	}

	if (interaction.isButton()) {
		const prefix = interaction.customId.split(":")[0] ?? "";
		await registry.components.find(entry => entry.prefix === prefix)?.execute(interaction);
		return;
	}

	if (interaction.isModalSubmit()) {
		const prefix = interaction.customId.split(":")[0] ?? "";
		await registry.modals.find(entry => entry.prefix === prefix)?.execute(interaction);
	}
}

async function reportFailure(interaction: Interaction, error: unknown): Promise<void> {
	log.error({ err: error }, "interaction failed");
	if (!interaction.isRepliable()) return;

	const content = "Something went wrong running that. Please try again.";
	try {
		if (interaction.deferred || interaction.replied) {
			await interaction.followUp({ content, flags: MessageFlags.Ephemeral });
		} else {
			await interaction.reply({ content, flags: MessageFlags.Ephemeral });
		}
	} catch {
		// The interaction token may already be dead; nothing more to do.
	}
}

export function attachHandlers(client: Client, registry = new Registry()): Registry {
	client.on(Events.InteractionCreate, interaction => {
		void routeInteraction(registry, interaction).catch((error: unknown) =>
			reportFailure(interaction, error),
		);
	});

	for (const handler of HANDLERS) {
		for (const event of handler.events ?? []) {
			const listener = (...args: unknown[]) => {
				void Promise.resolve(event.execute(...args)).catch((error: unknown) =>
					log.error({ err: error, event: event.name }, "event handler failed"),
				);
			};
			if (event.once === true) client.once(event.name, listener);
			else client.on(event.name, listener);
		}
	}

	client.once(Events.ClientReady, ready => {
		log.info({ user: ready.user.tag, guilds: ready.guilds.cache.size }, "msg-tagger ready");
	});

	client.on(Events.Error, error => log.error({ err: error }, "client error"));
	client.on(Events.Warn, message => log.warn(message));

	return registry;
}

/**
 * Publish the command tree globally.
 *
 * Global registration means every server the bot joins gets the commands with
 * no per-server setup; propagation can take up to an hour.
 */
export async function syncCommands(options: {
	token: string;
	applicationId: string;
}): Promise<number> {
	const registry = new Registry();
	const body = registry.toJSON();
	const rest = new REST({ version: "10" }).setToken(options.token);

	const route = Routes.applicationCommands(options.applicationId);

	const result = (await rest.put(route, { body })) as unknown[];
	log.info({ scope: "global", count: result.length }, "commands synced");
	return result.length;
}
