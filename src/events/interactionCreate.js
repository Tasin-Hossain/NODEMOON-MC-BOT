const { Events, RESTJSONErrorCodes } = require('discord.js');
const logger = require('../logger');
const cooldown = require('../utils/cooldown');
const messages = require('../constants/messages');
const { ephemeral, safeReply } = require('../utils/respond');
const { resolveInteraction } = require('../handlers/interactions');

// Errors that only mean "the user clicked too late / twice". Not worth reporting.
const IGNORED_CODES = new Set([
  RESTJSONErrorCodes.UnknownInteraction,
  RESTJSONErrorCodes.InteractionHasAlreadyBeenAcknowledged,
]);

async function handleCommand(client, interaction) {
  const command = client.commands.get(interaction.commandName);
  if (!command) return;

  if (!interaction.inGuild()) {
    return interaction.reply(ephemeral(messages.guildOnly));
  }

  const wait = cooldown.check(`${command.data.name}:${interaction.user.id}`, command.cooldown ?? 2);
  if (wait) return interaction.reply(ephemeral(messages.cooldown(wait)));

  await command.execute(interaction);
}

async function handleComponent(client, interaction) {
  const handler = resolveInteraction(client.interactions, interaction.customId);
  if (!handler) return;

  if (!interaction.inGuild()) {
    return interaction.reply(ephemeral(messages.guildOnly));
  }

  await handler.execute(interaction);
}

async function reportError(interaction, error) {
  if (IGNORED_CODES.has(error?.code)) return;

  logger.error(`Interaction failed (${interaction.commandName ?? interaction.customId}):`, error);
  try {
    await safeReply(interaction, ephemeral(messages.genericError));
  } catch {
    // Nothing else we can do.
  }
}

module.exports = {
  name: Events.InteractionCreate,
  async execute(client, interaction) {
    try {
      if (interaction.isChatInputCommand()) await handleCommand(client, interaction);
      else if (interaction.isButton() || interaction.isModalSubmit() || interaction.isStringSelectMenu()) await handleComponent(client, interaction);
    } catch (error) {
      await reportError(interaction, error);
    }
  },
};
