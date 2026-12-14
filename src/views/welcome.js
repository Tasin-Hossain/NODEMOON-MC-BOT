const { ContainerBuilder, MessageFlags, TextDisplayBuilder } = require('discord.js');
const config = require('../config');
const { clip, unescapeNewlines } = require('../utils/text');

const DEFAULT_MESSAGE = 'Welcome to **{server}**, {user}! 🎉\nYou are member #{count}. Enjoy your stay!';

// Placeholders an admin can use in a custom message.
const PLACEHOLDERS = ['{user}', '{username}', '{server}', '{count}'];

// Replaces the placeholders. Uses a function replacer so "$" in names is never special.
function fillPlaceholders(template, { member, guild }) {
  const values = {
    '{user}': `<@${member.id}>`,
    '{username}': member.user?.username ?? 'member',
    '{server}': guild.name,
    '{count}': String(guild.memberCount ?? ''),
  };
  return template.replace(/\{(user|username|server|count)\}/g, (m) => values[m]);
}

function buildWelcome({ message, member, guild }) {
  const text = fillPlaceholders(message || DEFAULT_MESSAGE, { member, guild });
  const container = new ContainerBuilder().addTextDisplayComponents(
    new TextDisplayBuilder().setContent(clip(text, config.maxMessageText))
  );
  // The client blocks all pings by default. Allow only the member who just joined.
  return {
    components: [container],
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { users: [member.id] },
  };
}

module.exports = { buildWelcome, fillPlaceholders, unescapeNewlines, DEFAULT_MESSAGE, PLACEHOLDERS };
