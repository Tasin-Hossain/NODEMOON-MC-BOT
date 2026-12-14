const { EmbedBuilder, PermissionFlagsBits, RESTJSONErrorCodes } = require('discord.js');
const config = require('../../config');
const db = require('../../database');
const messages = require('../../constants/messages');
const { ephemeral } = require('../../utils/respond');

module.exports = {
  id: ['verify:approve', 'verify:deny'],
  async execute(interaction) {
    const [, action, rawId] = interaction.customId.split(':');

    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageRoles)) {
      return interaction.reply(ephemeral(messages.noPermission));
    }

    const request = db.getVerification(Number(rawId));
    if (!request || request.guildId !== interaction.guildId) {
      return interaction.reply(ephemeral(messages.requestNotFound));
    }
    if (request.status !== 'pending') {
      return interaction.reply(ephemeral(messages.requestHandled(request.reviewerId)));
    }

    const settings = db.getSettings(interaction.guildId);
    if (!settings?.customerRoleId) {
      return interaction.reply(ephemeral(messages.notConfigured));
    }

    await interaction.deferUpdate();

    let status = action === 'approve' ? 'approved' : 'denied';
    let member = null;

    if (action === 'approve') {
      try {
        member = await interaction.guild.members.fetch(request.userId);
      } catch (error) {
        if (error.code !== RESTJSONErrorCodes.UnknownMember) throw error;
        status = 'left';
      }

      if (member) {
        try {
          await member.roles.add(
            settings.customerRoleId,
            `Verification #${request.id} approved by ${interaction.user.username}`
          );
        } catch (error) {
          if (error.code === RESTJSONErrorCodes.MissingPermissions) {
            return interaction.followUp(ephemeral(messages.roleHierarchy));
          }
          throw error;
        }
      }
    }

    // Atomic claim: if two staff members click at once, only one gets here.
    const changed = db.resolveVerification(request.id, status, interaction.user.id);
    if (!changed) {
      return interaction.followUp(ephemeral(messages.requestHandled(null)));
    }

    const labels = { approved: 'Approved', denied: 'Denied', left: 'Closed (user left)' };
    const embed = EmbedBuilder.from(interaction.message.embeds[0])
      .setColor(config.colors[status])
      .setFooter({ text: `${labels[status]} by ${interaction.user.username} • Request #${request.id}` });

    await interaction.editReply({ embeds: [embed], components: [] });

    if (status === 'left') {
      return interaction.followUp(ephemeral(messages.userLeft));
    }

    // Best-effort DM, users often have DMs closed.
    try {
      const user = member?.user ?? (await interaction.client.users.fetch(request.userId));
      const text = status === 'approved' ? messages.approvedDm(interaction.guild.name) : messages.deniedDm(interaction.guild.name);
      await user.send(text);
    } catch {
      // DMs closed, ignore.
    }
  },
};
