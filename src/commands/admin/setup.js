const { ChannelType, PermissionFlagsBits, SlashCommandBuilder } = require('discord.js');
const db = require('../../database');
const { ephemeral } = require('../../utils/respond');

function describe(settings) {
  const role = settings?.customerRoleId ? `<@&${settings.customerRoleId}>` : '`not set`';
  const channel = settings?.logChannelId ? `<#${settings.logChannelId}>` : '`not set`';
  return `**Customer role:** ${role}\n**Staff log channel:** ${channel}`;
}

module.exports = {
  cooldown: 3,
  data: new SlashCommandBuilder()
    .setName('setup')
    .setDescription('Configure verification for this server (run without options to see the current setup)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addRoleOption((o) => o.setName('customer_role').setDescription('Role given after a purchase is verified'))
    .addChannelOption((o) =>
      o
        .setName('log_channel')
        .setDescription('Staff channel where verification requests arrive')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
    ),

  async execute(interaction) {
    const role = interaction.options.getRole('customer_role');
    const channel = interaction.options.getChannel('log_channel');

    if (!role && !channel) {
      const current = db.getSettings(interaction.guildId);
      return interaction.reply(ephemeral(`Current setup:\n${describe(current)}`));
    }

    const me = interaction.guild.members.me;

    if (role) {
      if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) {
        return interaction.reply(ephemeral('I need the **Manage Roles** permission first.'));
      }
      if (role.managed || role.id === interaction.guildId) {
        return interaction.reply(ephemeral("That role can't be assigned. Pick a normal role."));
      }
      if (role.position >= me.roles.highest.position) {
        return interaction.reply(
          ephemeral('That role is above (or equal to) my highest role. Move my role higher in Server Settings → Roles.')
        );
      }
    }

    if (channel) {
      const perms = channel.permissionsFor(me);
      const needed = [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.EmbedLinks,
      ];
      if (!perms?.has(needed)) {
        return interaction.reply(
          ephemeral(`I need **View Channel**, **Send Messages** and **Embed Links** in <#${channel.id}>.`)
        );
      }
    }

    const saved = db.saveSettings({
      guildId: interaction.guildId,
      customerRoleId: role?.id ?? null,
      logChannelId: channel?.id ?? null,
    });

    return interaction.reply(ephemeral(`Saved ✅\n${describe(saved)}`));
  },
};
