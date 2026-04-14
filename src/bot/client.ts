import { Client, GatewayIntentBits, Partials, Collection } from "discord.js";

const client = new Client({
	intents: [
		GatewayIntentBits.Guilds,
		GatewayIntentBits.GuildMessages,
		GatewayIntentBits.MessageContent,
	],
	partials: [Partials.Channel],
});

// Attach a commands collection to the client
declare module "discord.js" {
	interface Client {
		commands: Collection<string, any>;
	}
}

client.commands = new Collection();

export default client;
