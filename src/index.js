const path = require('node:path');
const { ShardingManager } = require('discord.js');
const config = require('./config');
const logger = require('./logger');
const { deployCommands } = require('./deploy');
const { loadCommands } = require('./handlers/commands');

config.requireToken();

async function start() {
  // Small bot / low-RAM host: one process, no sharding.
  if (!config.sharding) {
    await require('./bot').main();
    return;
  }

  if (config.autoDeploy) {
    try {
      await deployCommands(loadCommands());
    } catch (error) {
      logger.error('Command deploy failed (continuing anyway):', error);
    }
  }

  const manager = new ShardingManager(path.join(__dirname, 'bot.js'), {
    token: config.token,
    totalShards: config.shardCount, // "auto" asks Discord how many shards are needed
    respawn: true,
  });

  manager.on('shardCreate', (shard) => {
    logger.info(`Launching shard ${shard.id}`);
    shard.on('death', () => logger.warn(`Shard ${shard.id} died, respawning...`));
    shard.on('error', (error) => logger.error(`Shard ${shard.id} error:`, error));
  });

  const shutdown = (signal) => {
    logger.info(`${signal} received, stopping all shards...`);
    manager.shards.forEach((shard) => shard.kill());
    process.exit(0);
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  await manager.spawn({ timeout: 60_000 });
}

start().catch((error) => {
  logger.error('Fatal startup error:', error);
  process.exit(1);
});
