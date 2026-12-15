const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const messages = require('../../constants/messages');
const { ephemeral } = require('../../utils/respond');
const { isTicketStaff, parseTicket } = require('../../utils/ticket');

// "Close Ticket" button inside a ticket. Asks for confirmation first (only the clicker sees it).
module.exports = {
  id: 'ticket:close',
  async execute(interaction) {
    const ticket = parseTicket(interaction.channel);
    if (!ticket) return interaction.reply(ephemeral(messages.ticketNotInTicket));

    const allowed = interaction.user.id === ticket.ownerId || isTicketStaff(interaction, ticket);
    if (!allowed) return interaction.reply(ephemeral(messages.ticketStaffOnly));

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('ticket:confirm').setLabel('Yes, close it').setStyle(ButtonStyle.Danger)
    );
    return interaction.reply({ ...ephemeral(messages.ticketCloseAsk), components: [row] });
  },
};
