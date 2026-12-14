const {
  ActionRowBuilder,
  MessageFlags,
  ModalBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require('discord.js');
const db = require('../../database');
const messages = require('../../constants/messages');
const { buildRules, DEFAULT_SECTIONS } = require('../../views/rules');
const { ephemeral } = require('../../utils/respond');
const { isHttpUrl } = require('../../utils/url');
const { resolveTargetChannel } = require('../../utils/channels');

// /rules add            -> opens a form (title + description), the section is saved in your draft
// /rules preview        -> see the draft only you can see
// /rules remove [n]     -> remove the last (or the n-th) section
// /rules clear          -> throw the draft away
// /rules send           -> post the draft (or the default rules if the draft is empty)
const data = new SlashCommandBuilder()
  .setName('rules')
  .setDescription('Build and send a rules / info panel')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .addSubcommand((s) => s.setName('add').setDescription('Add a section (title + description)'))
  .addSubcommand((s) => s.setName('preview').setDescription('Preview your sections (only you can see it)'))
  .addSubcommand((s) =>
    s
      .setName('remove')
      .setDescription('Remove the last section, or a specific one')
      .addIntegerOption((o) =>
        o.setName('number').setDescription('Section number (default: the last one)').setMinValue(1).setMaxValue(25)
      )
  )
  .addSubcommand((s) => s.setName('clear').setDescription('Delete all sections you added'))
  .addSubcommand((s) =>
    s
      .setName('send')
      .setDescription('Post your sections (no sections = ready-made default rules)')
      .addStringOption((o) => o.setName('banner').setDescription('Image URL shown at the top'))
      .addStringOption((o) => o.setName('footer').setDescription('Small text at the bottom').setMaxLength(180))
      .addStringOption((o) => o.setName('footer_image').setDescription('Image URL shown at the very bottom'))
      .addChannelOption((o) => o.setName('channel').setDescription('Where to send it (default: this channel)'))
  );

function buildAddModal() {
  return new ModalBuilder()
    .setCustomId('rules:add')
    .setTitle('Add a section')
    .addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('title')
          .setLabel('Title')
          .setPlaceholder('e.g. General Rules')
          .setStyle(TextInputStyle.Short)
          .setMaxLength(100)
          .setRequired(false)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('description')
          .setLabel('Description')
          .setPlaceholder('Write the text. Press Enter for a new line.')
          .setStyle(TextInputStyle.Paragraph)
          .setMaxLength(1500)
          .setRequired(false)
      )
    );
}

const handlers = {
  add: (interaction) => interaction.showModal(buildAddModal()),

  async preview(interaction) {
    const sections = db.getRuleDraft(interaction.guildId, interaction.user.id);
    if (!sections.length) return interaction.reply(ephemeral(messages.rulesDraftEmpty));
    const card = buildRules({ sections });
    return interaction.reply({ ...card, flags: card.flags | MessageFlags.Ephemeral });
  },

  async remove(interaction) {
    const { guildId, user } = interaction;
    const sections = db.getRuleDraft(guildId, user.id);
    if (!sections.length) return interaction.reply(ephemeral(messages.rulesNothingToRemove));

    const number = interaction.options.getInteger('number') ?? sections.length;
    if (number < 1 || number > sections.length) {
      return interaction.reply(ephemeral(messages.rulesBadNumber(sections.length)));
    }

    sections.splice(number - 1, 1);
    db.saveRuleDraft(guildId, user.id, sections);
    return interaction.reply(ephemeral(messages.rulesRemoved(number, messages.rulesOutline(sections))));
  },

  async clear(interaction) {
    db.clearRuleDraft(interaction.guildId, interaction.user.id);
    return interaction.reply(ephemeral(messages.rulesCleared));
  },

  async send(interaction) {
    const banner = interaction.options.getString('banner');
    const footer = interaction.options.getString('footer');
    const footerImage = interaction.options.getString('footer_image');

    if (banner && !isHttpUrl(banner)) return interaction.reply(ephemeral(messages.invalidUrl('banner')));
    if (footerImage && !isHttpUrl(footerImage)) {
      return interaction.reply(ephemeral(messages.invalidUrl('footer_image')));
    }

    const { channel, error } = resolveTargetChannel(interaction);
    if (error) return interaction.reply(ephemeral(messages.cannotSend(channel?.id ?? interaction.channelId)));

    const draft = db.getRuleDraft(interaction.guildId, interaction.user.id);
    const sections = draft.length ? draft : DEFAULT_SECTIONS;

    await channel.send(buildRules({ sections, banner, footer, footerImage }));
    if (draft.length) db.clearRuleDraft(interaction.guildId, interaction.user.id); // start fresh next time
    return interaction.reply(ephemeral(messages.sent(channel.id)));
  },
};

module.exports = {
  cooldown: 1,
  data,

  async execute(interaction) {
    return handlers[interaction.options.getSubcommand()](interaction);
  },
};
