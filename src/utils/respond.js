const { MessageFlags } = require('discord.js');

const ephemeral = (content) => ({ content, flags: MessageFlags.Ephemeral });

// Reply no matter what state the interaction is in (fresh, deferred or already replied).
async function safeReply(interaction, payload) {
  if (interaction.replied) return interaction.followUp(payload);
  if (interaction.deferred) {
    const { flags, ...rest } = payload; // flags can't be changed on editReply
    return interaction.editReply(rest);
  }
  return interaction.reply(payload);
}

module.exports = { ephemeral, safeReply };
