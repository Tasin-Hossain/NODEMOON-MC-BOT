const { ChannelType, PermissionFlagsBits, SlashCommandBuilder } = require('discord.js');
const messages = require('../../constants/messages');
const { buildTicketPanel } = require('../../views/ticket');
const { ephemeral } = require('../../utils/respond');
const { isHttpUrl } = require('../../utils/url');
const { unescapeNewlines } = require('../../utils/text');
const { resolveTargetChannel } = require('../../utils/channels');
const { OVERWRITE_ALLOW, parseTicket, isTicketStaff } = require('../../utils/ticket');

async function sendPanel(interaction) {
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    return interaction.reply(ephemeral(messages.ticketNeedManageGuild));
  }

  const role = interaction.options.getRole('support_role', true);
  const logChannel = interaction.options.getChannel('log_channel', true);
  const category = interaction.options.getChannel('category');
  const banner = interaction.options.getString('banner');
  const title = interaction.options.getString('title');
  const description = interaction.options.getString('description');

  if (banner && !isHttpUrl(banner)) return interaction.reply(ephemeral(messages.invalidUrl('banner')));

  const me = interaction.guild.members.me;
  if (!me.permissions.has(PermissionFlagsBits.ManageChannels)) {
    return interaction.reply(ephemeral(messages.ticketPanelNeedPerms));
  }
  const logPerms = logChannel.permissionsFor(me);
  if (!logPerms?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.AttachFiles, PermissionFlagsBits.ReadMessageHistory])) {
    return interaction.reply(ephemeral(`I need **View Channel**, **Send Messages**, **Attach Files** and **Read Message History** in <#${logChannel.id}>.`));
  }
  if (category && !category.permissionsFor(me)?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ManageChannels])) {
    return interaction.reply(ephemeral(messages.ticketCategoryPerms(category.id)));
  }

  const { channel, error } = resolveTargetChannel(interaction);
  if (error) return interaction.reply(ephemeral(messages.cannotSend(channel?.id ?? interaction.channelId)));

  await channel.send(
    buildTicketPanel({
      title,
      description: description ? unescapeNewlines(description) : null,
      banner,
      roleId: role.id,
      categoryId: category?.id ?? null,
      logChannelId: logChannel.id,
    })
  );
  return interaction.reply(ephemeral(messages.sent(channel.id)));
}

async function changeMember(interaction, add) {
  const ticket = parseTicket(interaction.channel);
  if (!ticket) return interaction.reply(ephemeral(messages.ticketNotInTicket));
  if (!isTicketStaff(interaction, ticket)) return interaction.reply(ephemeral(messages.ticketStaffOnly));

  const user = interaction.options.getUser('user', true);

  if (add) {
    await interaction.channel.permissionOverwrites.edit(user.id, Object.fromEntries(OVERWRITE_ALLOW.map((p) => [p, true])));
  } else {
    if (user.id === ticket.ownerId) return interaction.reply(ephemeral(messages.ticketCannotRemoveOwner));
    await interaction.channel.permissionOverwrites.delete(user.id);
  }
  return interaction.reply({ content: messages.ticketAddRemoveDone(user.id, add), allowedMentions: { parse: [] } });
}

module.exports = {
  cooldown: 3,
  data: new SlashCommandBuilder()
    .setName('ticket')
    .setDescription('Support tickets')
    .addSubcommand((s) =>
      s
        .setName('panel')
        .setDescription('Send the "Open a ticket" panel')
        .addRoleOption((o) => o.setName('support_role').setDescription('Role that can see and answer tickets').setRequired(true))
        .addChannelOption((o) =>
          o
            .setName('log_channel')
            .setDescription('Staff channel where closed-ticket transcripts are sent')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
            .setRequired(true)
        )
        .addChannelOption((o) =>
          o
            .setName('category')
            .setDescription('Category where new tickets are created (default: no category)')
            .addChannelTypes(ChannelType.GuildCategory)
        )
        .addStringOption((o) => o.setName('title').setDescription('Panel title (default: Support)').setMaxLength(100))
        .addStringOption((o) =>
          o.setName('description').setDescription('Panel text. Use \\n for a new line').setMaxLength(1000)
        )
        .addStringOption((o) => o.setName('banner').setDescription('Banner image URL'))
        .addChannelOption((o) =>
          o
            .setName('channel')
            .setDescription('Where to send the panel (default: this channel)')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        )
    )
    .addSubcommand((s) =>
      s
        .setName('add')
        .setDescription('Add someone to this ticket')
        .addUserOption((o) => o.setName('user').setDescription('User to add').setRequired(true))
    )
    .addSubcommand((s) =>
      s
        .setName('remove')
        .setDescription('Remove someone from this ticket')
        .addUserOption((o) => o.setName('user').setDescription('User to remove').setRequired(true))
    ),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    if (sub === 'panel') return sendPanel(interaction);
    return changeMember(interaction, sub === 'add');
  },
};
