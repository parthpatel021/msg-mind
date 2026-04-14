import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder } from "discord.js";
import { searchMessages } from "../db/messages";

module.exports = {
	data: new SlashCommandBuilder()
		.setName("search")
		.setDescription("Search stored messages by category or keyword")
		.addStringOption(opt =>
			opt.setName("category").setDescription("Filter by category").setRequired(false),
		)
		.addStringOption(opt =>
			opt
				.setName("keyword")
				.setDescription("Filter by keyword in message content")
				.setRequired(false),
		),

	async execute(interaction: ChatInputCommandInteraction) {
		await interaction.deferReply();

		const category = interaction.options.getString("category") ?? undefined;
		const keyword = interaction.options.getString("keyword") ?? undefined;
		const guildId = interaction.guildId ?? undefined;

		if (!category && !keyword) {
			await interaction.editReply(
				"⚠️ Please provide at least one option: `category` or `keyword`.",
			);
			return;
		}

		const results = await searchMessages({ category, keyword, guildId, limit: 10 });

		if (results.length === 0) {
			await interaction.editReply("🔍 No messages found matching your search.");
			return;
		}

		const embed = new EmbedBuilder()
			.setTitle("🔍 Search Results")
			.setColor(0x5865f2)
			.setDescription(
				results
					.map(
						(row, i) =>
							`**${i + 1}.** [${row.category.toUpperCase()}] ${row.content.slice(0, 120)}${row.content.length > 120 ? "…" : ""}\n` +
							`   👤 \`${row.author_username}\` • <#${row.channel_id}> • <t:${Math.floor(new Date(row.created_at).getTime() / 1000)}:R>`,
					)
					.join("\n\n"),
			)
			.setFooter({ text: `${results.length} result(s) found` })
			.setTimestamp();

		await interaction.editReply({ embeds: [embed] });
	},
};
