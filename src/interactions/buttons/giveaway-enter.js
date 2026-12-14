const db = require('../../database');
const messages = require('../../constants/messages');
const { ephemeral } = require('../../utils/respond');
const { memberHasRole } = require('../../utils/members');

module.exports = {
  id: 'giveaway:enter',
  async execute(interaction) {
    const id = Number(interaction.customId.split(':')[2]);
    const giveaway = Number.isInteger(id) ? db.getGiveaway(id) : null;

    if (!giveaway || giveaway.guildId !== interaction.guildId) {
      return interaction.reply(ephemeral(messages.giveawayNotFound));
    }
    // endsAt check covers the few seconds before the timer closes it
    if (giveaway.status !== 'active' || giveaway.endsAt <= Date.now()) {
      return interaction.reply(ephemeral(messages.giveawayEnded));
    }
    if (giveaway.requiredRoleId && !memberHasRole(interaction.member, giveaway.requiredRoleId)) {
      return interaction.reply(ephemeral(messages.giveawayNeedRole(giveaway.requiredRoleId)));
    }

    const isNew = db.addGiveawayEntry(giveaway.id, interaction.user.id);
    return interaction.reply(ephemeral(isNew ? messages.giveawayEntered : messages.giveawayAlready));
  },
};
