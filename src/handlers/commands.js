const path = require('node:path');
const { Collection } = require('discord.js');
const { walk } = require('./files');
const logger = require('../logger');

const COMMANDS_DIR = path.join(__dirname, '..', 'commands');

function loadCommands() {
  const commands = new Collection();

  for (const file of walk(COMMANDS_DIR)) {
    const command = require(file);
    if (!command?.data?.name || typeof command.execute !== 'function') {
      logger.warn(`Skipping ${path.relative(COMMANDS_DIR, file)}: needs "data" and "execute".`);
      continue;
    }
    if (commands.has(command.data.name)) {
      throw new Error(`Duplicate command name: ${command.data.name}`);
    }
    commands.set(command.data.name, command);
  }

  return commands;
}

module.exports = { loadCommands };
