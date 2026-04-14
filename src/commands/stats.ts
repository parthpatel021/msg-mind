import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder } from "discord.js";
import { getCategoryStats } from "../db/messages";

const CATEGORY_EMOJI: Record<string, string> = {
	bug: "🐛",
	feature: "✨",
	question: "❓",
	discussion: "💬",
	other: "📌",
};

module.exports = {
	data: new SlashCommandBuilder()
		.setName("stats")
		.setDescription("Show message category statistics for this server"),

	async execute(interaction: ChatInputCommandInteraction) {
		await interaction.deferReply();

		const guildId = interaction.guildId ?? undefined;
		const stats = await getCategoryStats(guildId);

		if (stats.length === 0) {
			await interaction.editReply(
				"📊 No messages stored yet. Let the bot listen for a while first!",
			);
			return;
		}

		const total = stats.reduce((sum, row) => sum + parseInt(row.count, 10), 0);

		const embed = new EmbedBuilder()
			.setTitle("📊 MsgMind Statistics")
			.setColor(0x57f287)
			.setDescription(
				stats
					.map(row => {
						const emoji = CATEGORY_EMOJI[row.category] ?? "📌";
						const count = parseInt(row.count, 10);
						const pct = ((count / total) * 100).toFixed(1);
						const bar = "█".repeat(Math.round((count / total) * 20)).padEnd(20, "░");
						return `${emoji} **${row.category}**  \`${bar}\`  **${count}** (${pct}%)`;
					})
					.join("\n"),
			)
			.addFields({ name: "Total Messages Stored", value: `**${total}**`, inline: false })
			.setTimestamp();

		await interaction.editReply({ embeds: [embed] });
	},
};
