const { ChannelType, MessageFlags, PermissionFlagsBits } = require('discord.js');
const logger = require('../../logger');
const messages = require('../../constants/messages');
const cooldown = require('../../utils/cooldown');
const { ephemeral } = require('../../utils/respond');
const { buildTicketOpened } = require('../../views/ticket');
const {
  OVERWRITE_ALLOW,
  TICKET_TYPES,
  buildTopic,
  findOpenTicket,
  nextTicketNumber,
  parsePanelId,
  ticketChannelName,
  withLock,
} = require('../../utils/ticket');

// Form from the "Open Ticket" button (ticket:open). Creates the private channel.
module.exports = {
  id: 'ticket:submit',
  async execute(interaction) {
    const config = parsePanelId(interaction.customId);
    if (!config) return interaction.reply(ephemeral(messages.ticketBadConfig));

    const type = TICKET_TYPES[interaction.customId.split(':')[5]] ?? TICKET_TYPES.o;

    const existing = findOpenTicket(interaction.guild, interaction.user.id);
    if (existing) return interaction.reply(ephemeral(messages.ticketAlready(existing.id)));

    const wait = cooldown.check(`ticket:${interaction.user.id}`, 10);
    if (wait) return interaction.reply(ephemeral(messages.cooldown(wait)));

    const reason = interaction.fields.getTextInputValue('reason').trim();
    if (!reason) return interaction.reply(ephemeral('Please tell us what you need help with.'));

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const { guild, user } = interaction;
    const role = await guild.roles.fetch(config.roleId).catch(() => null);
    if (!role) return interaction.editReply(messages.ticketRoleGone);

    const logChannel = await guild.channels.fetch(config.logChannelId).catch(() => null);
    if (!logChannel) return interaction.editReply(messages.ticketLogGone);

    let parent = null;
    if (config.categoryId) {
      parent = await guild.channels.fetch(config.categoryId).catch(() => null);
      if (!parent || parent.type !== ChannelType.GuildCategory) return interaction.editReply(messages.ticketCategoryGone);
    }

    let channel;
    try {
      let number;
      channel = await withLock(guild.id, async () => {
        number = await nextTicketNumber(guild, logChannel, interaction.client.user.id);
        return guild.channels.create({
          name: ticketChannelName(user.username, type, number),
          type: ChannelType.GuildText,
          parent: parent?.id,
          topic: buildTopic({ username: user.username, ownerId: user.id, roleId: role.id, logChannelId: logChannel.id, type, number }),
          reason: `${type.label} ticket #${number} opened by ${user.username}`,
          permissionOverwrites: [
            { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
            { id: user.id, allow: OVERWRITE_ALLOW },
            { id: role.id, allow: OVERWRITE_ALLOW },
            { id: guild.members.me.id, allow: [...OVERWRITE_ALLOW, PermissionFlagsBits.ManageChannels] },
          ],
        });
      });
      await channel.send(buildTicketOpened({ ownerId: user.id, roleId: role.id, reason, type, number }));
    } catch (error) {
      logger.error('Could not create ticket:', error);
      if (channel) await channel.delete('Ticket setup failed').catch(() => {});
      return interaction.editReply(messages.ticketCreateFailed);
    }

    return interaction.editReply(messages.ticketCreated(channel.id));
  },
};
