import * as dotenv from "dotenv";
dotenv.config();

import client from "./bot/client";
import { loadEvents } from "./bot/eventLoader";
import { loadCommands } from "./bot/commandLoader";

async function main() {
	console.log("🚀 Starting MsgMind...");

	loadCommands();
	loadEvents();

	const token = process.env.DISCORD_TOKEN;
	if (!token) {
		console.error("❌ DISCORD_TOKEN is not set in .env");
		process.exit(1);
	}

	await client.login(token);
}

main().catch(err => {
	console.error("Fatal error:", err);
	process.exit(1);
});
