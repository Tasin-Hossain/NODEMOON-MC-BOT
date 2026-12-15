const { ActionRowBuilder, StringSelectMenuBuilder } = require('discord.js');
const messages = require('../../constants/messages');
const { ephemeral } = require('../../utils/respond');
const { TICKET_TYPES, findOpenTicket, parsePanelId } = require('../../utils/ticket');

// "Open Ticket" button on the panel: ticket:open:<roleId>:<categoryId|0>:<logChannelId>
// Step 1 of 2: ask what kind of help is needed (only the clicker sees this).
module.exports = {
  id: 'ticket:open',
  async execute(interaction) {
    const config = parsePanelId(interaction.customId);
    if (!config) return interaction.reply(ephemeral(messages.ticketBadConfig));

    const existing = findOpenTicket(interaction.guild, interaction.user.id);
    if (existing) return interaction.reply(ephemeral(messages.ticketAlready(existing.id)));

    const menu = new StringSelectMenuBuilder()
      .setCustomId(interaction.customId.replace('ticket:open', 'ticket:type'))
      .setPlaceholder('Choose a ticket type')
      .addOptions(
        Object.entries(TICKET_TYPES).map(([value, t]) => ({
          label: t.label,
          value,
          description: t.description,
          emoji: t.emoji,
        }))
      );

    return interaction.reply({
      ...ephemeral(messages.ticketChooseType),
      components: [new ActionRowBuilder().addComponents(menu)],
    });
  },
};
