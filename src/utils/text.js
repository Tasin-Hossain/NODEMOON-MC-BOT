// Cut text to a maximum length and add an ellipsis when it was shortened.
function clip(text, max) {
  if (typeof text !== 'string') return '';
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1))}…`;
}

// Slash command options cannot contain real new lines, so admins type "\n".
function unescapeNewlines(text) {
  return text.replace(/\\n/g, '\n');
}

module.exports = { clip, unescapeNewlines };
