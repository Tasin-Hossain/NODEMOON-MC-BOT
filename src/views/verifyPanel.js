const {
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  SectionBuilder,
  TextDisplayBuilder,
} = require('discord.js');

// "Verify your purchase" panel. The BuiltByBit box comes first and only shows when a link URL is given.
function buildVerifyPanel({ roleId, banner, linkUrl }) {
  const components = [];

  if (banner) {
    components.push(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(banner)));
  }

  if (linkUrl) {
    components.push(
      new ContainerBuilder().addSectionComponents(
        new SectionBuilder()
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
              '## BuiltByBit\n1 → Link your Discord account to BuiltByBit\n2 → Use the /sync command'
            )
          )
          .setButtonAccessory(
            new ButtonBuilder().setLabel('Link Account').setStyle(ButtonStyle.Link).setURL(linkUrl)
          )
      )
    );
  }

  components.push(
    new ContainerBuilder().addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent('## MCModels\nClick the verification button and fill the form.')
        )
        .setButtonAccessory(
          new ButtonBuilder()
            .setCustomId('verify:start')
            .setLabel('Start Verification')
            .setStyle(ButtonStyle.Secondary)
        )
    )
  );

  components.push(
    new TextDisplayBuilder().setContent(
      `Verifying grants you the <@&${roleId}> role, giving you access to priority and personalized support.`
    )
  );

  return {
    components,
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { parse: [] }, // show the role name without pinging it
  };
}

module.exports = { buildVerifyPanel };