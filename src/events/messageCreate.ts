import { Events, Message } from "discord.js";
import { classifyMessage } from "../services/classifyMessage";
import { saveMessage } from "../db/messages";

module.exports = {
	name: Events.MessageCreate,
	once: false,

	async execute(message: Message) {
		// Ignore bots, DMs, and empty messages
		if (message.author.bot) return;
		if (!message.guild) return;
		if (!message.content.trim()) return;

		try {
			// Classify
			const result = await classifyMessage(message.content);

			console.log(
				`[classify] #${(message.channel as any).name ?? message.channelId} | ` +
					`${message.author.username}: "${message.content.slice(0, 60)}..." ` +
					`→ ${result.category} (${result.method}) [tags: ${result.tags.join(", ") || "none"}]`,
			);

			// Store
			await saveMessage({
				discord_message_id: message.id,
				content: message.content,
				author_id: message.author.id,
				author_username: message.author.username,
				channel_id: message.channelId,
				guild_id: message.guild.id,
				category: result.category,
				tags: result.tags,
			});
		} catch (err) {
			console.error("[messageCreate] Error processing message:", (err as Error).message);
		}
	},
};
