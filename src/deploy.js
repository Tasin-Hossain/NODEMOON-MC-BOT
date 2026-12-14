const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { REST, Routes } = require('discord.js');
const config = require('./config');
const logger = require('./logger');

const HASH_FILE = path.join(path.dirname(config.dbPath === ':memory:' ? path.join(config.root, 'data', 'x') : config.dbPath), 'commands.hash');

// The application ID is the first part of the bot token, so no CLIENT_ID env var is needed.
function applicationIdFromToken(token) {
  return Buffer.from(token.split('.')[0], 'base64').toString('utf8');
}

function readHash() {
  try {
    return fs.readFileSync(HASH_FILE, 'utf8').trim();
  } catch {
    return null;
  }
}

function writeHash(hash) {
  try {
    fs.mkdirSync(path.dirname(HASH_FILE), { recursive: true });
    fs.writeFileSync(HASH_FILE, hash);
  } catch (error) {
    logger.warn('Could not save the commands hash:', error.message);
  }
}

// Registers slash commands. Skips the API call when nothing changed since the last deploy.
async function deployCommands(commands, { force = false } = {}) {
  const body = [...commands.values()].map((command) => command.data.toJSON());
  const target = config.devGuildId ? `guild:${config.devGuildId}` : 'global';
  const hash = crypto.createHash('sha1').update(JSON.stringify({ target, body })).digest('hex');

  if (!force && readHash() === hash) {
    logger.info(`Slash commands unchanged (${body.length}), skipping deploy.`);
    return false;
  }

  const rest = new REST({ version: '10' }).setToken(config.token);
  const appId = applicationIdFromToken(config.token);
  const route = config.devGuildId
    ? Routes.applicationGuildCommands(appId, config.devGuildId)
    : Routes.applicationCommands(appId);

  await rest.put(route, { body });
  writeHash(hash);
  logger.info(`Deployed ${body.length} slash commands (${target}).`);
  return true;
}

module.exports = { deployCommands };
