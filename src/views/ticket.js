const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  SectionBuilder,
  SeparatorBuilder,
  TextDisplayBuilder,
} = require('discord.js');
const { clip } = require('../utils/text');
const { formatNumber } = require('../utils/ticket');

const DEFAULT_TITLE = 'Support';
const DEFAULT_DESCRIPTION = 'Need help? Click the button below to open a private ticket with our team.';

// The panel button carries its own settings (support role, category, log channel) in the customId,
// so the bot does not need to store anything.
function buildTicketPanel({ title, description, banner, roleId, categoryId, logChannelId }) {
  const components = [];

  if (banner) {
    components.push(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(banner)));
  }

  components.push(
    new ContainerBuilder().addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(clip(`## ${title || DEFAULT_TITLE}\n${description || DEFAULT_DESCRIPTION}`, 1800))
        )
        .setButtonAccessory(
          new ButtonBuilder()
            .setCustomId(`ticket:open:${roleId}:${categoryId || 0}:${logChannelId}`)
            .setLabel('Open Ticket')
            .setEmoji('🎫')
            .setStyle(ButtonStyle.Secondary)
        )
    )
  );

  return {
    components,
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { parse: [] },
  };
}

// First message inside a new ticket channel. Pings the owner and the support role.
function buildTicketOpened({ ownerId, roleId, reason, type, number }) {
  const container = new ContainerBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `## ${type.emoji} ${type.label}${number ? ` · Ticket #${formatNumber(number)}` : ''}\n<@${ownerId}>, thanks for reaching out! <@&${roleId}> will be with you shortly.`
      )
    )
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`**${type.question}**\n${clip(reason, 1500)}`)
    )
    .addSeparatorComponents(new SeparatorBuilder())
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('ticket:close').setLabel('Close Ticket').setEmoji('🔒').setStyle(ButtonStyle.Danger)
      )
    );

  return {
    components: [container],
    flags: MessageFlags.IsComponentsV2,
    // Only these two may be pinged, never @everyone from the user's text.
    allowedMentions: { users: [ownerId], roles: [roleId] },
  };
}

module.exports = { buildTicketPanel, buildTicketOpened };
