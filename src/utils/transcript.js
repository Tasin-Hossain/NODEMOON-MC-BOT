// Builds a self-contained HTML transcript in memory. Nothing is written to disk or the database.

const esc = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const formatTime = (ms) => new Date(ms).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';

// Fetch the whole channel history (oldest first), capped so a huge ticket cannot eat the memory.
async function fetchAllMessages(channel, max) {
  const all = [];
  let before;
  while (all.length < max) {
    const batch = await channel.messages.fetch({ limit: 100, ...(before ? { before } : {}) });
    if (!batch.size) break;
    all.push(...batch.values());
    before = batch.last().id;
    if (batch.size < 100) break;
  }
  const truncated = all.length >= max;
  return { messages: all.slice(0, max).reverse(), truncated };
}

// Text inside Components V2 messages (like the bot's own "ticket opened" card).
function collectComponentText(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  const data = node.data ?? node;
  if (typeof data.content === 'string' && data.content) out.push(data.content);
  for (const key of ['components', 'accessory']) {
    const child = node[key] ?? data[key];
    if (Array.isArray(child)) child.forEach((c) => collectComponentText(c, out));
    else if (child) collectComponentText(child, out);
  }
  return out;
}

// Escapes first, then adds the small bit of Discord formatting that matters in a support chat.
function formatText(raw, message, guild) {
  const codes = [];
  const stash = (html) => `\u0000${codes.push(html) - 1}\u0000`;

  let text = esc(raw);
  text = text.replace(/```(?:[\w-]*\n)?([\s\S]*?)```/g, (_, body) => stash(`<code class="block">${body}</code>`));
  text = text.replace(/`([^`\n]+)`/g, (_, body) => stash(`<code>${body}</code>`));

  text = text
    .replace(/&lt;@!?(\d+)&gt;/g, (_, id) => `<span class="mention">@${esc(message.mentions?.users?.get(id)?.username ?? 'user')}</span>`)
    .replace(/&lt;@&amp;(\d+)&gt;/g, (_, id) => `<span class="mention">@${esc(message.mentions?.roles?.get(id)?.name ?? 'role')}</span>`)
    .replace(/&lt;#(\d+)&gt;/g, (_, id) => `<span class="mention">#${esc(guild?.channels?.cache?.get(id)?.name ?? 'channel')}</span>`)
    .replace(/https?:\/\/(?:(?!&gt;|&lt;|&quot;)\S)+/g, (url) => `<a href="${url}" rel="noopener noreferrer">${url}</a>`)
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_\n]+)__/g, '<u>$1</u>')
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');

  return text.replace(/\u0000(\d+)\u0000/g, (_, i) => codes[Number(i)]);
}

function renderMessage(message, guild) {
  const author = message.author;
  const parts = [];

  const body = [message.content, ...collectComponentText(message.components)].filter(Boolean).join('\n');
  if (body) parts.push(`<div class="text">${formatText(body, message, guild)}</div>`);

  for (const att of message.attachments?.values() ?? []) {
    parts.push(`<div class="att">📎 <a href="${esc(att.url)}" rel="noopener noreferrer">${esc(att.name ?? 'file')}</a></div>`);
  }
  for (const embed of message.embeds ?? []) {
    const lines = [embed.title && `<strong>${esc(embed.title)}</strong>`, embed.description && esc(embed.description)]
      .concat((embed.fields ?? []).map((f) => `<strong>${esc(f.name)}</strong> ${esc(f.value)}`))
      .filter(Boolean);
    if (lines.length) parts.push(`<div class="embed">${lines.join('<br>')}</div>`);
  }
  for (const sticker of message.stickers?.values() ?? []) {
    parts.push(`<div class="att">🏷️ Sticker: ${esc(sticker.name)}</div>`);
  }
  if (!parts.length) parts.push('<div class="text muted">(no text)</div>');

  const avatar = author?.displayAvatarURL?.({ extension: 'png', size: 64 });
  return `<div class="msg">
  ${avatar ? `<img class="avatar" src="${esc(avatar)}" alt="" width="40" height="40" loading="lazy">` : '<div class="avatar"></div>'}
  <div class="main">
    <div class="head"><span class="name">${esc(author?.username ?? 'Unknown')}</span>${author?.bot ? '<span class="tag">BOT</span>' : ''}<span class="time">${formatTime(message.createdTimestamp)}</span></div>
    ${parts.join('\n    ')}
  </div>
</div>`;
}

function buildTranscriptHtml({ guildName, channelName, openedBy, messages, truncated, maxMessages }) {
  const rows = messages.map((m) => renderMessage(m, m.guild)).join('\n');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Transcript - ${esc(channelName)}</title>
<style>
  :root { --bg:#ffffff; --fg:#1f2328; --muted:#6b7280; --card:#f3f4f6; --accent:#5865f2; --line:#e5e7eb; color-scheme: light dark; }
  @media (prefers-color-scheme: dark) { :root { --bg:#1e1f22; --fg:#dbdee1; --muted:#949ba4; --card:#2b2d31; --line:#3a3c41; } }
  body { margin:0; background:var(--bg); color:var(--fg); font:15px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
  header { padding:20px 24px; border-bottom:1px solid var(--line); background:var(--card); }
  header h1 { margin:0 0 4px; font-size:20px; }
  header p { margin:0; color:var(--muted); font-size:13px; }
  main { max-width:860px; margin:0 auto; padding:16px 24px 48px; }
  .notice { background:var(--card); border-left:3px solid var(--accent); padding:8px 12px; margin:12px 0; font-size:13px; color:var(--muted); }
  .msg { display:flex; gap:12px; padding:8px 0; }
  .avatar { width:40px; height:40px; border-radius:50%; background:var(--card); flex:none; }
  .main { min-width:0; flex:1; }
  .head { display:flex; gap:8px; align-items:baseline; flex-wrap:wrap; }
  .name { font-weight:600; }
  .time { color:var(--muted); font-size:12px; }
  .tag { background:var(--accent); color:#fff; font-size:10px; padding:1px 5px; border-radius:4px; }
  .text { white-space:pre-wrap; overflow-wrap:anywhere; }
  .muted { color:var(--muted); }
  .mention { background:rgba(88,101,242,.2); color:var(--accent); border-radius:3px; padding:0 2px; }
  .embed, .att { background:var(--card); border-left:3px solid var(--accent); padding:6px 10px; margin-top:4px; border-radius:4px; overflow-wrap:anywhere; }
  a { color:var(--accent); }
  code { background:var(--card); padding:1px 4px; border-radius:3px; font-family:ui-monospace, Menlo, Consolas, monospace; font-size:13px; }
  code.block { display:block; padding:8px 10px; margin:4px 0; white-space:pre-wrap; overflow-x:auto; }
</style>
</head>
<body>
<header>
  <h1>#${esc(channelName)}</h1>
  <p>${esc(guildName)} · opened by ${esc(openedBy)} · ${messages.length} message${messages.length === 1 ? '' : 's'}</p>
</header>
<main>
${truncated ? `<div class="notice">This ticket is very long. Only the newest ${maxMessages} messages are included.</div>` : ''}
<div class="notice">Attachment links can stop working after the ticket channel is deleted.</div>
${rows}
</main>
</body>
</html>
`;
}

module.exports = { fetchAllMessages, buildTranscriptHtml, formatText, esc };
