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

// Product / announcement card:
//  image    big banner on top
//  buttons  up to 5 link buttons
function buildPost({ title, description, image, buttons = [] }) {
  const container = new ContainerBuilder();

  if (image) {
    container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(image))
    );
  }

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(clip(`## ${title}\n${description}`, config.maxMessageText))
  );

  if (buttons.length) {
    container.addActionRowComponents(
      new ActionRowBuilder().addComponents(
        buttons
          .slice(0, 5)
          .map((b) => new ButtonBuilder().setLabel(b.label).setURL(b.url).setStyle(ButtonStyle.Link))
      )
    );
  }

  return { components: [container], flags: MessageFlags.IsComponentsV2 };
}

module.exports = { buildPost };
