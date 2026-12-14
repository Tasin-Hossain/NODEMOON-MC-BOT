const path = require('node:path');
const { walk } = require('./files');
const logger = require('../logger');

const EVENTS_DIR = path.join(__dirname, '..', 'events');

function loadEvents() {
  return walk(EVENTS_DIR)
    .map((file) => require(file))
    .filter((event) => {
      const valid = event?.name && typeof event.execute === 'function';
      if (!valid) logger.warn('Skipping an event file without "name" and "execute".');
      return valid;
    });
}

function registerEvents(client) {
  for (const event of loadEvents()) {
    const listener = (...args) => {
      Promise.resolve(event.execute(client, ...args)).catch((error) =>
        logger.error(`Event ${event.name} failed:`, error)
      );
    };
    if (event.once) client.once(event.name, listener);
    else client.on(event.name, listener);
  }
}

module.exports = { loadEvents, registerEvents };
