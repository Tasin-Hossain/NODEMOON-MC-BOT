const db = require('../database');
const logger = require('../logger');
const { finishGiveaway } = require('./giveaway');

const TICK_MS = 30_000;
const KEEP_FINISHED_MS = 30 * 24 * 60 * 60 * 1000; // delete finished giveaways after 30 days
const PURGE_EVERY_MS = 6 * 60 * 60 * 1000;

// One cheap indexed query every 30s. Giveaways live in the database, so a restart loses nothing.
function startGiveawayTimer(client) {
  let running = false;
  let lastPurge = 0;

  async function tick() {
    if (running) return;
    running = true;
    try {
      for (const giveaway of db.getDueGiveaways()) {
        if (!client.guilds.cache.has(giveaway.guildId)) continue; // belongs to another shard
        try {
          await finishGiveaway(client, giveaway);
        } catch (error) {
          logger.error(`Ending giveaway #${giveaway.id} failed:`, error);
        }
      }

      if (Date.now() - lastPurge > PURGE_EVERY_MS) {
        lastPurge = Date.now();
        const removed = db.purgeOldGiveaways(Date.now() - KEEP_FINISHED_MS);
        if (removed) logger.info(`Removed ${removed} old giveaway(s) from the database.`);
      }
    } catch (error) {
      logger.error('Giveaway timer failed:', error);
    } finally {
      running = false;
    }
  }

  tick(); // catch up on giveaways that ended while the bot was offline
  return setInterval(tick, TICK_MS).unref();
}

module.exports = { startGiveawayTimer };
