const { PermissionFlagsBits, SlashCommandBuilder } = require("discord.js");
const db = require("../../database");
const messages = require("../../constants/messages");
const { buildVerifyPanel } = require("../../views/verifyPanel");
const { ephemeral } = require("../../utils/respond");
const { isHttpUrl } = require("../../utils/url");
const { resolveTargetChannel } = require("../../utils/channels");

module.exports = {
  cooldown: 3,
  data: new SlashCommandBuilder()
    .setName("verify-panel")
    .setDescription('Send the "Verify your purchase" panel')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption((o) =>
      o.setName("banner").setDescription("Banner image URL"),
    )
    .addStringOption((o) =>
      o
        .setName("link_url")
        .setDescription(
          "BuiltByBit account-link URL (adds the BuiltByBit box)",
        ),
    )
    .addChannelOption((o) =>
      o
        .setName("channel")
        .setDescription("Where to send it (default: this channel)"),
    ),

  async execute(interaction) {
    const settings = db.getSettings(interaction.guildId);
    if (!settings?.customerRoleId || !settings?.logChannelId) {
      return interaction.reply(ephemeral(messages.notConfigured));
    }

    const role = await interaction.guild.roles
      .fetch(settings.customerRoleId)
      .catch(() => null);
    if (!role) {
      return interaction.reply(
        ephemeral(
          "Saved customer role no longer exists. Run `/setup customer_role:` again.",
        ),
      );
    }

    const banner = interaction.options.getString("banner");
    const linkUrl = interaction.options.getString("link_url");

    if (banner && !isHttpUrl(banner))
      return interaction.reply(ephemeral(messages.invalidUrl("banner")));
    if (linkUrl && !isHttpUrl(linkUrl))
      return interaction.reply(ephemeral(messages.invalidUrl("link_url")));

    const { channel, error } = resolveTargetChannel(interaction);
    if (error)
      return interaction.reply(
        ephemeral(messages.cannotSend(channel?.id ?? interaction.channelId)),
      );

    await channel.send(
      buildVerifyPanel({ roleId: settings.customerRoleId, banner, linkUrl }),
    );
    return interaction.reply(ephemeral(messages.sent(channel.id)));
  },
};
