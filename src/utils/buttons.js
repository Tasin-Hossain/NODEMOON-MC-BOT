const { isHttpUrl } = require('./url');

const MAX_BUTTONS = 5;

// Turns the "Buttons" box of /post into [{ label, url }].
// One button per line:  Label | https://link     (a bare link also works, the label becomes "Open Link")
// Returns { buttons } or { error: 'too_many' } or { error: 'bad_line', line: <number> }.
function parseButtons(raw) {
  const lines = (raw ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length > MAX_BUTTONS) return { error: 'too_many' };

  const buttons = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const bar = line.indexOf('|');
    let label;
    let url;

    if (bar === -1) {
      label = 'Open Link';
      url = line;
    } else {
      label = line.slice(0, bar).trim();
      url = line.slice(bar + 1).trim();
    }

    if (!label || !isHttpUrl(url)) return { error: 'bad_line', line: i + 1 };
    buttons.push({ label: label.slice(0, 80), url });
  }

  return { buttons };
}

module.exports = { parseButtons, MAX_BUTTONS };
