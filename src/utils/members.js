// interaction.member is a GuildMember when the guild is cached, otherwise a raw API member.
function memberHasRole(member, roleId) {
  const roles = member?.roles;
  if (!roles) return false;
  if (Array.isArray(roles)) return roles.includes(roleId);
  return roles.cache.has(roleId);
}

module.exports = { memberHasRole };
