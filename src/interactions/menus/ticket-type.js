const { ActionRowBuilder, ModalBuilder, TextInputBuilder, TextInputStyle } = require('discord.js');
const messages = require('../../constants/messages');
const { ephemeral } = require('../../utils/respond');
const { TICKET_TYPES, findOpenTicket, parsePanelId } = require('../../utils/ticket');

// Choice from the ticket type menu (ticket:type:<roleId>:<categoryId|0>:<logChannelId>).
// Step 2 of 2: show the form. The chosen type travels in the modal's customId (nothing is stored).
module.exports = {
  id: 'ticket:type',
  async execute(interaction) {
    const config = parsePanelId(interaction.customId);
    const code = interaction.values?.[0];
    const type = TICKET_TYPES[code];
    if (!config || !type) return interaction.reply(ephemeral(messages.ticketBadConfig));

    const existing = findOpenTicket(interaction.guild, interaction.user.id);
    if (existing) return interaction.reply(ephemeral(messages.ticketAlready(existing.id)));

    const modal = new ModalBuilder()
      .setCustomId(`${interaction.customId.replace('ticket:type', 'ticket:submit')}:${code}`)
      .setTitle(type.label)
      .addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('reason')
            .setLabel(type.question.slice(0, 45))
            .setStyle(TextInputStyle.Paragraph)
            .setMinLength(5)
            .setMaxLength(1000)
            .setRequired(true)
        )
      );

    return interaction.showModal(modal);
  },
};
