const { ChannelType, PermissionFlagsBits } = require('discord.js');
const { memberHasRole } = require('./members');

// Tickets are stateless: everything the bot needs to know lives in the ticket channel's topic,
// so nothing is stored in the database. Example topic:
//   Ticket for john • owner:123… • role:456… • log:789…
const TOPIC_RE = /owner:(\d{15,25}).*?role:(\d{15,25}).*?log:(\d{15,25})(?:.*?type:(\w+))?(?:.*?no:(\d+))?/;
const SNOWFLAKE_RE = /^\d{15,25}$/;

// What the person picks before the form. The one-letter code travels in the select/modal customId.
const TICKET_TYPES = {
  p: { key: 'product', label: 'Product Support', emoji: '📦', description: 'Problems with a product you bought', question: 'Which product, and what is the problem?' },
  d: { key: 'discord', label: 'Discord Support', emoji: '💬', description: 'Help with the Discord server', question: 'What do you need help with on the server?' },
  o: { key: 'other', label: 'Others', emoji: '❓', description: 'Anything else', question: 'What do you need help with?' },
};

function ticketTypeByKey(key) {
  return Object.values(TICKET_TYPES).find((t) => t.key === key) ?? TICKET_TYPES.o;
}

const OVERWRITE_ALLOW = [
  PermissionFlagsBits.ViewChannel,
  PermissionFlagsBits.SendMessages,
  PermissionFlagsBits.ReadMessageHistory,
  PermissionFlagsBits.AttachFiles,
  PermissionFlagsBits.EmbedLinks,
];

function buildTopic({ username, ownerId, roleId, logChannelId, type = TICKET_TYPES.o, number }) {
  return `Ticket for ${username} • owner:${ownerId} • role:${roleId} • log:${logChannelId} • type:${type.key} • no:${number ?? 0}`.slice(0, 1000);
}

// Returns { ownerId, roleId, logChannelId } for a ticket channel, or null for any other channel.
function parseTicket(channel) {
  if (!channel || channel.type !== ChannelType.GuildText || typeof channel.topic !== 'string') return null;
  const match = TOPIC_RE.exec(channel.topic);
  return match ? { ownerId: match[1], roleId: match[2], logChannelId: match[3], type: ticketTypeByKey(match[4]), number: Number(match[5] ?? 0) } : null;
}

// The panel button carries its settings in the customId: ticket:open:<roleId>:<categoryId|0>:<logChannelId>
function parsePanelId(customId) {
  const [, , roleId, categoryId, logChannelId] = customId.split(':');
  if (!SNOWFLAKE_RE.test(roleId ?? '') || !SNOWFLAKE_RE.test(logChannelId ?? '')) return null;
  if (categoryId !== '0' && !SNOWFLAKE_RE.test(categoryId ?? '')) return null;
  return { roleId, categoryId: categoryId === '0' ? null : categoryId, logChannelId };
}

function isTicketStaff(interaction, ticket) {
  return (
    memberHasRole(interaction.member, ticket.roleId) ||
    Boolean(interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels))
  );
}

function findOpenTicket(guild, userId) {
  return guild.channels.cache.find((c) => parseTicket(c)?.ownerId === userId) ?? null;
}

const formatNumber = (n) => String(n).padStart(4, '0');

// ("John.Doe_99", product, 7) -> "product-0007-john-doe-99"
function ticketChannelName(username, type = TICKET_TYPES.o, number) {
  const clean = String(username).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);
  const prefix = type.key === 'other' ? 'ticket' : type.key;
  return [prefix, number ? formatNumber(number) : null, clean || 'user'].filter(Boolean).join('-');
}

// No database: the next number is the highest one seen on the open tickets (channel topics) and on the
// most recent "Ticket #N closed" posts in the log channel, plus one.
async function nextTicketNumber(guild, logChannel, botId) {
  let highest = 0;
  for (const channel of guild.channels.cache.values()) highest = Math.max(highest, parseTicket(channel)?.number ?? 0);
  try {
    const recent = await logChannel.messages.fetch({ limit: 100 });
    for (const message of recent.values()) {
      if (message.author?.id !== botId) continue;
      const match = /^Ticket #(\d+) closed$/.exec(message.embeds?.[0]?.title ?? '');
      if (match) highest = Math.max(highest, Number(match[1]));
    }
  } catch {
    // no access to the log history: the open tickets alone decide
  }
  return highest + 1;
}

// Opening two tickets at the same moment must not hand out the same number.
const locks = new Map();
function withLock(key, fn) {
  const run = (locks.get(key) ?? Promise.resolve()).catch(() => {}).then(fn);
  locks.set(key, run);
  run.finally(() => locks.get(key) === run && locks.delete(key)).catch(() => {});
  return run;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

module.exports = {
  TICKET_TYPES,
  ticketTypeByKey,
  OVERWRITE_ALLOW,
  buildTopic,
  parseTicket,
  parsePanelId,
  isTicketStaff,
  findOpenTicket,
  ticketChannelName,
  formatNumber,
  nextTicketNumber,
  withLock,
  sleep,
};
