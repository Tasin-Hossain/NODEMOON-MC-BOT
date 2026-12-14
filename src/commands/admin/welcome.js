const { ChannelType, PermissionFlagsBits, SlashCommandBuilder } = require('discord.js');
const db = require('../../database');
const { ephemeral } = require('../../utils/respond');
const { buildWelcome, unescapeNewlines, DEFAULT_MESSAGE, PLACEHOLDERS } = require('../../views/welcome');

const MAX_MESSAGE = 1500;

function describe(settings) {
  if (!settings) return 'Welcome messages are **not set up**. Use `/welcome set channel:#welcome`.';
  const state = settings.enabled ? '✅ on' : '⏸️ off';
  return (
    `**Status:** ${state}\n` +
    `**Channel:** <#${settings.channelId}>\n` +
    `**Message:**\n>>> ${settings.message || DEFAULT_MESSAGE}`
  );
}

module.exports = {
  cooldown: 3,
  data: new SlashCommandBuilder()
    .setName('welcome')
    .setDescription('Choose where new members are welcomed')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((s) =>
      s
        .setName('set')
        .setDescription('Set the welcome channel (and optionally the message)')
        .addChannelOption((o) =>
          o
            .setName('channel')
            .setDescription('Channel for welcome messages')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
            .setRequired(true)
        )
        .addStringOption((o) =>
          o
            .setName('message')
            .setDescription(`Custom text. Use ${PLACEHOLDERS.join(' ')} and \\n for a new line`)
            .setMaxLength(MAX_MESSAGE)
        )
    )
    .addSubcommand((s) => s.setName('show').setDescription('Show the current welcome setup'))
    .addSubcommand((s) => s.setName('test').setDescription('Send a test welcome message for you'))
    .addSubcommand((s) => s.setName('on').setDescription('Turn welcome messages on'))
    .addSubcommand((s) => s.setName('off').setDescription('Turn welcome messages off')),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guildId;

    if (sub === 'set') {
      const channel = interaction.options.getChannel('channel', true);
      const raw = interaction.options.getString('message');
      const message = raw ? unescapeNewlines(raw).trim() : null;

      const me = interaction.guild.members.me;
      const perms = channel.permissionsFor(me);
      if (!perms?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages])) {
        return interaction.reply(
          ephemeral(`I need **View Channel** and **Send Messages** in <#${channel.id}>.`)
        );
      }

      const saved = db.saveWelcome({ guildId, channelId: channel.id, message });
      return interaction.reply(ephemeral(`Saved ✅\n${describe(saved)}`));
    }

    const settings = db.getWelcome(guildId);

    if (sub === 'show') return interaction.reply(ephemeral(describe(settings)));

    if (!settings) return interaction.reply(ephemeral(describe(null)));

    if (sub === 'on' || sub === 'off') {
      db.setWelcomeEnabled(guildId, sub === 'on');
      return interaction.reply(ephemeral(`Welcome messages are now **${sub}**.`));
    }

    // test: send a sample welcome for the person running the command
    const channel = await interaction.guild.channels.fetch(settings.channelId).catch(() => null);
    const me = interaction.guild.members.me;
    if (!channel?.isTextBased()) {
      return interaction.reply(ephemeral('The saved welcome channel no longer exists. Run `/welcome set` again.'));
    }
    if (!channel.permissionsFor(me)?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages])) {
      return interaction.reply(
        ephemeral(`I need **View Channel** and **Send Messages** in <#${channel.id}>.`)
      );
    }

    const member = { id: interaction.user.id, user: interaction.user };
    await channel.send(buildWelcome({ message: settings.message, member, guild: interaction.guild }));
    return interaction.reply(ephemeral(`Test sent in <#${channel.id}> ✅`));
  },
};
