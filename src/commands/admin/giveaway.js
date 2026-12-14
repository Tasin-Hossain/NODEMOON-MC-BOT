const {
  ActionRowBuilder,
  ChannelType,
  MessageFlags,
  ModalBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require('discord.js');
const db = require('../../database');
const messages = require('../../constants/messages');
const { ephemeral } = require('../../utils/respond');
const limits = require('../../constants/giveaway');
const { finishGiveaway, rerollGiveaway } = require('../../utils/giveaway');

const unix = (ms) => Math.floor(ms / 1000);

// Loads a giveaway by id and makes sure it belongs to this server.
function findOwn(interaction) {
  const giveaway = db.getGiveaway(interaction.options.getInteger('id', true));
  return giveaway && giveaway.guildId === interaction.guildId ? giveaway : null;
}

const idOption = (o) => o.setName('id').setDescription('Giveaway ID (shown when it starts, or in /giveaway list)').setRequired(true).setMinValue(1);

const input = (id, label, style, { required = false, max, placeholder } = {}) => {
  const field = new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style).setRequired(required);
  if (max) field.setMaxLength(max);
  if (placeholder) field.setPlaceholder(placeholder);
  return new ActionRowBuilder().addComponents(field);
};

// The form is handled in src/interactions/modals/giveaway-submit.js
function buildModal(channelId, roleId) {
  return new ModalBuilder()
    .setCustomId(`giveaway:submit:${channelId}:${roleId ?? 0}`)
    .setTitle('Start a giveaway')
    .addComponents(
      input('prize', 'Title (what the winner gets)', TextInputStyle.Short, {
        required: true,
        max: 100,
        placeholder: 'e.g. Sift Toolset (Premium)',
      }),
      input('description', 'Description (optional)', TextInputStyle.Paragraph, {
        max: 1500,
        placeholder: 'Write the text. Press Enter for a new line.',
      }),
      input('image', 'Banner image URL (big image, optional)', TextInputStyle.Short, {
        placeholder: 'https://.../banner.png',
      }),
      input('duration', 'Duration (30m, 2h, 1d, 1d12h)', TextInputStyle.Short, {
        required: true,
        max: 20,
        placeholder: '1d',
      }),
      input('winners', 'Number of winners (default 1)', TextInputStyle.Short, { max: 2, placeholder: '1' })
    );
}

async function start(interaction) {
  const role = interaction.options.getRole('required_role');
  const channel = interaction.options.getChannel('channel') ?? interaction.channel;

  // Check everything possible first so nobody fills in a form that can never be sent.
  if (!channel?.isTextBased()) return interaction.reply(ephemeral(messages.cannotSend(channel?.id ?? interaction.channelId)));
  const perms = channel.permissionsFor(interaction.guild.members.me);
  if (!perms?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages])) {
    return interaction.reply(ephemeral(messages.cannotSend(channel.id)));
  }
  if (db.countActiveGiveaways(interaction.guildId) >= limits.MAX_ACTIVE) {
    return interaction.reply(ephemeral(messages.giveawayTooMany(limits.MAX_ACTIVE)));
  }

  return interaction.showModal(buildModal(channel.id, role?.id));
}

async function end(interaction) {
  const giveaway = findOwn(interaction);
  if (!giveaway) return interaction.reply(ephemeral(messages.giveawayNotFound));
  if (giveaway.status !== 'active') return interaction.reply(ephemeral(messages.giveawayAlreadyEnded));

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const done = await finishGiveaway(interaction.client, giveaway);
  return interaction.editReply(done ? messages.giveawayEndedNow(giveaway.id) : messages.giveawayAlreadyEnded);
}

async function reroll(interaction) {
  const giveaway = findOwn(interaction);
  if (!giveaway) return interaction.reply(ephemeral(messages.giveawayNotFound));
  if (giveaway.status !== 'ended') return interaction.reply(ephemeral(messages.giveawayNotEnded));

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const winners = await rerollGiveaway(interaction.client, giveaway);
  return interaction.editReply(winners?.length ? messages.giveawayRerolled(winners) : messages.giveawayNoOneLeft);
}

async function list(interaction) {
  const rows = db.listGiveaways(interaction.guildId, 10);
  if (!rows.length) return interaction.reply(ephemeral(messages.giveawayNone));

  const lines = rows.map((g) => {
    const state = g.status === 'active' ? `ends <t:${unix(g.endsAt)}:R>` : 'ended';
    return `**#${g.id}** ${g.prize.slice(0, 50)} (${state}, ${db.countGiveawayEntries(g.id)} entries)`;
  });
  return interaction.reply(ephemeral(lines.join('\n')));
}

async function clear(interaction) {
  const includeActive = interaction.options.getBoolean('include_running') ?? false;
  const removed = db.clearGiveaways(interaction.guildId, includeActive);
  return interaction.reply(ephemeral(messages.giveawayCleared(removed, includeActive)));
}

const handlers = { start, end, reroll, list, clear };

module.exports = {
  cooldown: 3,
  data: new SlashCommandBuilder()
    .setName('giveaway')
    .setDescription('Run giveaways with an Enter button')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((s) =>
      s
        .setName('start')
        .setDescription('Start a giveaway (opens a form)')
        .addRoleOption((o) => o.setName('required_role').setDescription('Only members with this role can enter'))
        .addChannelOption((o) =>
          o
            .setName('channel')
            .setDescription('Where to post it (default: this channel)')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        )
    )
    .addSubcommand((s) => s.setName('end').setDescription('End a giveaway now and pick winners').addIntegerOption(idOption))
    .addSubcommand((s) => s.setName('reroll').setDescription('Pick new winners for an ended giveaway').addIntegerOption(idOption))
    .addSubcommand((s) =>
      s
        .setName('clear')
        .setDescription('Clear the giveaway list (removes finished giveaways; they can no longer be rerolled)')
        .addBooleanOption((o) => o.setName('include_running').setDescription('Also remove giveaways that are still running'))
    )
    .addSubcommand((s) => s.setName('list').setDescription('Show the latest giveaways')),

  async execute(interaction) {
    return handlers[interaction.options.getSubcommand()](interaction);
  },
};
