const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const config = require('../config');

let db = null;
let stmts = null;

function init() {
  if (db) return db;

  if (config.dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
  }

  db = new Database(config.dbPath);
  // WAL lets several shard processes read/write the same file safely and fast.
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.pragma('busy_timeout = 5000');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS guild_settings (
      guild_id         TEXT PRIMARY KEY,
      customer_role_id TEXT,
      log_channel_id   TEXT
    );

    CREATE TABLE IF NOT EXISTS verifications (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id       TEXT NOT NULL,
      user_id        TEXT NOT NULL,
      username       TEXT NOT NULL,
      order_id       TEXT NOT NULL,
      status         TEXT NOT NULL DEFAULT 'pending',
      reviewer_id    TEXT,
      log_message_id TEXT,
      created_at     INTEGER NOT NULL,
      reviewed_at    INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_verifications_pending
      ON verifications (guild_id, user_id, status);

    -- /welcome: where (and what) to greet new members with.
    CREATE TABLE IF NOT EXISTS welcome_settings (
      guild_id   TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      message    TEXT,
      enabled    INTEGER NOT NULL DEFAULT 1
    );

    -- /giveaway: one row per giveaway, one tiny row per entry.
    CREATE TABLE IF NOT EXISTS giveaways (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id         TEXT NOT NULL,
      channel_id       TEXT NOT NULL,
      message_id       TEXT,
      host_id          TEXT NOT NULL,
      prize            TEXT NOT NULL,
      description      TEXT,
      image            TEXT,
      winners          INTEGER NOT NULL,
      required_role_id TEXT,
      ends_at          INTEGER NOT NULL,
      status           TEXT NOT NULL DEFAULT 'active',
      winner_ids       TEXT,
      created_at       INTEGER NOT NULL,
      ended_at         INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_giveaways_due ON giveaways (status, ends_at);
    CREATE INDEX IF NOT EXISTS idx_giveaways_guild ON giveaways (guild_id, id);

    CREATE TABLE IF NOT EXISTS giveaway_entries (
      giveaway_id INTEGER NOT NULL REFERENCES giveaways (id) ON DELETE CASCADE,
      user_id     TEXT NOT NULL,
      PRIMARY KEY (giveaway_id, user_id)
    ) WITHOUT ROWID;

    -- /rules add keeps the sections an admin is building here until /rules send.
    CREATE TABLE IF NOT EXISTS rule_drafts (
      guild_id   TEXT NOT NULL,
      user_id    TEXT NOT NULL,
      sections   TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (guild_id, user_id)
    );

    -- /autorole: the role every new member gets on join.
    CREATE TABLE IF NOT EXISTS autorole_settings (
      guild_id TEXT PRIMARY KEY,
      role_id  TEXT NOT NULL,
      enabled  INTEGER NOT NULL DEFAULT 1
    );
  `);

  // Giveaways created before the card got an image and description need the new columns.
  const giveawayCols = db.prepare('PRAGMA table_info(giveaways)').all().map((c) => c.name);
  if (!giveawayCols.includes('description')) db.exec('ALTER TABLE giveaways ADD COLUMN description TEXT');
  if (!giveawayCols.includes('image')) db.exec('ALTER TABLE giveaways ADD COLUMN image TEXT');

  // /verify revoke keeps who took the role away, when and why.
  const verificationCols = db.prepare('PRAGMA table_info(verifications)').all().map((c) => c.name);
  if (!verificationCols.includes('revoked_by')) db.exec('ALTER TABLE verifications ADD COLUMN revoked_by TEXT');
  if (!verificationCols.includes('revoked_at')) db.exec('ALTER TABLE verifications ADD COLUMN revoked_at INTEGER');
  if (!verificationCols.includes('revoke_reason')) db.exec('ALTER TABLE verifications ADD COLUMN revoke_reason TEXT');

  stmts = {
    getSettings: db.prepare('SELECT * FROM guild_settings WHERE guild_id = ?'),
    upsertSettings: db.prepare(`
      INSERT INTO guild_settings (guild_id, customer_role_id, log_channel_id)
      VALUES (@guildId, @customerRoleId, @logChannelId)
      ON CONFLICT(guild_id) DO UPDATE SET
        customer_role_id = COALESCE(excluded.customer_role_id, customer_role_id),
        log_channel_id   = COALESCE(excluded.log_channel_id, log_channel_id)
    `),
    insertVerification: db.prepare(`
      INSERT INTO verifications (guild_id, user_id, username, order_id, created_at)
      VALUES (@guildId, @userId, @username, @orderId, @createdAt)
    `),
    getVerification: db.prepare('SELECT * FROM verifications WHERE id = ?'),
    findPending: db.prepare(
      "SELECT * FROM verifications WHERE guild_id = ? AND user_id = ? AND status = 'pending' LIMIT 1"
    ),
    setLogMessage: db.prepare('UPDATE verifications SET log_message_id = ? WHERE id = ?'),
    resolve: db.prepare(`
      UPDATE verifications
      SET status = @status, reviewer_id = @reviewerId, reviewed_at = @reviewedAt
      WHERE id = @id AND status = 'pending'
    `),
    deleteVerification: db.prepare('DELETE FROM verifications WHERE id = ?'),
    listUserVerifications: db.prepare(
      'SELECT * FROM verifications WHERE guild_id = ? AND user_id = ? ORDER BY id DESC LIMIT ?'
    ),
    findByOrder: db.prepare(
      'SELECT * FROM verifications WHERE guild_id = ? AND LOWER(order_id) = LOWER(?) ORDER BY id DESC LIMIT ?'
    ),
    revokeApproved: db.prepare(`
      UPDATE verifications
      SET status = 'revoked', revoked_by = @revokedBy, revoked_at = @revokedAt, revoke_reason = @reason
      WHERE guild_id = @guildId AND user_id = @userId AND status = 'approved'
    `),
    getDraft: db.prepare('SELECT sections FROM rule_drafts WHERE guild_id = ? AND user_id = ?'),
    upsertDraft: db.prepare(`
      INSERT INTO rule_drafts (guild_id, user_id, sections, updated_at)
      VALUES (@guildId, @userId, @sections, @updatedAt)
      ON CONFLICT(guild_id, user_id) DO UPDATE SET sections = excluded.sections, updated_at = excluded.updated_at
    `),
    deleteDraft: db.prepare('DELETE FROM rule_drafts WHERE guild_id = ? AND user_id = ?'),
    getWelcome: db.prepare('SELECT * FROM welcome_settings WHERE guild_id = ?'),
    upsertWelcome: db.prepare(`
      INSERT INTO welcome_settings (guild_id, channel_id, message, enabled)
      VALUES (@guildId, @channelId, @message, @enabled)
      ON CONFLICT(guild_id) DO UPDATE SET
        channel_id = excluded.channel_id,
        message    = excluded.message,
        enabled    = excluded.enabled
    `),
        getAutorole: db.prepare('SELECT * FROM autorole_settings WHERE guild_id = ?'),
    upsertAutorole: db.prepare(`
      INSERT INTO autorole_settings (guild_id, role_id, enabled) VALUES (@guildId, @roleId, 1)
      ON CONFLICT(guild_id) DO UPDATE SET role_id = excluded.role_id, enabled = 1
    `),
    setAutoroleEnabled: db.prepare('UPDATE autorole_settings SET enabled = ? WHERE guild_id = ?'),
    insertGiveaway: db.prepare(`
      INSERT INTO giveaways (guild_id, channel_id, host_id, prize, description, image, winners, required_role_id, ends_at, created_at)
      VALUES (@guildId, @channelId, @hostId, @prize, @description, @image, @winners, @requiredRoleId, @endsAt, @createdAt)
    `),
    setGiveawayMessage: db.prepare('UPDATE giveaways SET message_id = ? WHERE id = ?'),
    getGiveaway: db.prepare('SELECT * FROM giveaways WHERE id = ?'),
    deleteGiveaway: db.prepare('DELETE FROM giveaways WHERE id = ?'),
    dueGiveaways: db.prepare("SELECT * FROM giveaways WHERE status = 'active' AND ends_at <= ?"),
    listGiveaways: db.prepare('SELECT * FROM giveaways WHERE guild_id = ? ORDER BY id DESC LIMIT ?'),
    countActiveGiveaways: db.prepare("SELECT COUNT(*) AS n FROM giveaways WHERE guild_id = ? AND status = 'active'"),
    finishGiveaway: db.prepare(`
      UPDATE giveaways SET status = 'ended', winner_ids = @winnerIds, ended_at = @endedAt
      WHERE id = @id AND status = 'active'
    `),
    setGiveawayWinners: db.prepare("UPDATE giveaways SET winner_ids = ? WHERE id = ? AND status = 'ended'"),
    addEntry: db.prepare('INSERT OR IGNORE INTO giveaway_entries (giveaway_id, user_id) VALUES (?, ?)'),
    countEntries: db.prepare('SELECT COUNT(*) AS n FROM giveaway_entries WHERE giveaway_id = ?'),
    listEntries: db.prepare('SELECT user_id FROM giveaway_entries WHERE giveaway_id = ?'),
    clearEnded: db.prepare("DELETE FROM giveaways WHERE guild_id = ? AND status = 'ended'"),
    clearAll: db.prepare('DELETE FROM giveaways WHERE guild_id = ?'),
    purgeGiveaways: db.prepare("DELETE FROM giveaways WHERE status = 'ended' AND ended_at < ?"),
    setWelcomeEnabled: db.prepare('UPDATE welcome_settings SET enabled = ? WHERE guild_id = ?'),
  };

  return db;
}

function ready() {
  if (!db) init();
}

const toSettings = (row) =>
  row
    ? { guildId: row.guild_id, customerRoleId: row.customer_role_id, logChannelId: row.log_channel_id }
    : null;

const toWelcome = (row) =>
  row
    ? { guildId: row.guild_id, channelId: row.channel_id, message: row.message, enabled: row.enabled === 1 }
    : null;

const toAutorole = (row) =>
  row ? { guildId: row.guild_id, roleId: row.role_id, enabled: row.enabled === 1 } : null;    

const toGiveaway = (row) => {
  if (!row) return null;
  let winnerIds = [];
  try {
    winnerIds = row.winner_ids ? JSON.parse(row.winner_ids) : [];
  } catch {
    winnerIds = [];
  }
  return {
    id: row.id,
    guildId: row.guild_id,
    channelId: row.channel_id,
    messageId: row.message_id,
    hostId: row.host_id,
    prize: row.prize,
    description: row.description,
    image: row.image,
    winners: row.winners,
    requiredRoleId: row.required_role_id,
    endsAt: row.ends_at,
    status: row.status,
    winnerIds,
    createdAt: row.created_at,
    endedAt: row.ended_at,
  };
};

const toVerification = (row) =>
  row
    ? {
        id: row.id,
        guildId: row.guild_id,
        userId: row.user_id,
        username: row.username,
        orderId: row.order_id,
        status: row.status,
        reviewerId: row.reviewer_id,
        logMessageId: row.log_message_id,
        createdAt: row.created_at,
        reviewedAt: row.reviewed_at,
        revokedBy: row.revoked_by,
        revokedAt: row.revoked_at,
        revokeReason: row.revoke_reason,
      }
    : null;

module.exports = {
  init,

  getSettings(guildId) {
    ready();
    return toSettings(stmts.getSettings.get(guildId));
  },

  // Pass only the fields you want to change; null/undefined keeps the old value.
  saveSettings({ guildId, customerRoleId = null, logChannelId = null }) {
    ready();
    stmts.upsertSettings.run({ guildId, customerRoleId, logChannelId });
    return toSettings(stmts.getSettings.get(guildId));
  },

    // ---- auto role ----
  getAutorole(guildId) {
    ready();
    return toAutorole(stmts.getAutorole.get(guildId));
  },

  saveAutorole({ guildId, roleId }) {
    ready();
    stmts.upsertAutorole.run({ guildId, roleId });
    return toAutorole(stmts.getAutorole.get(guildId));
  },

  setAutoroleEnabled(guildId, enabled) {
    ready();
    return stmts.setAutoroleEnabled.run(enabled ? 1 : 0, guildId).changes > 0;
  },

  createVerification({ guildId, userId, username, orderId }) {
    ready();
    const info = stmts.insertVerification.run({
      guildId,
      userId,
      username,
      orderId,
      createdAt: Date.now(),
    });
    return Number(info.lastInsertRowid);
  },

  getVerification(id) {
    ready();
    return toVerification(stmts.getVerification.get(id));
  },

  findPendingVerification(guildId, userId) {
    ready();
    return toVerification(stmts.findPending.get(guildId, userId));
  },

  setLogMessage(id, messageId) {
    ready();
    stmts.setLogMessage.run(messageId, id);
  },

  // Atomic: only one reviewer can win. Returns true if this call changed the row.
  resolveVerification(id, status, reviewerId) {
    ready();
    const info = stmts.resolve.run({ id, status, reviewerId, reviewedAt: Date.now() });
    return info.changes > 0;
  },

  deleteVerification(id) {
    ready();
    stmts.deleteVerification.run(id);
  },

  // Newest first. Used by /verify lookup.
  listVerificationsByUser(guildId, userId, limit = 10) {
    ready();
    return stmts.listUserVerifications.all(guildId, userId, limit).map(toVerification);
  },

  // Same order ID typed by different people is a red flag, so this is case-insensitive.
  findVerificationsByOrder(guildId, orderId, limit = 10) {
    ready();
    return stmts.findByOrder.all(guildId, orderId, limit).map(toVerification);
  },

  // Marks every approved record of this user as revoked. Returns how many rows changed.
  revokeVerifications(guildId, userId, { revokedBy, reason = null }) {
    ready();
    return stmts.revokeApproved.run({ guildId, userId, revokedBy, revokedAt: Date.now(), reason }).changes;
  },

  // Sections an admin is building with /rules add: [{ title, body }, ...]
  getRuleDraft(guildId, userId) {
    ready();
    const row = stmts.getDraft.get(guildId, userId);
    if (!row) return [];
    try {
      const sections = JSON.parse(row.sections);
      return Array.isArray(sections) ? sections : [];
    } catch {
      return [];
    }
  },

  saveRuleDraft(guildId, userId, sections) {
    ready();
    if (!sections.length) return stmts.deleteDraft.run(guildId, userId);
    return stmts.upsertDraft.run({ guildId, userId, sections: JSON.stringify(sections), updatedAt: Date.now() });
  },

  clearRuleDraft(guildId, userId) {
    ready();
    stmts.deleteDraft.run(guildId, userId);
  },

  getWelcome(guildId) {
    ready();
    return toWelcome(stmts.getWelcome.get(guildId));
  },

  // Sets the channel. A null message keeps the old custom text (or the default one if none was set).
  saveWelcome({ guildId, channelId, message = null }) {
    ready();
    const old = toWelcome(stmts.getWelcome.get(guildId));
    stmts.upsertWelcome.run({
      guildId,
      channelId,
      message: message ?? old?.message ?? null,
      enabled: 1,
    });
    return toWelcome(stmts.getWelcome.get(guildId));
  },

  setWelcomeEnabled(guildId, enabled) {
    ready();
    return stmts.setWelcomeEnabled.run(enabled ? 1 : 0, guildId).changes > 0;
  },

  // ---- giveaways ----
  createGiveaway({ guildId, channelId, hostId, prize, description = null, image = null, winners, requiredRoleId = null, endsAt }) {
    ready();
    const info = stmts.insertGiveaway.run({
      guildId,
      channelId,
      hostId,
      prize,
      description,
      image,
      winners,
      requiredRoleId,
      endsAt,
      createdAt: Date.now(),
    });
    return Number(info.lastInsertRowid);
  },

  setGiveawayMessage(id, messageId) {
    ready();
    stmts.setGiveawayMessage.run(messageId, id);
  },

  getGiveaway(id) {
    ready();
    return toGiveaway(stmts.getGiveaway.get(id));
  },

  deleteGiveaway(id) {
    ready();
    stmts.deleteGiveaway.run(id);
  },

  getDueGiveaways(now = Date.now()) {
    ready();
    return stmts.dueGiveaways.all(now).map(toGiveaway);
  },

  listGiveaways(guildId, limit = 10) {
    ready();
    return stmts.listGiveaways.all(guildId, limit).map(toGiveaway);
  },

  countActiveGiveaways(guildId) {
    ready();
    return stmts.countActiveGiveaways.get(guildId).n;
  },

  // Atomic: only one caller can end a giveaway. Returns true if this call ended it.
  finishGiveaway(id, winnerIds) {
    ready();
    const info = stmts.finishGiveaway.run({ id, winnerIds: JSON.stringify(winnerIds), endedAt: Date.now() });
    return info.changes > 0;
  },

  setGiveawayWinners(id, winnerIds) {
    ready();
    stmts.setGiveawayWinners.run(JSON.stringify(winnerIds), id);
  },

  // Returns true when the entry is new, false when the user was already in.
  addGiveawayEntry(giveawayId, userId) {
    ready();
    return stmts.addEntry.run(giveawayId, userId).changes > 0;
  },

  countGiveawayEntries(giveawayId) {
    ready();
    return stmts.countEntries.get(giveawayId).n;
  },

  listGiveawayEntries(giveawayId) {
    ready();
    return stmts.listEntries.all(giveawayId).map((r) => r.user_id);
  },

  // Removes a server's finished giveaways (or all of them) together with their entries.
  clearGiveaways(guildId, includeActive = false) {
    ready();
    return (includeActive ? stmts.clearAll : stmts.clearEnded).run(guildId).changes;
  },

  // Deletes finished giveaways (and their entries) older than the given timestamp.
  purgeOldGiveaways(olderThan) {
    ready();
    return stmts.purgeGiveaways.run(olderThan).changes;
  },

  
  close() {
    if (db) {
      db.close();
      db = null;
      stmts = null;
    }
  },
};
