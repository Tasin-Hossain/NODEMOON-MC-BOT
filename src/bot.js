const { Client, GatewayIntentBits, Options } = require('discord.js');
const config = require('./config');
const db = require('./database');
const logger = require('./logger');
const { deployCommands } = require('./deploy');
const { loadCommands } = require('./handlers/commands');
const { loadInteractions } = require('./handlers/interactions');
const { registerEvents } = require('./handlers/events');

function createClient() {
  const intents = [GatewayIntentBits.Guilds];
  if (config.welcomeEnabled || config.autoRoleEnabled) intents.push(GatewayIntentBits.GuildMembers);
  if (config.ticketTranscripts) intents.push(GatewayIntentBits.MessageContent);

  return new Client({
    // Slash commands, buttons and modals need only Guilds. Welcome messages also need the
    // privileged GuildMembers intent (turn it on in the Developer Portal, or set WELCOME_MESSAGES=false).
    // Ticket transcripts need the privileged MessageContent intent (or set TICKET_TRANSCRIPTS=false).
    intents,
    // Never ping anyone by accident (role mentions in panels still display fine).
    allowedMentions: { parse: [], repliedUser: false },
    // Keep memory low: this bot doesn't need message or reaction caches.
    makeCache: Options.cacheWithLimits({
      ...Options.DefaultMakeCacheSettings,
      MessageManager: 0,
      ReactionManager: 0,
      ReactionUserManager: 0,
      PresenceManager: 0,
      ThreadManager: 0,
      GuildMemberManager: 100,
    }),
  });
}

async function main() {
  config.requireToken();

  db.init();

  const client = createClient();
  client.commands = loadCommands();
  client.interactions = loadInteractions();
  registerEvents(client);

  // Under the ShardingManager, index.js deploys once for everyone.
  if (config.autoDeploy && !process.env.SHARDING_MANAGER) {
    try {
      await deployCommands(client.commands);
    } catch (error) {
      logger.error('Command deploy failed (continuing anyway):', error);
    }
  }

  let stopping = false;
  const shutdown = async (signal) => {
    if (stopping) return;
    stopping = true;
    logger.info(`${signal} received, shutting down...`);
    try {
      await client.destroy();
      db.close();
    } finally {
      process.exit(0);
    }
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  process.on('unhandledRejection', (reason) => logger.error('Unhandled rejection:', reason));
  process.on('uncaughtException', (error) => logger.error('Uncaught exception:', error));

  await client.login(config.token);
  return client;
}

module.exports = { main, createClient };

// Started directly (single process) or as a shard child process.
if (require.main === module) {
  main().catch((error) => {
    logger.error('Fatal startup error:', error);
    process.exit(1);
  });
}
