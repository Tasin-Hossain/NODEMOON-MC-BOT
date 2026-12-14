const { SlashCommandBuilder } = require('discord.js');

module.exports = {
  cooldown: 5,
  data: new SlashCommandBuilder().setName('ping').setDescription('Check the bot latency'),
  async execute(interaction) {
    await interaction.reply(`Pong! 🏓 ${Math.round(interaction.client.ws.ping)}ms`);
  },
};
