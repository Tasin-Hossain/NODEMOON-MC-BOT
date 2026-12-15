const path = require('node:path');
require('dotenv').config();

const root = path.resolve(__dirname, '..');

function parseShardCount(value) {
  if (!value || value === 'auto') return 'auto';
  const n = Number.parseInt(value, 10);
  return Number.isInteger(n) && n > 0 ? n : 'auto';
}

const config = {
  root,
  token: process.env.DISCORD_TOKEN,
  devGuildId: process.env.GUILD_ID || null,
  autoDeploy: process.env.AUTO_DEPLOY !== 'false',
  sharding: process.env.SHARDING !== 'false',
  shardCount: parseShardCount(process.env.SHARD_COUNT),
  dbPath: process.env.DB_PATH || path.join(root, 'data', 'bot.db'),
  // Welcome messages need the privileged "Server Members" intent (Developer Portal -> Bot).
  welcomeEnabled: process.env.WELCOME_MESSAGES !== 'false',
  logLevel: process.env.LOG_LEVEL || 'info',
  // Tickets keep NOTHING in the database. A transcript is built in memory when a ticket closes,
  // sent to the staff log channel (and the ticket owner), and then the ticket channel is deleted.
  // Reading what people wrote needs the privileged "Message Content" intent (Developer Portal -> Bot).
  ticketTranscripts: process.env.TICKET_TRANSCRIPTS !== 'false',
  ticketDmTranscript: process.env.TICKET_DM_TRANSCRIPT !== 'false',
  ticketMaxMessages: 2000,
  ticketDeleteDelaySeconds: 5,
    autoRoleEnabled: process.env.AUTO_ROLE !== 'false',
  colors: {
    pending: 0x5865f2,
    approved: 0x57f287,
    denied: 0xed4245,
    left: 0x99aab5,
  },
  // Discord limit: all text display components in one message share 4000 characters.
  maxMessageText: 3800,
};

config.requireToken = function requireToken() {
  if (!config.token) {
    console.error('DISCORD_TOKEN missing. Copy .env.example to .env and fill it in.');
    process.exit(1);
  }
};

module.exports = config;
