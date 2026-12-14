const { PermissionFlagsBits } = require('discord.js');
const messages = require('../../constants/messages');
const { buildPost } = require('../../views/post');
const { ephemeral } = require('../../utils/respond');
const { isHttpUrl } = require('../../utils/url');
const { parseButtons } = require('../../utils/buttons');

// Form from "/post". customId is "post:submit:<channelId>".
module.exports = {
  id: 'post:submit',
  async execute(interaction) {
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
      return interaction.reply(ephemeral(messages.noPermission));
    }

    const field = (id) => interaction.fields.getTextInputValue(id).trim();
    const title = field('title');
    const description = field('description');
    const image = field('image');

    // A failed form is gone for good, so hand the description back to the admin to copy.
    const fail = (text) => interaction.reply(ephemeral(messages.postFailed(text, description)));

    if (image && !isHttpUrl(image)) return fail(messages.invalidUrl('Banner image URL'));

    const parsed = parseButtons(interaction.fields.getTextInputValue('buttons'));
    if (parsed.error === 'too_many') return fail(messages.postTooManyButtons);
    if (parsed.error === 'bad_line') return fail(messages.postBadButtonLine(parsed.line));

    const channelId = interaction.customId.split(':')[2];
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

    await channel.send(buildPost({ title, description, image, buttons: parsed.buttons }));
    return interaction.reply(ephemeral(messages.sent(channel.id)));
  },
};
