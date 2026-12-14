// In-memory per-key cooldowns. Returns the remaining seconds (0 = allowed, and the cooldown starts).
const cooldowns = new Map();

function check(key, seconds) {
  if (!seconds) return 0;
  const now = Date.now();
  const until = cooldowns.get(key);
  if (until && until > now) return Math.ceil((until - now) / 1000);
  cooldowns.set(key, now + seconds * 1000);
  return 0;
}

// Sweep expired entries so the map never grows forever.
setInterval(() => {
  const now = Date.now();
  for (const [key, until] of cooldowns) {
    if (until <= now) cooldowns.delete(key);
  }
}, 60_000).unref();

module.exports = { check };
