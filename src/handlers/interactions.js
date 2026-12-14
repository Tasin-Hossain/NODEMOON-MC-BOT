const path = require('node:path');
const { walk } = require('./files');
const logger = require('../logger');

const INTERACTIONS_DIR = path.join(__dirname, '..', 'interactions');

// Each module exports { id: 'verify:start' | ['a:b', 'a:c'], execute(interaction) }.
function loadInteractions() {
  const handlers = new Map();

  for (const file of walk(INTERACTIONS_DIR)) {
    const mod = require(file);
    const ids = [].concat(mod?.id ?? []);
    if (!ids.length || typeof mod.execute !== 'function') {
      logger.warn(`Skipping ${path.relative(INTERACTIONS_DIR, file)}: needs "id" and "execute".`);
      continue;
    }
    for (const id of ids) {
      if (handlers.has(id)) throw new Error(`Duplicate interaction id: ${id}`);
      handlers.set(id, mod);
    }
  }

  return handlers;
}

// customId looks like "verify:approve:42". The longest registered prefix wins.
function resolveInteraction(handlers, customId) {
  const parts = customId.split(':');
  for (let i = Math.min(parts.length, 3); i >= 1; i--) {
    const handler = handlers.get(parts.slice(0, i).join(':'));
    if (handler) return handler;
  }
  return null;
}

module.exports = { loadInteractions, resolveInteraction };
