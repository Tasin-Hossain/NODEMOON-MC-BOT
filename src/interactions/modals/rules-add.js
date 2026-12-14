const { PermissionFlagsBits } = require('discord.js');
const db = require('../../database');
const messages = require('../../constants/messages');
const { ephemeral } = require('../../utils/respond');
const { MAX_SECTIONS, sectionsSize, textBudget } = require('../../views/rules');

// Form from "/rules add": saves one more section into the admin's draft.
module.exports = {
  id: 'rules:add',
  async execute(interaction) {
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
      return interaction.reply(ephemeral(messages.noPermission));
    }

    const title = interaction.fields.getTextInputValue('title').trim();
    const body = interaction.fields.getTextInputValue('description').trim();
    if (!title && !body) return interaction.reply(ephemeral(messages.rulesEmptyInput));

    const { guildId, user } = interaction;
    const draft = db.getRuleDraft(guildId, user.id);
    if (draft.length >= MAX_SECTIONS) return interaction.reply(ephemeral(messages.rulesTooMany(MAX_SECTIONS)));

    const next = [...draft, { title, body }];
    const used = sectionsSize(next);
    if (used > textBudget()) return interaction.reply(ephemeral(messages.rulesTooLong(used, textBudget())));

    db.saveRuleDraft(guildId, user.id, next);
    return interaction.reply(
      ephemeral(messages.rulesAdded(next.length, used, textBudget(), messages.rulesOutline(next)))
    );
  },
};