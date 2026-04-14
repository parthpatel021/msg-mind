import * as dotenv from "dotenv";
dotenv.config();

import { REST, Routes } from "discord.js";
import * as fs from "fs";
import * as path from "path";

async function deployCommands() {
	const commands: any[] = [];
	const commandsPath = path.join(__dirname, "..", "commands");
	const commandFiles = fs
		.readdirSync(commandsPath)
		.filter(f => f.endsWith(".ts") || f.endsWith(".js"));

	for (const file of commandFiles) {
		const filePath = path.join(commandsPath, file);
		const command = require(filePath);
		const mod = command.default ?? command;
		if (mod.data) {
			commands.push(mod.data.toJSON());
		}
	}

	const token = process.env.DISCORD_TOKEN!;
	const clientId = process.env.DISCORD_CLIENT_ID!;
	const guildId = process.env.DISCORD_GUILD_ID;

	const rest = new REST({ version: "10" }).setToken(token);

	try {
		console.log(`Registering ${commands.length} application command(s)...`);

		if (guildId) {
			// Guild commands update instantly (good for development)
			await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body: commands });
			console.log(
				`✅ Successfully registered ${commands.length} guild command(s) to guild ${guildId}`,
			);
		} else {
			// Global commands update after ~1 hour
			await rest.put(Routes.applicationCommands(clientId), { body: commands });
			console.log(
				`✅ Successfully registered ${commands.length} global application command(s)`,
			);
		}
	} catch (err) {
		console.error("Failed to register commands:", err);
		process.exit(1);
	}
}

deployCommands();
