const { PermissionFlagsBits, SlashCommandBuilder } = require('discord.js');
const db = require('../../database');
const { ephemeral } = require('../../utils/respond');

function describe(settings) {
  if (!settings) return 'Auto role is **not set up**. Use `/autorole set role:@Member`.';
  const state = settings.enabled ? '✅ on' : '⏸️ off';
  return `**Status:** ${state}\n**Role:** <@&${settings.roleId}>\nNew members get this role the moment they join.`;
}

module.exports = {
  cooldown: 3,
  data: new SlashCommandBuilder()
    .setName('autorole')
    .setDescription('Give a role to everyone who joins the server')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((s) =>
      s
        .setName('set')
        .setDescription('Choose the role new members get')
        .addRoleOption((o) => o.setName('role').setDescription('Role to give on join').setRequired(true))
    )
    .addSubcommand((s) => s.setName('show').setDescription('Show the current auto role'))
    .addSubcommand((s) => s.setName('on').setDescription('Turn auto role on'))
    .addSubcommand((s) => s.setName('off').setDescription('Turn auto role off')),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guildId;

    if (sub === 'set') {
      const role = interaction.options.getRole('role', true);
      const me = interaction.guild.members.me;

      if (role.id === guildId) return interaction.reply(ephemeral('You cannot use @everyone, pick a real role.'));
      if (role.managed) {
        return interaction.reply(ephemeral("That role is managed by a bot or integration, so I can't give it out."));
      }
      if (role.permissions?.has(PermissionFlagsBits.Administrator)) {
        return interaction.reply(ephemeral("That role has **Administrator**. I won't give it to every new member."));
      }
      if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) {
        return interaction.reply(ephemeral('I need the **Manage Roles** permission first.'));
      }
      if (role.position >= me.roles.highest.position) {
        return interaction.reply(
          ephemeral("That role is above (or equal to) mine. In Server Settings → Roles, drag **my role above** it, then try again.")
        );
      }

      const saved = db.saveAutorole({ guildId, roleId: role.id });
      return interaction.reply({ ...ephemeral(`Saved ✅\n${describe(saved)}`), allowedMentions: { parse: [] } });
    }

    const settings = db.getAutorole(guildId);
    if (sub === 'show' || !settings) {
      return interaction.reply({ ...ephemeral(describe(settings)), allowedMentions: { parse: [] } });
    }

    db.setAutoroleEnabled(guildId, sub === 'on');
    return interaction.reply(ephemeral(`Auto role is now **${sub}**.`));
  },
};