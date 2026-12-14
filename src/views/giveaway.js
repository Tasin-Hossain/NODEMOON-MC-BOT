const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  TextDisplayBuilder,
} = require('discord.js');
const config = require('../config');
const { clip } = require('../utils/text');

const unix = (ms) => Math.floor(ms / 1000);

// Giveaway card, same look as /post: banner image on top, title + description, then the button.
// While active the button enters the giveaway, when ended it is disabled and the winners are shown.
function buildGiveaway({ giveaway, entries = null }) {
  const ended = giveaway.status === 'ended';
  const lines = [`## 🎉 ${clip(giveaway.prize, 200)}`];
  if (giveaway.description) lines.push(giveaway.description, '');

  if (ended) {
    lines.push(`**Ended** <t:${unix(giveaway.endedAt ?? Date.now())}:R>`);
    lines.push(
      giveaway.winnerIds.length
        ? `**Winner${giveaway.winnerIds.length > 1 ? 's' : ''}:** ${giveaway.winnerIds.map((id) => `<@${id}>`).join(', ')}`
        : '**Winners:** nobody entered'
    );
    if (entries !== null) lines.push(`**Entries:** ${entries}`);
  } else {
    lines.push(`**Ends:** <t:${unix(giveaway.endsAt)}:R> (<t:${unix(giveaway.endsAt)}:f>)`);
    lines.push(`**Winners:** ${giveaway.winners}`);
    if (giveaway.requiredRoleId) lines.push(`**Required role:** <@&${giveaway.requiredRoleId}>`);
  }
  lines.push(`**Hosted by:** <@${giveaway.hostId}>`);

  const button = new ButtonBuilder()
    .setCustomId(`giveaway:enter:${giveaway.id}`)
    .setLabel(ended ? 'Giveaway ended' : 'Enter')
    .setEmoji('🎉')
    .setStyle(ButtonStyle.Secondary) // grey, same color as the link buttons in /post
    .setDisabled(ended);

  const container = new ContainerBuilder();
  if (giveaway.image) {
    container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(giveaway.image))
    );
  }
  container
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(clip(lines.join('\n'), config.maxMessageText)))
    .addActionRowComponents(new ActionRowBuilder().addComponents(button));

  return { components: [container], flags: MessageFlags.IsComponentsV2 };
}

module.exports = { buildGiveaway };