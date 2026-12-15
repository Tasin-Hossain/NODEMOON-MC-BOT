// All user-facing strings live here so they are easy to edit or translate.
module.exports = {
  guildOnly: 'This only works inside a server.',
  noPermission: "You don't have permission to do that.",
  genericError: 'Something went wrong. Please try again in a moment.',
  cooldown: (seconds) => `Slow down! Try again in ${seconds}s.`,

  notConfigured:
    'Verification is not set up yet. An admin needs to run `/setup` and pick a customer role and a staff log channel.',
  alreadyVerified: 'You are already verified. Nothing to do here ✅',
  alreadyPending: 'You already have a pending request. Please wait for staff to review it.',
  requestSent: 'Your request was sent to the staff team. You will get the role once it is approved ✅',
  requestFailed: "I couldn't reach the staff channel. Please tell an admin to check my permissions.",
  requestNotFound: 'That verification request no longer exists.',
  requestHandled: (reviewerId) =>
    reviewerId ? `That request was already handled by <@${reviewerId}>.` : 'That request was already handled.',
  roleHierarchy:
    "I can't give that role. Move my role **above** the customer role in Server Settings → Roles, and make sure I have **Manage Roles**.",
  userLeft: 'That user is no longer in the server, so the request was closed.',
  approvedDm: (guildName) => `Your purchase was verified in **${guildName}**. Welcome aboard ✅`,
  deniedDm: (guildName) => `Your verification request in **${guildName}** was not approved. Contact the staff if you think this is a mistake.`,

  // /verify lookup and /verify revoke
  lookupNeedOne: 'Pick a `user` or type an `order_id` to look up.',
  lookupBoth: 'Use either `user` or `order_id`, not both.',
  lookupNoUser: (userId) => `No verification requests found for <@${userId}>.`,
  lookupNoOrder: (orderId) => `No verification requests found with order ID \`${orderId}\`.`,
  lookupOrderReused: (count) =>
    `⚠️ This order ID was used by **${count} different accounts**. Check that nobody is sharing a purchase.`,
  revokeNothing: (userId) => `<@${userId}> has no customer role and no approved verification, so there is nothing to revoke.`,
  revoked: (userId, roleId, records) =>
    `Revoked ✅ <@${userId}> no longer has <@&${roleId}>` +
    (records ? ` and ${records} approved record${records > 1 ? 's were' : ' was'} marked as revoked.` : '.') +
    ' They can verify again if they need to.',
  revokedDm: (guildName, reason) =>
    `Your customer access in **${guildName}** was removed.${reason ? `\nReason: ${reason}` : ''}\nContact the staff if you think this is a mistake.`,

  invalidUrl: (field) => `\`${field}\` must be a valid http(s) link.`,
  buttonPair: (n) => `Button ${n} needs both a label and a link.`,
  cannotSend: (channelId) => `I can't send messages in <#${channelId}>. I need **View Channel** and **Send Messages** there.`,
  sent: (channelId) => `Sent in <#${channelId}> ✅`,

  // /post form
  postTooManyButtons: 'You can add up to 5 buttons (one per line).',
  postBadButtonLine: (n) =>
    `Button line ${n} is not valid. Write each button on its own line like this: \`Label | https://link\``,
  postFailed: (reason, description) => {
    const copy = description ? `\n\nYour description, so you don't have to retype it:\n\`\`\`\n${description.replace(/```/g, "'''").slice(0, 1500)}\n\`\`\`` : '';
    return `${reason} Run \`/post\` again.${copy}`;
  },

  // /rules builder
  rulesEmptyInput: 'Write a title or a description (or both).',
  rulesTooMany: (max) => `You already have ${max} sections, which is the maximum. Use \`/rules send\` or \`/rules remove\`.`,
  rulesTooLong: (used, max) =>
    `That does not fit: all sections together can have ${max} characters and this would be ${used}. Shorten the text or remove a section.`,
  rulesAdded: (count, used, max, outline) =>
    `Section ${count} added ✅ (${used}/${max} characters used)\n${outline}\n\n` +
    'Add another with `/rules add`, check it with `/rules preview`, or post it with `/rules send`.',
  rulesDraftEmpty:
    'You have not added any sections yet. Use `/rules add`. If you run `/rules send` now, the ready-made default rules are sent.',
  rulesRemoved: (n, outline) => `Section ${n} removed.\n${outline || 'No sections left.'}`,
  rulesNothingToRemove: 'There is nothing to remove.',
  rulesBadNumber: (count) => `Pick a section number between 1 and ${count}.`,
  rulesCleared: 'Draft cleared.',
  rulesOutline: (sections) =>
    sections.map((s, i) => `**${i + 1}.** ${(s.title || s.body || '').split('\n')[0].slice(0, 60)}`).join('\n'),

  // /giveaway
  giveawayNotFound: 'That giveaway does not exist.',
  giveawayEnded: 'This giveaway has already ended.',
  giveawayAlreadyEnded: 'That giveaway has already ended.',
  giveawayNotEnded: 'That giveaway is still running. Use `/giveaway end` first.',
  giveawayNeedRole: (roleId) => `You need the <@&${roleId}> role to enter this giveaway.`,
  giveawayEntered: "You're in! 🎉 Good luck.",
  giveawayAlready: "You've already entered this giveaway ✅",
  giveawayBadDuration: 'I could not read that duration. Examples: `30m`, `2h`, `1d`, `1d12h`.',
  giveawayDurationRange: 'The duration must be between 1 minute and 30 days.',
  giveawayTooMany: (max) => `This server already has ${max} running giveaways. End one first.`,
  giveawayBadWinners: (max) => `Number of winners must be a number from 1 to ${max}.`,
  giveawayFailed: (reason, description) => {
    const copy = description ? `\n\nYour description, so you don't have to retype it:\n\`\`\`\n${description.replace(/```/g, "'''").slice(0, 1500)}\n\`\`\`` : '';
    return `${reason} Run \`/giveaway start\` again.${copy}`;
  },
  giveawayStarted: (id, channelId) => `Giveaway **#${id}** started in <#${channelId}> ✅`,
  giveawayEndedNow: (id) => `Giveaway **#${id}** ended ✅`,
  giveawayRerolled: (winners) => `Picked new winner${winners.length > 1 ? 's' : ''}: ${winners.map((id) => `<@${id}>`).join(', ')} ✅`,
  giveawayNoOneLeft: 'There is nobody else to pick. Everyone who entered already won or left the server.',
  giveawayCleared: (n, includeActive) =>
    n
      ? `Removed **${n}** giveaway${n > 1 ? 's' : ''} from the list ✅${includeActive ? ' Cards of running giveaways stay in the channel but their button stops working.' : ''}`
      : includeActive
        ? 'There is nothing to clear.'
        : 'There are no finished giveaways to clear. Running ones stay (use `include_running:True` to remove those too).',
  giveawayNone: 'No giveaways yet. Start one with `/giveaway start`.',

  // /ticket
  ticketNeedManageGuild: 'You need the **Manage Server** permission to do that.',
  ticketNotInTicket: 'This only works inside a ticket channel.',
  ticketStaffOnly: 'Only the support team can do that.',
  ticketBadConfig: 'This ticket panel is broken. Ask an admin to send a new one with `/ticket panel`.',
  ticketChooseType: 'What kind of help do you need?',
  ticketAlready: (channelId) => `You already have an open ticket: <#${channelId}>`,
  ticketRoleGone: 'The support role of this panel no longer exists. Ask an admin to send a new panel.',
  ticketLogGone: 'The ticket log channel of this panel no longer exists. Ask an admin to send a new panel.',
  ticketCategoryGone: 'The ticket category of this panel no longer exists. Ask an admin to send a new panel.',
  ticketCreateFailed:
    "I couldn't create your ticket. Please tell an admin to check that I have **Manage Channels** (and access to the ticket category).",
  ticketCreated: (channelId) => `Your ticket is ready: <#${channelId}> ✅`,
  ticketPanelNeedPerms: 'I need the **Manage Channels** permission to create tickets. Give it to my role first.',
  ticketCategoryPerms: (categoryId) => `I need **Manage Channels** and **View Channel** in the category <#${categoryId}>.`,
  ticketAddRemoveDone: (userId, added) =>
    added ? `<@${userId}> was added to this ticket ✅` : `<@${userId}> was removed from this ticket ✅`,
  ticketCannotRemoveOwner: 'You cannot remove the person who opened the ticket.',
  ticketCloseAsk: 'Close this ticket? A transcript will be saved to the log channel and this channel will be deleted.',
  ticketClosing: 'Closing the ticket, please wait...',
  ticketAlreadyClosing: 'This ticket is already being closed.',
  ticketCloseFailed:
    "I couldn't save the transcript, so I did **not** delete the ticket. Check that I can send messages and attach files in the log channel, then try again.",
  ticketClosedNotice: (userId, seconds) => `🔒 Ticket closed by <@${userId}>. This channel will be deleted in ${seconds} seconds.`,
  ticketClosedDm: (guildName) => `Your ticket in **${guildName}** was closed. Here is a copy of the conversation.`,
};
