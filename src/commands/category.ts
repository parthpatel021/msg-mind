import {
	SlashCommandBuilder,
	ChatInputCommandInteraction,
	EmbedBuilder,
	PermissionFlagsBits,
} from "discord.js";
import { getAllCategories, addCategory, deleteCategory, getCategoryByName } from "../db/categories";
import { forceCategoryRefresh } from "../services/classifier";

module.exports = {
	data: new SlashCommandBuilder()
		.setName("category")
		.setDescription("Manage message categories")
		.setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
		.addSubcommand(sub =>
			sub
				.setName("add")
				.setDescription("Add a new category")
				.addStringOption(opt =>
					opt.setName("name").setDescription("Category name").setRequired(true),
				)
				.addStringOption(opt =>
					opt
						.setName("description")
						.setDescription("Describe what this category is for")
						.setRequired(true),
				)
				.addStringOption(opt =>
					opt
						.setName("keywords")
						.setDescription(
							"Keywords for rule-based matching (pipe separated, e.g. help|support|ticket)",
						)
						.setRequired(true),
				),
		)
		.addSubcommand(sub => sub.setName("list").setDescription("List all current categories"))
		.addSubcommand(sub =>
			sub
				.setName("delete")
				.setDescription("Remove a category")
				.addStringOption(opt =>
					opt.setName("name").setDescription("Category name to delete").setRequired(true),
				),
		),

	async execute(interaction: ChatInputCommandInteraction) {
		const subcommand = interaction.options.getSubcommand();

		if (subcommand === "list") {
			const categories = await getAllCategories();
			const embed = new EmbedBuilder()
				.setTitle("📋 MsgMind Categories")
				.setColor(0x5865f2)
				.setDescription(
					categories
						.map(
							c =>
								`**${c.name}**: ${c.description}\n*Keywords: ${c.keywords.join(", ") || "none (AI only)"}*`,
						)
						.join("\n\n"),
				)
				.setTimestamp();

			await interaction.reply({ embeds: [embed] });
			return;
		}

		if (subcommand === "add") {
			const name = interaction.options.getString("name", true).toLowerCase();
			const description = interaction.options.getString("description", true);
			const keywordsStr = interaction.options.getString("keywords", true);
			const keywords = keywordsStr
				.split("|")
				.map(k => k.trim())
				.filter(Boolean);

			const existing = await getCategoryByName(name);
			if (existing) {
				await interaction.reply({
					content: `⚠️ Category \`${name}\` already exists.`,
					ephemeral: true,
				});
				return;
			}

			await addCategory(name, description, keywords);
			forceCategoryRefresh();
			await interaction.reply({ content: `✅ Added category \`${name}\`!`, ephemeral: true });
			return;
		}

		if (subcommand === "delete") {
			const name = interaction.options.getString("name", true).toLowerCase();

			if (name === "other") {
				await interaction.reply({
					content: "⚠️ The `other` category cannot be deleted.",
					ephemeral: true,
				});
				return;
			}

			const success = await deleteCategory(name);
			if (success) {
				forceCategoryRefresh();
				await interaction.reply({
					content: `✅ Deleted category \`${name}\`!`,
					ephemeral: true,
				});
			} else {
				await interaction.reply({
					content: `⚠️ Category \`${name}\` not found.`,
					ephemeral: true,
				});
			}
			return;
		}
	},
};
