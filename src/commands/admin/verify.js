const {
  EmbedBuilder,
  MessageFlags,
  PermissionFlagsBits,
  RESTJSONErrorCodes,
  SlashCommandBuilder,
} = require('discord.js');
const config = require('../../config');
const db = require('../../database');
const logger = require('../../logger');
const messages = require('../../constants/messages');
const { ephemeral } = require('../../utils/respond');
const { memberHasRole } = require('../../utils/members');
const { clip } = require('../../utils/text');

const MAX_ROWS = 10;

const STATUS_LABELS = {
  pending: '⏳ Pending',
  approved: '✅ Approved',
  denied: '❌ Denied',
  left: '🚪 Closed (user left)',
  revoked: '🚫 Revoked',
};

const unix = (ms) => Math.floor(ms / 1000);
const time = (ms) => `<t:${unix(ms)}:R>`;

// One request as a short block of text.
function formatRequest(v, { showUser }) {
  const head = [`**#${v.id}** ${STATUS_LABELS[v.status] ?? v.status}`];
  if (showUser) head.push(`<@${v.userId}>`);

  const lines = [
    head.join(' • '),
    `Order \`${v.orderId}\` • Name \`${v.username}\` • Sent ${time(v.createdAt)}`,
  ];
  if (v.reviewerId && v.reviewedAt) {
    lines.push(`Reviewed by <@${v.reviewerId}> ${time(v.reviewedAt)}`);
  }
  if (v.status === 'revoked' && v.revokedBy) {
    const why = v.revokeReason ? ` — ${clip(v.revokeReason, 120)}` : '';
    lines.push(`Revoked by <@${v.revokedBy}> ${time(v.revokedAt)}${why}`);
  }
  return lines.join('\n');
}

const embedReply = (embed) => ({ embeds: [embed], flags: MessageFlags.Ephemeral });

