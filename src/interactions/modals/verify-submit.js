const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
} = require('discord.js');
const config = require('../../config');
const db = require('../../database');
const logger = require('../../logger');
const messages = require('../../constants/messages');
const { ephemeral } = require('../../utils/respond');
const { memberHasRole } = require('../../utils/members');
const { clip } = require('../../utils/text');

// Form from the "Start Verification" button (verify:start).
// Saves the request and sends it to the staff log channel with Approve / Deny buttons.
module.exports = {
  id: 'verify:submit',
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

    // Backticks would break the code formatting in the staff embed.
    const clean = (id) => clip(interaction.fields.getTextInputValue(id).trim().replace(/`/g, "'"), 100);
    const username = clean('username');
    const orderId = clean('order');
    if (!username || !orderId) {
      return interaction.reply(ephemeral('Please fill in both fields.'));
    }

    // Sending to the staff channel can take a moment; keep the interaction alive.
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const requestId = db.createVerification({
      guildId: interaction.guildId,
      userId: interaction.user.id,
      username,
      orderId,
    });

    try {
      const channel = await interaction.client.channels.fetch(settings.logChannelId);

      const embed = new EmbedBuilder()
        .setColor(config.colors.pending)
        .setTitle('New purchase verification')
        .setThumbnail(interaction.user.displayAvatarURL())
        .addFields(
          { name: 'Discord user', value: `<@${interaction.user.id}> (${interaction.user.username})`, inline: false },
          { name: 'MCModels username', value: `\`${username}\``, inline: true },
          { name: 'Order / Transaction ID', value: `\`${orderId}\``, inline: true }
        )
        .setFooter({ text: `Pending • Request #${requestId}` })
        .setTimestamp();

      const buttons = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`verify:approve:${requestId}`).setLabel('Approve').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`verify:deny:${requestId}`).setLabel('Deny').setStyle(ButtonStyle.Danger)
      );

      const logMessage = await channel.send({ embeds: [embed], components: [buttons] });
      db.setLogMessage(requestId, logMessage.id);
    } catch (error) {
      // Nobody will ever review this request, so don't leave it blocking the user.
      db.deleteVerification(requestId);
      logger.error(`Could not send verification #${requestId} to the log channel:`, error);
      return interaction.editReply(messages.requestFailed);
    }

    return interaction.editReply(messages.requestSent);
  },
};