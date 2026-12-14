const { PermissionFlagsBits } = require('discord.js');
const db = require('../../database');
const messages = require('../../constants/messages');
const limits = require('../../constants/giveaway');
const { buildGiveaway } = require('../../views/giveaway');
const { ephemeral } = require('../../utils/respond');
const { isHttpUrl } = require('../../utils/url');
const { parseDuration } = require('../../utils/duration');

// Form from "/giveaway start". customId is "giveaway:submit:<channelId>:<roleId or 0>".
module.exports = {
  id: 'giveaway:submit',
  async execute(interaction) {
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
      return interaction.reply(ephemeral(messages.noPermission));
    }

    const field = (id) => interaction.fields.getTextInputValue(id).trim();
    const prize = field('prize');
    const description = field('description');
    const image = field('image');
    const durationText = field('duration');
    const winnersText = field('winners');

    // A failed form is gone for good, so hand the description back to the admin to copy.
    const fail = (text) => interaction.reply(ephemeral(messages.giveawayFailed(text, description)));

    if (image && !isHttpUrl(image)) return fail(messages.invalidUrl('Banner image URL'));

    const ms = parseDuration(durationText);
    if (!ms) return fail(messages.giveawayBadDuration);
    if (ms < limits.MIN_MS || ms > limits.MAX_MS) return fail(messages.giveawayDurationRange);

    let winners = 1;
    if (winnersText) {
      winners = /^\d{1,3}$/.test(winnersText) ? Number(winnersText) : 0;
      if (winners < 1 || winners > limits.MAX_WINNERS) return fail(messages.giveawayBadWinners(limits.MAX_WINNERS));
    }

    if (db.countActiveGiveaways(interaction.guildId) >= limits.MAX_ACTIVE) {
      return fail(messages.giveawayTooMany(limits.MAX_ACTIVE));
    }

    const [, , channelId, roleId] = interaction.customId.split(':');
    let channel = null;
    try {
      channel = await interaction.client.channels.fetch(channelId);
    } catch {
      // handled below
    }
    const me = interaction.guild?.members?.me;
    const perms = channel?.isTextBased?.() ? channel.permissionsFor(me) : null;
    if (!perms?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages])) {
      return fail(messages.cannotSend(channelId));
    }

    const id = db.createGiveaway({
      guildId: interaction.guildId,
      channelId: channel.id,
      hostId: interaction.user.id,
      prize,
      description: description || null,
      image: image || null,
      winners,
      requiredRoleId: roleId && roleId !== '0' ? roleId : null,
      endsAt: Date.now() + ms,
    });

    try {
      const message = await channel.send(buildGiveaway({ giveaway: db.getGiveaway(id) }));
      db.setGiveawayMessage(id, message.id);
    } catch (error) {
      db.deleteGiveaway(id); // don't leave a ghost giveaway behind
      throw error;
    }

    return interaction.reply(ephemeral(messages.giveawayStarted(id, channel.id)));
  },
};
