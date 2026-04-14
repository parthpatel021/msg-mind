import { Events, Client } from "discord.js";

module.exports = {
	name: Events.ClientReady,
	once: true,
	execute(client: Client) {
		console.log(`✅ Logged in as ${client.user?.tag}`);
		console.log(`🧠 MsgMind is active and listening to messages.`);
		console.log(
			`   AI Classifier: ${process.env.USE_AI_CLASSIFIER === "true" ? "Groq (llama-3.1-8b-instant)" : "Rule-based"}`,
		);
	},
};
