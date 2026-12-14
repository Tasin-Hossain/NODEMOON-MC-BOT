const { PermissionFlagsBits } = require('discord.js');

// Picks the target channel (option or current one) and checks the bot can actually post there.
function resolveTargetChannel(interaction, optionName = 'channel') {
  const channel = interaction.options.getChannel(optionName) ?? interaction.channel;
  if (!channel || !channel.isTextBased()) return { error: true, channel };

  const me = interaction.guild.members.me;
  const perms = channel.permissionsFor(me);
  const ok = perms?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages]);
  return ok ? { channel } : { error: true, channel };
}

module.exports = { resolveTargetChannel };
