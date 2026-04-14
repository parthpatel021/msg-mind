import { Events, Interaction } from "discord.js";

module.exports = {
	name: Events.InteractionCreate,
	once: false,

	async execute(interaction: Interaction) {
		if (!interaction.isChatInputCommand()) return;

		const command = (interaction.client as any).commands.get(interaction.commandName);

		if (!command) {
			console.warn(`[commands] No command found for: /${interaction.commandName}`);
			await interaction.reply({ content: "❌ Unknown command.", ephemeral: true });
			return;
		}

		try {
			await command.execute(interaction);
		} catch (err) {
			console.error(
				`[commands] Error executing /${interaction.commandName}:`,
				(err as Error).message,
			);
			const reply = {
				content: "❌ An error occurred while running this command.",
				ephemeral: true,
			};
			if (interaction.replied || interaction.deferred) {
				await interaction.followUp(reply);
			} else {
				await interaction.reply(reply);
			}
		}
	},
};
