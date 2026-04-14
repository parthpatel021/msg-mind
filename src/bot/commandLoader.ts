import * as fs from "fs";
import * as path from "path";
import client from "./client";

export function loadCommands(): void {
	const commandsPath = path.join(__dirname, "..", "commands");
	const commandFiles = fs
		.readdirSync(commandsPath)
		.filter(f => f.endsWith(".ts") || f.endsWith(".js"));

	for (const file of commandFiles) {
		const filePath = path.join(commandsPath, file);
		// eslint-disable-next-line @typescript-eslint/no-var-requires
		const command = require(filePath);
		const mod = command.default ?? command;

		if (mod.data && mod.execute) {
			client.commands.set(mod.data.name, mod);
			console.log(`[commands] Loaded: /${mod.data.name}`);
		} else {
			console.warn(`[commands] Skipping ${file}: missing data or execute`);
		}
	}
}
