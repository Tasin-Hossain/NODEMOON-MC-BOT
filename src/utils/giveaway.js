const db = require('../database');
const logger = require('../logger');
const { shuffle } = require('./random');
const { buildGiveaway } = require('../views/giveaway');

// Picks winners from the entries. Users who left the server are skipped.
// Fetch attempts are capped so a giveaway full of people who left can't hammer the API.
async function pickWinners(guild, giveaway, { exclude = [] } = {}) {
  const skip = new Set(exclude);
  const pool = shuffle(db.listGiveawayEntries(giveaway.id).filter((id) => !skip.has(id)));
  const winners = [];
  let attempts = 0;
  const maxAttempts = giveaway.winners * 5 + 10;

  for (const userId of pool) {
    if (winners.length >= giveaway.winners || attempts >= maxAttempts) break;
    attempts++;
    const member = guild.members.cache.get(userId) ?? (await guild.members.fetch(userId).catch(() => null));
    if (member) winners.push(userId);
  }
  return winners;
}

async function updateCard(channel, giveaway) {
  if (!giveaway.messageId) return;
  try {
    const message = await channel.messages.fetch(giveaway.messageId);
    await message.edit(buildGiveaway({ giveaway, entries: db.countGiveawayEntries(giveaway.id) }));
  } catch (error) {
    logger.warn(`Could not update giveaway #${giveaway.id} message: ${error.message}`);
  }
}

async function announce(channel, giveaway, winnerIds, { reroll = false } = {}) {
  const text = winnerIds.length
    ? `🎉 ${reroll ? 'New winner' : 'Congratulations'}${winnerIds.length > 1 ? 's' : ''}: ${winnerIds
        .map((id) => `<@${id}>`)
        .join(', ')}! You won **${giveaway.prize}**!`
    : `No valid entries for **${giveaway.prize}**, so there is no winner.`;

  const payload = { content: text, allowedMentions: { users: winnerIds } };
  if (giveaway.messageId) payload.reply = { messageReference: giveaway.messageId, failIfNotExists: false };
  await channel.send(payload);
}

// Ends an active giveaway: picks winners, saves them, edits the card, announces. Safe to call twice.
async function finishGiveaway(client, giveaway) {
  const guild = client.guilds.cache.get(giveaway.guildId);
  if (!guild) return false; // another shard owns this server

  const winnerIds = await pickWinners(guild, giveaway);
  if (!db.finishGiveaway(giveaway.id, winnerIds)) return false; // someone else ended it first

  const ended = db.getGiveaway(giveaway.id);
  const channel = await client.channels.fetch(giveaway.channelId).catch(() => null);
  if (!channel?.isTextBased()) {
    logger.warn(`Giveaway #${giveaway.id}: channel is gone, winners saved but not announced.`);
    return true;
  }

  await updateCard(channel, ended);
  try {
    await announce(channel, ended, winnerIds);
  } catch (error) {
    logger.warn(`Giveaway #${giveaway.id}: announcement failed: ${error.message}`);
  }
  return true;
}

// Picks new winners for an ended giveaway (the old winners can't win again).
async function rerollGiveaway(client, giveaway) {
  const guild = client.guilds.cache.get(giveaway.guildId);
  if (!guild) return null;

  const winnerIds = await pickWinners(guild, giveaway, { exclude: giveaway.winnerIds });
  if (!winnerIds.length) return [];

  db.setGiveawayWinners(giveaway.id, winnerIds);
  const updated = db.getGiveaway(giveaway.id);
  const channel = await client.channels.fetch(giveaway.channelId).catch(() => null);
  if (channel?.isTextBased()) {
    await updateCard(channel, updated);
    try {
      await announce(channel, updated, winnerIds, { reroll: true });
    } catch (error) {
      logger.warn(`Giveaway #${giveaway.id}: reroll announcement failed: ${error.message}`);
    }
  }
  return winnerIds;
}

module.exports = { finishGiveaway, rerollGiveaway, pickWinners };
