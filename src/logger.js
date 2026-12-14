const config = require('./config');

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
const min = LEVELS[config.logLevel] ?? LEVELS.info;

// ShardingManager sets SHARDS for each child process.
const shardTag = process.env.SHARDS ? ` [shard ${process.env.SHARDS}]` : '';

function write(level, args) {
  if (LEVELS[level] < min) return;
  const stream = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log;
  stream(`[${new Date().toISOString()}] [${level.toUpperCase()}]${shardTag}`, ...args);
}

module.exports = {
  debug: (...args) => write('debug', args),
  info: (...args) => write('info', args),
  warn: (...args) => write('warn', args),
  error: (...args) => write('error', args),
};
