const { AttachmentBuilder, EmbedBuilder } = require('discord.js');
const config = require('../../config');
const logger = require('../../logger');
const messages = require('../../constants/messages');
const { ephemeral } = require('../../utils/respond');
const { formatNumber, isTicketStaff, parseTicket, sleep } = require('../../utils/ticket');
const { buildTranscriptHtml, fetchAllMessages } = require('../../utils/transcript');

const closing = new Set(); // channel ids being closed right now (in memory only)

// Builds the transcript in memory, posts it to the log channel (and DMs the owner), then deletes the channel.
// If the transcript cannot be saved, the channel is kept so nothing is lost.
module.exports = {
  id: 'ticket:confirm',
  async execute(interaction) {
    const channel = interaction.channel;
    const ticket = parseTicket(channel);
    if (!ticket) return interaction.reply(ephemeral(messages.ticketNotInTicket));

    const allowed = interaction.user.id === ticket.ownerId || isTicketStaff(interaction, ticket);
    if (!allowed) return interaction.reply(ephemeral(messages.ticketStaffOnly));

    if (closing.has(channel.id)) return interaction.update({ content: messages.ticketAlreadyClosing, components: [] });
    closing.add(channel.id);

    try {
      await interaction.update({ content: messages.ticketClosing, components: [] });

      const guild = interaction.guild;
      const logChannel = await guild.channels.fetch(ticket.logChannelId).catch(() => null);
      if (!logChannel) throw new Error(`Log channel ${ticket.logChannelId} not found`);

      const owner = await interaction.client.users.fetch(ticket.ownerId).catch(() => null);
      const embed = new EmbedBuilder()
        .setColor(config.colors.left)
        .setTitle(ticket.number ? `Ticket #${formatNumber(ticket.number)} closed` : 'Ticket closed')
        .addFields(
          { name: 'Ticket', value: `#${channel.name}`, inline: true },
          { name: 'Type', value: `${ticket.type.emoji} ${ticket.type.label}`, inline: true },
          { name: 'Opened by', value: `<@${ticket.ownerId}>`, inline: true },
          { name: 'Closed by', value: `<@${interaction.user.id}>`, inline: true },
          { name: 'Opened', value: `<t:${Math.floor(channel.createdTimestamp / 1000)}:f>`, inline: true }
        )
        .setTimestamp();

      let html = null;
      let fileName = null;
      if (config.ticketTranscripts) {
        const { messages: history, truncated } = await fetchAllMessages(channel, config.ticketMaxMessages);
        html = buildTranscriptHtml({
          guildName: guild.name,
          channelName: channel.name,
          openedBy: owner?.username ?? ticket.ownerId,
          messages: history,
          truncated,
          maxMessages: config.ticketMaxMessages,
        });
        fileName = `transcript-${channel.name}.html`;
        embed.addFields({ name: 'Messages', value: `${history.length}${truncated ? ' (newest only)' : ''}`, inline: true });
      }

      const file = () => new AttachmentBuilder(Buffer.from(html, 'utf8'), { name: fileName });
      await logChannel.send({
        embeds: [embed],
        files: html ? [file()] : [],
        allowedMentions: { parse: [] },
      });

      if (html && config.ticketDmTranscript && owner) {
        await owner.send({ content: messages.ticketClosedDm(guild.name), files: [file()] }).catch(() => {}); // DMs may be closed
      }

      await channel
        .send({ content: messages.ticketClosedNotice(interaction.user.id, config.ticketDeleteDelaySeconds), allowedMentions: { parse: [] } })
        .catch(() => {});
      await sleep(config.ticketDeleteDelaySeconds * 1000);
      await channel.delete(`Ticket closed by ${interaction.user.username}`);
      closing.delete(channel.id); // the channel is gone, so don't keep its id around
    } catch (error) {
      closing.delete(channel.id);
      logger.error('Could not close ticket:', error);
      await interaction.editReply({ content: messages.ticketCloseFailed, components: [] }).catch(() => {});
    }
  },
};
