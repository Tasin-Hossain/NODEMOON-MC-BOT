const UNITS = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000, w: 604_800_000 };

// "30m", "2h", "1d12h", "1w" -> milliseconds. Returns null for anything else.
function parseDuration(input) {
  if (typeof input !== 'string') return null;
  const text = input.trim().toLowerCase();
  if (!/^(\s*\d{1,4}\s*[smhdw])+$/.test(text)) return null;

  let total = 0;
  for (const [, amount, unit] of text.matchAll(/(\d+)\s*([smhdw])/g)) {
    total += Number(amount) * UNITS[unit];
  }
  return total > 0 ? total : null;
}

module.exports = { parseDuration };