async function lookup(interaction) {
  const user = interaction.options.getUser('user');
  const orderId = interaction.options.getString('order_id')?.trim();

  if (!user && !orderId) return interaction.reply(ephemeral(messages.lookupNeedOne));
  if (user && orderId) return interaction.reply(ephemeral(messages.lookupBoth));

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  // ---- by order ID: who used this order? ----
  if (orderId) {
    const rows = db.findVerificationsByOrder(interaction.guildId, orderId, MAX_ROWS);
    if (!rows.length) return interaction.editReply(messages.lookupNoOrder(orderId.replace(/`/g, "'")));

    const accounts = new Set(rows.filter((r) => r.status !== 'denied').map((r) => r.userId));
    const warning = accounts.size > 1 ? `${messages.lookupOrderReused(accounts.size)}\n\n` : '';

    const embed = new EmbedBuilder()
      .setColor(accounts.size > 1 ? config.colors.denied : config.colors.pending)
      .setTitle('Order lookup')
      .setDescription(clip(warning + rows.map((r) => formatRequest(r, { showUser: true })).join('\n\n'), 4000))
      .setFooter({ text: `Showing up to ${MAX_ROWS} newest requests` });
    return interaction.editReply({ embeds: [embed] });
  }

  // ---- by user: full history ----
  const rows = db.listVerificationsByUser(interaction.guildId, user.id, MAX_ROWS);
  if (!rows.length) return interaction.editReply(messages.lookupNoUser(user.id));

  const settings = db.getSettings(interaction.guildId);
  let inServer = true;
  let hasRole = false;
  try {
    const member = await interaction.guild.members.fetch(user.id);
    hasRole = settings?.customerRoleId ? memberHasRole(member, settings.customerRoleId) : false;
  } catch (error) {
    if (error.code !== RESTJSONErrorCodes.UnknownMember) throw error;
    inServer = false;
  }

  const summary =
    `${user} (${user.username})\n` +
    `**In server:** ${inServer ? 'yes' : 'no'} • **Customer role:** ${hasRole ? 'yes' : 'no'}`;

  const embed = new EmbedBuilder()
    .setColor(config.colors.pending)
    .setTitle('Verification history')
    .setThumbnail(user.displayAvatarURL())
    .setDescription(clip(`${summary}\n\n${rows.map((r) => formatRequest(r, { showUser: false })).join('\n\n')}`, 4000))
    .setFooter({ text: `Showing up to ${MAX_ROWS} newest requests` });
  return interaction.editReply({ embeds: [embed] });
}

async function revoke(interaction) {
  const user = interaction.options.getUser('user', true);
  const reason = interaction.options.getString('reason')?.trim() || null;
  const notify = interaction.options.getBoolean('notify_user') ?? false;

  const settings = db.getSettings(interaction.guildId);
  if (!settings?.customerRoleId) return interaction.reply(ephemeral(messages.notConfigured));

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  // The user may have left the server. Then there is no role to remove, but records can still be revoked.
  let member = null;
  try {
    member = await interaction.guild.members.fetch(user.id);
  } catch (error) {
    if (error.code !== RESTJSONErrorCodes.UnknownMember) throw error;
  }

  const hadRole = member ? memberHasRole(member, settings.customerRoleId) : false;

  if (hadRole) {
    try {
      await member.roles.remove(
        settings.customerRoleId,
        `Verification revoked by ${interaction.user.username}${reason ? `: ${clip(reason, 100)}` : ''}`
      );
    } catch (error) {
      if (error.code === RESTJSONErrorCodes.MissingPermissions) {
        return interaction.editReply(messages.roleHierarchy);
      }
      throw error;
    }
  }

  const records = db.revokeVerifications(interaction.guildId, user.id, {
    revokedBy: interaction.user.id,
    reason,
  });

  if (!hadRole && records === 0) {
    return interaction.editReply(messages.revokeNothing(user.id));
  }

  await interaction.editReply(messages.revoked(user.id, settings.customerRoleId, records));

  // Leave a trail for the other staff members (best effort).
  if (settings.logChannelId) {
    try {
      const channel = await interaction.client.channels.fetch(settings.logChannelId);
      const embed = new EmbedBuilder()
        .setColor(config.colors.denied)
        .setTitle('Verification revoked')
        .setThumbnail(user.displayAvatarURL())
        .addFields(
          { name: 'Discord user', value: `${user} (${user.username})`, inline: true },
          { name: 'Revoked by', value: `<@${interaction.user.id}>`, inline: true },
          { name: 'Reason', value: reason ? clip(reason, 200) : '`not given`', inline: false }
        )
        .setTimestamp();
      await channel.send({ embeds: [embed] });
    } catch (error) {
      logger.warn('Could not write the revoke log:', error.message);
    }
  }

  if (notify) {
    try {
      await user.send(messages.revokedDm(interaction.guild.name, reason));
    } catch {
      // DMs closed, ignore.
    }
  }
}

module.exports = {
  cooldown: 3,
  data: new SlashCommandBuilder()
    .setName('verify')
    .setDescription('Staff tools for purchase verification')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .addSubcommand((s) =>
      s
        .setName('lookup')
        .setDescription('See the verification history of a user, or who used an order ID')
        .addUserOption((o) => o.setName('user').setDescription('Show this user’s verification history'))
        .addStringOption((o) =>
          o.setName('order_id').setDescription('Find every request that used this order / transaction ID').setMaxLength(100)
        )
    )
    .addSubcommand((s) =>
      s
        .setName('revoke')
        .setDescription('Take the customer role away (refund, chargeback, shared account...)')
        .addUserOption((o) => o.setName('user').setDescription('User to revoke').setRequired(true))
        .addStringOption((o) => o.setName('reason').setDescription('Why (saved in the log)').setMaxLength(200))
        .addBooleanOption((o) => o.setName('notify_user').setDescription('Send the user a DM (default: no)'))
    ),

  async execute(interaction) {
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageRoles)) {
      return interaction.reply(ephemeral(messages.noPermission));
    }
    const sub = interaction.options.getSubcommand();
    if (sub === 'lookup') return lookup(interaction);
    if (sub === 'revoke') return revoke(interaction);
  },
};
