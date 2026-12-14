const { Events } = require('discord.js');
const logger = require('../logger');
const { startGiveawayTimer } = require('../utils/giveawayTimer');

module.exports = {
  name: Events.ClientReady,
  once: true,
  execute(client) {
    startGiveawayTimer(client);
    logger.info(`Ready as ${client.user.tag} | ${client.guilds.cache.size} servers on this shard`);
  },
};
