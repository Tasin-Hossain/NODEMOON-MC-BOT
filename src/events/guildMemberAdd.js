const { Events } = require('discord.js');
const db = require('../database');
const logger = require('../logger');
const { buildWelcome } = require('../views/welcome');

module.exports = {
  name: Events.GuildMemberAdd,
  async execute(client, member) {
    if (member.user?.bot) return;

    const settings = db.getWelcome(member.guild.id);
    if (!settings?.enabled) return;

    try {
      const channel = await client.channels.fetch(settings.channelId);
      if (!channel?.isTextBased()) return;
      await channel.send(buildWelcome({ message: settings.message, member, guild: member.guild }));
    } catch (error) {
      // Channel deleted or permissions changed: log it, never crash.
      logger.warn(`Welcome message failed in guild ${member.guild.id}: ${error.message}`);
    }
  },
};
