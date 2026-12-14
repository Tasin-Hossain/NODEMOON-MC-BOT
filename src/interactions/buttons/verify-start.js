const {
  ActionRowBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require('discord.js');
const db = require('../../database');
const messages = require('../../constants/messages');
const { ephemeral } = require('../../utils/respond');
const { memberHasRole } = require('../../utils/members');

function buildModal() {
  return new ModalBuilder()
    .setCustomId('verify:submit')
    .setTitle('Verify your purchase')
    .addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('username')
          .setLabel('MCModels username')
          .setStyle(TextInputStyle.Short)
          .setMinLength(2)
          .setMaxLength(100)
          .setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('order')
          .setLabel('Order ID / Transaction ID')
          .setStyle(TextInputStyle.Short)
          .setMinLength(2)
          .setMaxLength(100)
          .setRequired(true)
      )
    );
}

module.exports = {
  id: 'verify:start',
  async execute(interaction) {
    const settings = db.getSettings(interaction.guildId);
    if (!settings?.customerRoleId || !settings?.logChannelId) {
      return interaction.reply(ephemeral(messages.notConfigured));
    }
    if (memberHasRole(interaction.member, settings.customerRoleId)) {
      return interaction.reply(ephemeral(messages.alreadyVerified));
    }
    if (db.findPendingVerification(interaction.guildId, interaction.user.id)) {
      return interaction.reply(ephemeral(messages.alreadyPending));
    }

    return interaction.showModal(buildModal());
  },
};
