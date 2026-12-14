const {
  ActionRowBuilder,
  ModalBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require('discord.js');
const messages = require('../../constants/messages');
const { ephemeral } = require('../../utils/respond');
const { resolveTargetChannel } = require('../../utils/channels');

// "/post" opens a form (title, description, banner, buttons).
// The form is handled in src/interactions/modals/post-submit.js
const input = (id, label, style, { required = false, max, placeholder } = {}) => {
  const field = new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style).setRequired(required);
  if (max) field.setMaxLength(max);
  if (placeholder) field.setPlaceholder(placeholder);
  return new ActionRowBuilder().addComponents(field);
};

function buildModal(channelId) {
  return new ModalBuilder()
    .setCustomId(`post:submit:${channelId}`)
    .setTitle('Create a post')
    .addComponents(
      input('title', 'Title', TextInputStyle.Short, { required: true, max: 100, placeholder: 'e.g. Sift Toolset' }),
      input('description', 'Description', TextInputStyle.Paragraph, {
        required: true,
        max: 3000,
        placeholder: 'Write the text. Press Enter for a new line.',
      }),
      input('image', 'Banner image URL (big image, optional)', TextInputStyle.Short, {
        placeholder: 'https://.../banner.png',
      }),
      input('buttons', 'Buttons (one per line: Label | Link)', TextInputStyle.Paragraph, {
        max: 1000,
        placeholder: 'Get on MCModels | https://...\nGet on BuiltByBit | https://...',
      })
    );
}

module.exports = {
  cooldown: 2,
  data: new SlashCommandBuilder()
    .setName('post')
    .setDescription('Create a card with title, description, banner and link buttons (opens a form)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption((o) => o.setName('channel').setDescription('Where to send it (default: this channel)')),

  async execute(interaction) {
    // Check the channel first so nobody fills in a form that can never be sent.
    const { channel, error } = resolveTargetChannel(interaction);
    if (error) return interaction.reply(ephemeral(messages.cannotSend(channel?.id ?? interaction.channelId)));

    return interaction.showModal(buildModal(channel.id));
  },
};
