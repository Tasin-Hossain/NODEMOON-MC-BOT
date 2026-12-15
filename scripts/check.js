// Offline smoke test: npm run check
// Loads every module, builds every message and runs the whole verification flow with fake Discord objects.
process.env.DB_PATH = ':memory:';
process.env.LOG_LEVEL = 'error';

const assert = require('node:assert/strict');
const { ChannelType, Collection, Events, MessageFlags, version } = require('discord.js');

const db = require('../src/database');
const { loadCommands } = require('../src/handlers/commands');
const { loadInteractions, resolveInteraction } = require('../src/handlers/interactions');
const { loadEvents } = require('../src/handlers/events');
const { buildPost } = require('../src/views/post');
const { buildRules } = require('../src/views/rules');
const { buildVerifyPanel } = require('../src/views/verifyPanel');
const { buildTicketPanel, buildTicketOpened } = require('../src/views/ticket');
const ticketUtil = require('../src/utils/ticket');
const { formatText, buildTranscriptHtml } = require('../src/utils/transcript');
const appConfig = require('../src/config');

let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ok  ${name}`);
  } catch (error) {
    console.error(`FAIL  ${name}\n`, error);
    process.exitCode = 1;
  }
}

// Sum every text-display string in a built message (Discord allows 4000 total).
function textLength(node) {
  if (Array.isArray(node)) return node.reduce((sum, n) => sum + textLength(n), 0);
  if (node && typeof node === 'object') {
    const own = node.type === 10 && typeof node.content === 'string' ? node.content.length : 0;
    return own + Object.values(node).reduce((sum, v) => sum + textLength(v), 0);
  }
  return 0;
}

const json = (payload) => payload.components.map((c) => c.toJSON());

(async () => {
  console.log(`discord.js ${version}`);

  await test('discord.js exposes Events.ClientReady', () => {
    assert.ok(Events.ClientReady);
  });

  await test('commands load, are unique and serialize', () => {
    const commands = loadCommands();
    assert.deepEqual([...commands.keys()].sort(), ['giveaway', 'ping', 'post', 'rules', 'setup', 'ticket', 'verify', 'verify-panel', 'welcome']);
    for (const command of commands.values()) {
      const body = command.data.toJSON();
      assert.ok(body.name && body.description);
    }
  });

  await test('interactions load and route by customId prefix', () => {
    const handlers = loadInteractions();
    assert.ok(resolveInteraction(handlers, 'verify:start'));
    assert.ok(resolveInteraction(handlers, 'verify:submit'));
    assert.equal(resolveInteraction(handlers, 'verify:approve:42'), resolveInteraction(handlers, 'verify:approve'));
    assert.equal(resolveInteraction(handlers, 'verify:deny:7'), resolveInteraction(handlers, 'verify:deny'));
    assert.ok(resolveInteraction(handlers, 'giveaway:enter:12'));
    assert.equal(resolveInteraction(handlers, 'nope:1'), null);
  });

  await test('events load', () => {
    const events = loadEvents();
    assert.ok(events.some((e) => e.name === Events.InteractionCreate));
    assert.ok(events.some((e) => e.name === Events.ClientReady));
    assert.ok(events.some((e) => e.name === Events.GuildMemberAdd));
  });

  await test('views build valid Components V2 messages', () => {
    const post = buildPost({
      title: 'Sift Toolset',
      description: 'A little blub goes a long way!',
      image: 'https://example.com/banner.png',
      buttons: [
        { label: 'Get on MCModels', url: 'https://example.com/a' },
        { label: 'Get on BuiltByBit', url: 'https://example.com/b' },
      ],
    });
    const panel = buildVerifyPanel({ roleId: '123', banner: 'https://example.com/b.png', linkUrl: 'https://example.com/l' });
    const rules = buildRules({ footer: 'Breaking rules may lead to a ban.' });

    for (const message of [post, panel, rules]) {
      assert.equal(message.flags, MessageFlags.IsComponentsV2);
      assert.ok(textLength(json(message)) <= 4000);
    }
  });

  await test('very long text is clipped under the 4000 character limit', () => {
    const big = buildPost({ title: 'x'.repeat(100), description: 'y'.repeat(3000) });
    const bigRules = buildRules({ rules: Array.from({ length: 40 }, () => 'z'.repeat(120)), footer: 'f'.repeat(180) });
    assert.ok(textLength(json(big)) <= 4000);
    assert.ok(textLength(json(bigRules)) <= 4000);
  });

  await test('database: settings and atomic resolve', () => {
    db.saveSettings({ guildId: 'g0', customerRoleId: 'r0' });
    db.saveSettings({ guildId: 'g0', logChannelId: 'c0' }); // must keep the role
    assert.deepEqual(db.getSettings('g0'), { guildId: 'g0', customerRoleId: 'r0', logChannelId: 'c0' });

    const id = db.createVerification({ guildId: 'g0', userId: 'u0', username: 'a', orderId: 'o' });
    assert.ok(db.findPendingVerification('g0', 'u0'));
    assert.equal(db.resolveVerification(id, 'approved', 'mod'), true);
    assert.equal(db.resolveVerification(id, 'denied', 'mod2'), false); // second click loses
    assert.equal(db.getVerification(id).status, 'approved');
    assert.equal(db.findPendingVerification('g0', 'u0'), null);
  });

  await test('/post sends a card to the channel', async () => {
    const { commands } = { commands: loadCommands() };
    const sent = [];
    const replies = [];
    const values = {
      title: 'Hello',
      description: 'Line one\\nLine two',
      image: 'https://example.com/i.png',
      button1_label: 'Open',
      button1_url: 'https://example.com',
    };
    const channel = {
      id: 'chan',
      isTextBased: () => true,
      permissionsFor: () => ({ has: () => true }),
      send: async (payload) => sent.push(payload),
    };
    const interaction = {
      channel,
      channelId: 'chan',
      guild: { members: { me: {} } },
      options: { getString: (k) => values[k] ?? null, getChannel: () => null },
      reply: async (p) => replies.push(p),
    };
    await commands.get('post').execute(interaction);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].flags, MessageFlags.IsComponentsV2);
    assert.match(replies[0].content, /Sent in/);
  });

  await test('/post rejects a bad link', async () => {
    const commands = loadCommands();
    const replies = [];
    const values = { title: 'T', description: 'D', image: 'not a url' };
    await commands.get('post').execute({
      options: { getString: (k) => values[k] ?? null, getChannel: () => null },
      reply: async (p) => replies.push(p),
    });
    assert.match(replies[0].content, /valid http/);
  });

  await test('full verification flow: start -> submit -> approve -> double click', async () => {
    const handlers = loadInteractions();
    db.saveSettings({ guildId: 'g1', customerRoleId: 'role1', logChannelId: 'log1' });

    const logged = [];
    const dms = [];
    const added = [];
    const client = {
      channels: {
        fetch: async (id) => ({
          id,
          send: async (payload) => {
            logged.push(payload);
            return { id: `msg${logged.length}` };
          },
        }),
      },
      users: { fetch: async () => ({ send: async (t) => dms.push(t) }) },
    };
    const user = { id: 'u1', username: 'alice', displayAvatarURL: () => 'https://example.com/a.png', toString: () => '<@u1>' };
    const member = { roles: { cache: new Map() } };

    // 1) Start button opens the modal
    let modalShown = null;
    await handlers.get('verify:start').execute({
      guildId: 'g1',
      user,
      member,
      reply: async () => assert.fail('should not reply'),
      showModal: async (m) => (modalShown = m),
    });
    assert.equal(modalShown.toJSON().custom_id, 'verify:submit');

    // 2) Form submit posts to the staff channel
    const submitReplies = [];
    await handlers.get('verify:submit').execute({
      guildId: 'g1',
      user,
      member,
      client,
      fields: { getTextInputValue: (k) => ({ username: 'alice_mc', order: 'ORD-1' })[k] },
      deferReply: async () => {},
      editReply: async (p) => submitReplies.push(p),
    });
    assert.equal(logged.length, 1);
    assert.match(submitReplies[0], /sent to the staff/);
    const pending = db.findPendingVerification('g1', 'u1');
    assert.ok(pending);
    const row = logged[0].components[0].toJSON().components.map((c) => c.custom_id);
    assert.deepEqual(row, [`verify:approve:${pending.id}`, `verify:deny:${pending.id}`]);

    // 3) A second start is blocked while pending
    const blocked = [];
    await handlers.get('verify:start').execute({
      guildId: 'g1',
      user,
      member,
      reply: async (p) => blocked.push(p),
      showModal: async () => assert.fail('modal must not open'),
    });
    assert.match(blocked[0].content, /pending request/);

    // 4) Staff approves
    const edits = [];
    const follow = [];
    const approve = (customId) => ({
      customId,
      guildId: 'g1',
      user: { id: 'mod1', username: 'mod' },
      memberPermissions: { has: () => true },
      guild: {
        name: 'Test Server',
        members: { fetch: async () => ({ user: { send: async (t) => dms.push(t) }, roles: { add: async (r) => added.push(r) } }) },
      },
      message: { embeds: [logged[0].embeds[0].toJSON()] },
      client,
      deferUpdate: async () => {},
      editReply: async (p) => edits.push(p),
      followUp: async (p) => follow.push(p),
      reply: async (p) => follow.push(p),
    });
    const decision = handlers.get('verify:approve');
    await decision.execute(approve(`verify:approve:${pending.id}`));
    assert.deepEqual(added, ['role1']);
    assert.equal(db.getVerification(pending.id).status, 'approved');
    assert.deepEqual(edits[0].components, []);
    assert.equal(dms.length, 1);

    // 5) Second click is rejected, role not added twice
    await decision.execute(approve(`verify:approve:${pending.id}`));
    assert.equal(added.length, 1);
    assert.match(follow[0].content, /already handled/);
  });

  await test('/welcome set saves the channel, join event sends the greeting', async () => {
    const commands = loadCommands();
    const welcome = commands.get('welcome');
    const replies = [];
    const channelObj = { id: 'wc1', permissionsFor: () => ({ has: () => true }) };
    const base = (sub, extra = {}) => ({
      guildId: 'gw',
      guild: { name: 'Shop', memberCount: 42, members: { me: {} } },
      user: { id: 'admin1' },
      options: {
        getSubcommand: () => sub,
        getChannel: () => channelObj,
        getString: () => extra.message ?? null,
      },
      reply: async (p) => replies.push(p),
    });

    await welcome.execute(base('set', { message: 'Hi {user} to {server}!\\n#{count}' }));
    assert.match(replies.at(-1).content, /Saved/);
    assert.equal(db.getWelcome('gw').channelId, 'wc1');

    // Changing only the channel keeps the custom message
    channelObj.id = 'wc2';
    await welcome.execute(base('set'));
    assert.equal(db.getWelcome('gw').channelId, 'wc2');
    assert.match(db.getWelcome('gw').message, /Hi \{user\}/);

    const sent = [];
    const client = { channels: { fetch: async () => ({ isTextBased: () => true, send: async (p) => sent.push(p) }) } };
    const event = loadEvents().find((e) => e.name === Events.GuildMemberAdd);
    const member = { id: 'new1', user: { username: 'bob', bot: false }, guild: { id: 'gw', name: 'Shop', memberCount: 43 } };

    await event.execute(client, member);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].flags, MessageFlags.IsComponentsV2);
    const text = json(sent[0])[0].components[0].content;
    assert.equal(text, 'Hi <@new1> to Shop!\n#43');
    assert.deepEqual(sent[0].allowedMentions, { users: ['new1'] });

    await event.execute(client, { ...member, user: { bot: true } }); // bots are skipped
    assert.equal(sent.length, 1);

    await welcome.execute(base('off'));
    await event.execute(client, member);
    assert.equal(sent.length, 1);
    await welcome.execute(base('on'));
    await event.execute(client, member);
    assert.equal(sent.length, 2);
  });

  await test('duration parser', () => {
    const { parseDuration } = require('../src/utils/duration');
    assert.equal(parseDuration('30m'), 30 * 60_000);
    assert.equal(parseDuration('1d12h'), 36 * 3_600_000);
    assert.equal(parseDuration('2 h'), 2 * 3_600_000);
    assert.equal(parseDuration('abc'), null);
    assert.equal(parseDuration('10'), null);
    assert.equal(parseDuration(''), null);
  });

  await test('giveaway: start, enter, role check, end, reroll, restart catch-up', async () => {
    const commands = loadCommands();
    const handlers = loadInteractions();
    const gcmd = commands.get('giveaway');
    const enter = handlers.get('giveaway:enter');
    const submit = handlers.get('giveaway:submit');

    const sent = [];
    const edited = [];
    const channel = {
      id: 'gch',
      isTextBased: () => true,
      permissionsFor: () => ({ has: () => true }),
      send: async (p) => {
        sent.push(p);
        return { id: `m${sent.length}` };
      },
      messages: { fetch: async () => ({ edit: async (p) => edited.push(p) }) },
    };
    const members = new Set(['a', 'b', 'c', 'd']); // 'gone' is not in the server
    const guild = {
      id: 'gg',
      members: {
        me: {},
        cache: new Map(),
        fetch: async (id) => {
          if (!members.has(id)) throw new Error('Unknown Member');
          return { id };
        },
      },
    };
    const client = {
      guilds: { cache: new Map([['gg', guild]]) },
      channels: { fetch: async () => channel },
    };

    const run = async (sub, values = {}) => {
      const replies = [];
      let modal = null;
      await gcmd.execute({
        guildId: 'gg',
        guild,
        client,
        channel,
        channelId: 'gch',
        user: { id: 'host' },
        options: {
          getSubcommand: () => sub,
          getString: (k) => values[k] ?? null,
          getInteger: (k) => values[k] ?? null,
          getRole: () => values.role ?? null,
          getChannel: () => null,
        },
        reply: async (p) => replies.push(p),
        showModal: async (m) => (modal = m.toJSON()),
        deferReply: async () => {},
        editReply: async (p) => replies.push(typeof p === 'string' ? { content: p } : p),
      });
      return modal ?? replies[0];
    };
    // Fills in the popup form the way a person would.
    const fill = async (customId, values, { manage = true } = {}) => {
      const replies = [];
      await submit.execute({
        customId,
        guildId: 'gg',
        guild,
        client,
        user: { id: 'host' },
        memberPermissions: { has: () => manage },
        fields: { getTextInputValue: (k) => values[k] ?? '' },
        reply: async (p) => replies.push(p),
      });
      return replies[0].content;
    };
    const click = async (id, userId, roles = []) => {
      const replies = [];
      await enter.execute({
        customId: `giveaway:enter:${id}`,
        guildId: 'gg',
        user: { id: userId },
        member: { roles: roles },
        reply: async (p) => replies.push(p),
      });
      return replies[0].content;
    };

    // /giveaway start opens a popup with the input fields
    const modal = await run('start', { role: { id: 'cust' } });
    assert.equal(modal.custom_id, 'giveaway:submit:gch:cust');
    assert.deepEqual(
      modal.components.map((row) => row.components[0].custom_id),
      ['prize', 'description', 'image', 'duration', 'winners']
    );
    assert.ok(resolveInteraction(handlers, modal.custom_id));
    assert.equal((await run('start')).custom_id, 'giveaway:submit:gch:0');

    // bad form input
    const base = { prize: 'x', duration: '1h' };
    assert.match(await fill('giveaway:submit:gch:0', { ...base, duration: 'soon' }), /could not read/);
    assert.match(await fill('giveaway:submit:gch:0', { ...base, duration: '5s' }), /between 1 minute/);
    assert.match(await fill('giveaway:submit:gch:0', { ...base, image: 'nope' }), /valid http/);
    assert.match(await fill('giveaway:submit:gch:0', { ...base, winners: 'two' }), /from 1 to/);
    assert.match(await fill('giveaway:submit:gch:0', { ...base, duration: 'soon', description: 'keep me' }), /keep me/);
    assert.match(await fill('giveaway:submit:gch:0', base, { manage: false }), /permission/);
    assert.equal(db.listGiveaways('gg', 5).length, 0); // failed forms create nothing

    // submit the form
    assert.match(
      await fill('giveaway:submit:gch:cust', {
        prize: 'Nitro',
        description: 'Line one\nLine two',
        image: 'https://example.com/b.png',
        duration: '1h',
        winners: '2',
      }),
      /started in/
    );
    const giveaway = db.listGiveaways('gg', 1)[0];
    assert.equal(giveaway.winners, 2);
    assert.equal(giveaway.requiredRoleId, 'cust');
    assert.equal(giveaway.messageId, `m${sent.length}`);
    assert.equal(sent.at(-1).flags, MessageFlags.IsComponentsV2);
    assert.equal(giveaway.image, 'https://example.com/b.png');
    assert.equal(giveaway.description, 'Line one\nLine two');
    // same order as /post: image, text, button
    const card = json(sent.at(-1))[0].components;
    assert.deepEqual(card.map((c) => c.type), [12, 10, 1]);
    assert.match(card[1].content, /^## 🎉 Nitro\nLine one\nLine two\n/);
    const buttonId = card.at(-1).components[0].custom_id;
    assert.equal(buttonId, `giveaway:enter:${giveaway.id}`);

    // enter: role required, then once only
    assert.match(await click(giveaway.id, 'a', []), /need the/);
    assert.match(await click(giveaway.id, 'a', ['cust']), /You're in/);
    assert.match(await click(giveaway.id, 'a', ['cust']), /already entered/);
    for (const u of ['b', 'c', 'gone']) await click(giveaway.id, u, ['cust']);
    assert.equal(db.countGiveawayEntries(giveaway.id), 4);

    // end: picks 2 winners, never the user who left
    assert.match((await run('end', { id: giveaway.id })).content, /ended/);
    const ended = db.getGiveaway(giveaway.id);
    assert.equal(ended.status, 'ended');
    assert.equal(ended.winnerIds.length, 2);
    assert.ok(ended.winnerIds.every((u) => members.has(u)));
    assert.equal(edited.length, 1);
    assert.match(sent.at(-1).content, /Congratulations/);
    assert.deepEqual(sent.at(-1).allowedMentions, { users: ended.winnerIds });

    // second end and late entry are refused
    assert.match((await run('end', { id: giveaway.id })).content, /already ended/);
    assert.match(await click(giveaway.id, 'd', ['cust']), /already ended/);

    // reroll excludes old winners; only 1 valid person is left (4 entries - 2 winners - 'gone')
    assert.match((await run('reroll', { id: giveaway.id })).content, /new winner/);
    const rerolled = db.getGiveaway(giveaway.id);
    assert.equal(rerolled.winnerIds.length, 1);
    assert.ok(!ended.winnerIds.includes(rerolled.winnerIds[0]));

    // another server cannot touch it
    const foreign = await (async () => {
      const replies = [];
      await gcmd.execute({
        guildId: 'other',
        options: { getSubcommand: () => 'end', getInteger: () => giveaway.id },
        reply: async (p) => replies.push(p),
      });
      return replies[0].content;
    })();
    assert.match(foreign, /does not exist/);

    // an overdue giveaway is closed by the timer's query (bot was offline when it ended)
    const id2 = db.createGiveaway({ guildId: 'gg', channelId: 'gch', hostId: 'host', prize: 'Late', winners: 1, endsAt: Date.now() - 1000 });
    db.addGiveawayEntry(id2, 'b');
    assert.deepEqual(db.getDueGiveaways().map((g) => g.id), [id2]);
    const { finishGiveaway } = require('../src/utils/giveaway');
    assert.equal(await finishGiveaway(client, db.getGiveaway(id2)), true);
    assert.deepEqual(db.getGiveaway(id2).winnerIds, ['b']);
    assert.equal(await finishGiveaway(client, db.getGiveaway(id2)), false); // never ends twice

    // nobody entered
    const id3 = db.createGiveaway({ guildId: 'gg', channelId: 'gch', hostId: 'host', prize: 'Empty', winners: 1, endsAt: Date.now() - 1 });
    await finishGiveaway(client, db.getGiveaway(id3));
    assert.deepEqual(db.getGiveaway(id3).winnerIds, []);
    assert.match(sent.at(-1).content, /No valid entries/);

    // /giveaway clear: finished ones go, running ones stay unless asked
    const live = db.createGiveaway({ guildId: 'gg', channelId: 'gch', hostId: 'host', prize: 'Live', winners: 1, endsAt: Date.now() + 60_000 });
    const clearRun = async (inc) => {
      const replies = [];
      await gcmd.execute({
        guildId: 'gg',
        options: { getSubcommand: () => 'clear', getBoolean: () => inc },
        reply: async (p) => replies.push(p),
      });
      return replies[0].content;
    };
    assert.match(await clearRun(false), /Removed \*\*\d+\*\* giveaway/);
    assert.ok(db.getGiveaway(live), 'running giveaway must survive a normal clear');
    assert.equal(db.getGiveaway(giveaway.id), null);
    assert.equal(db.countGiveawayEntries(giveaway.id), 0); // entries removed too
    assert.match(await clearRun(false), /no finished giveaways/);
    assert.match(await clearRun(true), /Removed \*\*1\*\*/);
    assert.equal(db.getGiveaway(live), null);

    // old finished giveaways are removed together with their entries
    const old = db.createGiveaway({ guildId: 'gg', channelId: 'gch', hostId: 'host', prize: 'Old', winners: 1, endsAt: 1 });
    db.addGiveawayEntry(old, 'a');
    assert.equal(db.finishGiveaway(old, ['a']), true);
    assert.equal(db.purgeOldGiveaways(Date.now() + 1000), 1);
    assert.equal(db.getGiveaway(old), null);
    assert.equal(db.countGiveawayEntries(old), 0);
  });

  await test('/verify lookup and /verify revoke', async () => {
    const verify = loadCommands().get('verify');
    const guildId = 'gv';
    db.saveSettings({ guildId, customerRoleId: 'roleV', logChannelId: 'logV' });

    // Two accounts used the same order ID (different letter case), one account has two requests.
    const a = db.createVerification({ guildId, userId: 'ua', username: 'alice', orderId: 'ORD-9' });
    db.resolveVerification(a, 'approved', 'mod1');
    const b = db.createVerification({ guildId, userId: 'ub', username: 'bob', orderId: 'ord-9' });
    db.resolveVerification(b, 'approved', 'mod1');
    const a2 = db.createVerification({ guildId, userId: 'ua', username: 'alice', orderId: 'ORD-10' });
    db.resolveVerification(a2, 'denied', 'mod1');

    const staff = { id: 'mod9', username: 'mod' };
    const userA = { id: 'ua', username: 'alice', displayAvatarURL: () => 'https://example.com/a.png', toString: () => '<@ua>', send: async (t) => dms.push(t) };
    const dms = [];
    const logged = [];
    const client = { channels: { fetch: async () => ({ send: async (p) => logged.push(p) }) } };

    const roles = new Set(['roleV']);
    const guild = {
      name: 'Test Server',
      members: {
        fetch: async (id) => {
          if (id !== 'ua') throw Object.assign(new Error('Unknown Member'), { code: 10007 });
          return { roles: { cache: roles, remove: async (r) => roles.delete(r) } };
        },
      },
    };

    const make = (sub, values = {}) => {
      const replies = [];
      const interaction = {
        guildId,
        guild,
        client,
        user: staff,
        memberPermissions: { has: () => true },
        options: {
          getSubcommand: () => sub,
          getUser: (n) => values[n] ?? null,
          getString: (n) => values[n] ?? null,
          getBoolean: (n) => values[n] ?? null,
        },
        deferReply: async () => {},
        reply: async (p) => replies.push(p),
        editReply: async (p) => replies.push(p),
      };
      return { interaction, replies };
    };

    // needs exactly one of user / order_id
    let r = make('lookup');
    await verify.execute(r.interaction);
    assert.match(r.replies[0].content, /Pick a `user`/);
    r = make('lookup', { user: userA, order_id: 'x' });
    await verify.execute(r.interaction);
    assert.match(r.replies[0].content, /not both/);

    // lookup by user shows history and role state
    r = make('lookup', { user: userA });
    await verify.execute(r.interaction);
    const history = r.replies[0].embeds[0].toJSON();
    assert.match(history.description, /Customer role:\*\* yes/);
    assert.match(history.description, /#\d+\*\* ✅ Approved/);
    assert.match(history.description, /❌ Denied/);

    // lookup by order is case-insensitive and warns about two accounts
    r = make('lookup', { order_id: 'ORD-9' });
    await verify.execute(r.interaction);
    const byOrder = r.replies[0].embeds[0].toJSON();
    assert.match(byOrder.description, /2 different accounts/);
    assert.match(byOrder.description, /<@ua>/);
    assert.match(byOrder.description, /<@ub>/);

    // unknown things say so
    r = make('lookup', { order_id: 'NOPE' });
    await verify.execute(r.interaction);
    assert.match(r.replies[0], /No verification requests found with order ID/);

    // staff without Manage Roles are stopped
    r = make('lookup', { user: userA });
    r.interaction.memberPermissions = { has: () => false };
    await verify.execute(r.interaction);
    assert.match(r.replies[0].content, /permission/);

    // revoke: role removed, approved record marked, log + DM sent
    r = make('revoke', { user: userA, reason: 'Refunded', notify_user: true });
    await verify.execute(r.interaction);
    assert.equal(roles.has('roleV'), false);
    assert.equal(db.getVerification(a).status, 'revoked');
    assert.equal(db.getVerification(a).revokedBy, 'mod9');
    assert.equal(db.getVerification(a).revokeReason, 'Refunded');
    assert.equal(db.getVerification(a2).status, 'denied'); // other rows untouched
    assert.match(r.replies[0], /Revoked ✅/);
    assert.equal(logged.length, 1);
    assert.equal(dms.length, 1);
    assert.match(dms[0], /Refunded/);

    // revoking again has nothing to do
    r = make('revoke', { user: userA });
    await verify.execute(r.interaction);
    assert.match(r.replies[0], /nothing to revoke/);

    // user who left the server: role cannot be removed but the record is still revoked
    const left = { id: 'ub', username: 'bob', displayAvatarURL: () => '', toString: () => '<@ub>', send: async () => {} };
    r = make('revoke', { user: left });
    await verify.execute(r.interaction);
    assert.equal(db.getVerification(b).status, 'revoked');
    assert.match(r.replies[0], /Revoked ✅/);

    // role hierarchy problem is reported and nothing is changed in the database
    const c = db.createVerification({ guildId, userId: 'ua', username: 'alice', orderId: 'ORD-11' });
    db.resolveVerification(c, 'approved', 'mod1');
    roles.add('roleV');
    guild.members.fetch = async () => ({
      roles: {
        cache: roles,
        remove: async () => {
          throw Object.assign(new Error('Missing Permissions'), { code: 50013 });
        },
      },
    });
    r = make('revoke', { user: userA });
    await verify.execute(r.interaction);
    assert.match(r.replies[0], /Move my role/);
    assert.equal(db.getVerification(c).status, 'approved');
  });


  // ---------- tickets (stateless: nothing is stored in SQLite) ----------
  const ROLE = '111111111111111111';
  const LOG = '222222222222222222';
  const CAT = '333333333333333333';
  const OWNER = '444444444444444444';
  const STAFF = '555555555555555555';

  await test('ticket interactions route and panel ids fit Discord limits', () => {
    const handlers = loadInteractions();
    const id = `ticket:open:${ROLE}:${CAT}:${LOG}`;
    assert.ok(id.length <= 100);
    assert.equal(resolveInteraction(handlers, id), resolveInteraction(handlers, 'ticket:open'));
    assert.equal(resolveInteraction(handlers, id.replace('open', 'submit')), resolveInteraction(handlers, 'ticket:submit'));
    assert.equal(resolveInteraction(handlers, id.replace('open', 'type')), resolveInteraction(handlers, 'ticket:type'));
    assert.ok(`${id.replace('open', 'submit')}:p`.length <= 100);
    assert.equal(resolveInteraction(handlers, `${id.replace('open', 'submit')}:p`), resolveInteraction(handlers, 'ticket:submit'));
    for (const key of ['ticket:close', 'ticket:confirm']) assert.ok(resolveInteraction(handlers, key), key);
    assert.deepEqual(ticketUtil.parsePanelId(id), { roleId: ROLE, categoryId: CAT, logChannelId: LOG });
    assert.equal(ticketUtil.parsePanelId(`ticket:open:${ROLE}:0:${LOG}`).categoryId, null);
    assert.equal(ticketUtil.parsePanelId('ticket:open:abc:0:def'), null);
  });

  await test('ticket views are valid Components V2 messages', () => {
    const panel = buildTicketPanel({ banner: 'https://example.com/b.png', roleId: ROLE, categoryId: null, logChannelId: LOG });
    const opened = buildTicketOpened({ ownerId: OWNER, roleId: ROLE, reason: '@everyone help '.repeat(200), type: ticketUtil.TICKET_TYPES.p });
    for (const m of [panel, opened]) {
      assert.equal(m.flags, MessageFlags.IsComponentsV2);
      assert.ok(textLength(json(m)) <= 4000);
    }
    assert.deepEqual(opened.allowedMentions, { users: [OWNER], roles: [ROLE] }); // never @everyone
  });

  await test('ticket topic round-trips and only matches ticket channels', () => {
    const topic = ticketUtil.buildTopic({ username: 'john', ownerId: OWNER, roleId: ROLE, logChannelId: LOG, type: ticketUtil.TICKET_TYPES.p });
    const channel = { type: ChannelType.GuildText, topic };
    assert.deepEqual(ticketUtil.parseTicket(channel), { ownerId: OWNER, roleId: ROLE, logChannelId: LOG, type: ticketUtil.TICKET_TYPES.p, number: 0 });
    const numbered = ticketUtil.buildTopic({ username: 'john', ownerId: OWNER, roleId: ROLE, logChannelId: LOG, type: ticketUtil.TICKET_TYPES.d, number: 42 });
    assert.equal(ticketUtil.parseTicket({ type: ChannelType.GuildText, topic: numbered }).number, 42);
    // older tickets without a type still work
    assert.equal(ticketUtil.parseTicket({ type: ChannelType.GuildText, topic: `x owner:${OWNER} role:${ROLE} log:${LOG}` }).type.key, 'other');
    assert.equal(ticketUtil.parseTicket({ type: ChannelType.GuildText, topic: 'general chat' }), null);
    assert.equal(ticketUtil.parseTicket({ type: ChannelType.GuildVoice, topic }), null);
    assert.equal(ticketUtil.ticketChannelName('John.Doe_99'), 'ticket-john-doe-99');
    assert.equal(ticketUtil.ticketChannelName('John.Doe_99', ticketUtil.TICKET_TYPES.p, 7), 'product-0007-john-doe-99');
    assert.equal(ticketUtil.ticketChannelName('John.Doe_99', ticketUtil.TICKET_TYPES.p), 'product-john-doe-99');
    assert.equal(ticketUtil.ticketChannelName('John.Doe_99', ticketUtil.TICKET_TYPES.d), 'discord-john-doe-99');
    assert.equal(ticketUtil.ticketChannelName('...'), 'ticket-user');
  });

  await test('transcript escapes HTML and formats basic markdown', () => {
    const msg = { mentions: { users: new Collection([['9', { username: 'amy' }]]), roles: new Collection() } };
    const out = formatText('<script>alert(1)</script> **hi** <@9> https://a.com/x?y=1&z=2 `<b>`', msg, null);
    assert.ok(!out.includes('<script>'));
    assert.match(out, /&lt;script&gt;/);
    assert.match(out, /<strong>hi<\/strong>/);
    assert.match(out, /@amy/);
    assert.match(out, /<a href="https:\/\/a\.com\/x\?y=1&amp;z=2"/);
    assert.match(out, /<code>&lt;b&gt;<\/code>/);
    const html = buildTranscriptHtml({ guildName: '<G>', channelName: 'ticket-x', openedBy: 'x', messages: [], truncated: true, maxMessages: 5 });
    assert.ok(!html.includes('<G>'));
    assert.match(html, /newest 5 messages/);
  });

  function fakeMember(roleIds = []) {
    return { roles: roleIds };
  }

  await test('opening a ticket creates a private channel (no database use)', async () => {
    const created = [];
    const sentIn = [];
    const replies = [];
    const botId = 'botid';
    const closedPost = { author: { id: botId }, embeds: [{ title: 'Ticket #0041 closed' }] };
    const strangerPost = { author: { id: 'someone' }, embeds: [{ title: 'Ticket #0999 closed' }] };
    const logChannel = { id: LOG, messages: { fetch: async () => new Collection([['1', closedPost], ['2', strangerPost]]) } };
    const guild = {
      name: 'Guild',
      roles: { everyone: { id: 'everyone' }, fetch: async () => ({ id: ROLE }) },
      channels: {
        cache: new Collection(),
        fetch: async (id) => (id === LOG ? logChannel : { id: CAT, type: ChannelType.GuildCategory }),
        create: async (options) => {
          created.push(options);
          return { id: 'newchan', send: async (p) => sentIn.push(p), delete: async () => {} };
        },
      },
      members: { me: { id: 'botid' } },
    };
    const interaction = {
      customId: `ticket:submit:${ROLE}:${CAT}:${LOG}:p`,
      guild,
      client: { user: { id: botId } },
      user: { id: OWNER, username: 'John.Doe' },
      fields: { getTextInputValue: () => 'I cannot download my purchase' },
      deferReply: async () => {},
      editReply: async (p) => replies.push(p),
      reply: async (p) => replies.push(p),
    };
    await loadInteractions().get('ticket:submit').execute(interaction);
    assert.equal(created.length, 1);
    assert.equal(created[0].name, 'product-0042-john-doe');
    assert.equal(created[0].parent, CAT);
    assert.deepEqual(ticketUtil.parseTicket({ type: ChannelType.GuildText, topic: created[0].topic }), {
      ownerId: OWNER,
      roleId: ROLE,
      logChannelId: LOG,
      type: ticketUtil.TICKET_TYPES.p,
      number: 42,
    });
    assert.match(JSON.stringify(sentIn[0].components.map((c) => c.toJSON())), /Product Support . Ticket #0042/);
    assert.ok(created[0].permissionOverwrites.some((o) => o.id === 'everyone' && o.deny.length));
    assert.equal(sentIn.length, 1);
    assert.match(replies.at(-1), /Your ticket is ready/);
  });

  await test('two tickets opened at the same moment get different numbers', async () => {
    const cache = new Collection();
    const guild = {
      roles: { everyone: { id: 'everyone' }, fetch: async () => ({ id: ROLE }) },
      channels: {
        cache,
        fetch: async () => ({ id: LOG, messages: { fetch: async () => new Collection() } }),
        create: async (options) => {
          await new Promise((r) => setTimeout(r, 10));
          const channel = { id: options.name, type: ChannelType.GuildText, topic: options.topic, send: async () => {}, delete: async () => {} };
          cache.set(channel.id, channel);
          return channel;
        },
      },
      members: { me: { id: 'botid' } },
    };
    const open = (userId, name) =>
      loadInteractions().get('ticket:submit').execute({
        customId: `ticket:submit:${ROLE}:0:${LOG}:o`,
        guild,
        client: { user: { id: 'botid' } },
        user: { id: userId, username: name },
        fields: { getTextInputValue: () => 'need help please' },
        deferReply: async () => {},
        editReply: async () => {},
        reply: async () => {},
      });
    await Promise.all([open('600000000000000001', 'anna'), open('600000000000000002', 'ben')]);
    assert.deepEqual([...cache.keys()].sort(), ['ticket-0001-anna', 'ticket-0002-ben']);
  });

  await test('a user with an open ticket cannot open a second one', async () => {
    const topic = ticketUtil.buildTopic({ username: 'john', ownerId: OWNER, roleId: ROLE, logChannelId: LOG });
    const open = { id: 'existing', type: ChannelType.GuildText, topic };
    const replies = [];
    const interaction = {
      customId: `ticket:open:${ROLE}:0:${LOG}`,
      guild: { channels: { cache: new Collection([['existing', open]]) } },
      user: { id: OWNER },
      reply: async (p) => replies.push(p),
    };
    await loadInteractions().get('ticket:open').execute(interaction);
    assert.match(replies[0].content, /already have an open ticket/);
  });

  await test('Open Ticket shows the 3 types, then the form remembers the choice', async () => {
    const handlers = loadInteractions();
    const replies = [];
    const base = { guild: { channels: { cache: new Collection() } }, user: { id: OWNER } };

    await handlers.get('ticket:open').execute({
      ...base,
      customId: `ticket:open:${ROLE}:${CAT}:${LOG}`,
      reply: async (p) => replies.push(p),
    });
    const menu = replies[0].components[0].toJSON().components[0];
    assert.equal(menu.custom_id, `ticket:type:${ROLE}:${CAT}:${LOG}`);
    assert.deepEqual(menu.options.map((o) => o.label), ['Product Support', 'Discord Support', 'Others']);

    let modal;
    await handlers.get('ticket:type').execute({
      ...base,
      customId: menu.custom_id,
      values: ['d'],
      showModal: async (m) => (modal = m.toJSON()),
    });
    assert.equal(modal.custom_id, `ticket:submit:${ROLE}:${CAT}:${LOG}:d`);
    assert.equal(modal.title, 'Discord Support');
  });

  function closeFixture({ logFails = false } = {}) {
    const topic = ticketUtil.buildTopic({ username: 'john', ownerId: OWNER, roleId: ROLE, logChannelId: LOG, type: ticketUtil.TICKET_TYPES.d, number: 42 });
    const author = { username: 'john', bot: false, displayAvatarURL: () => 'https://cdn.example.com/a.png' };
    const make = (id, content, ts) => ({
      id,
      author,
      content,
      createdTimestamp: ts,
      attachments: new Collection(),
      embeds: [],
      stickers: new Collection(),
      components: [],
      mentions: { users: new Collection(), roles: new Collection() },
    });
    const state = { logged: [], dms: [], channelSent: [], deleted: false, updates: [], edits: [] };
    const channel = {
      id: 'tk',
      name: 'ticket-john',
      type: ChannelType.GuildText,
      topic,
      createdTimestamp: 1_700_000_000_000,
      messages: {
        fetch: async () => new Collection([['3', make('3', 'last <b>msg</b>', 3000)], ['2', make('2', 'second', 2000)], ['1', make('1', 'first', 1000)]]),
      },
      send: async (p) => state.channelSent.push(p),
      delete: async () => {
        state.deleted = true;
      },
    };
    const logChannel = {
      send: async (p) => {
        if (logFails) throw new Error('Missing Access');
        state.logged.push(p);
      },
    };
    const interaction = {
      channel,
      user: { id: STAFF, username: 'mod' },
      member: fakeMember([ROLE]),
      memberPermissions: { has: () => false },
      guild: { name: 'Guild', channels: { cache: new Collection(), fetch: async () => logChannel } },
      client: { users: { fetch: async () => ({ username: 'john', send: async (p) => state.dms.push(p) }) } },
      update: async (p) => state.updates.push(p),
      editReply: async (p) => state.edits.push(p),
      reply: async (p) => state.updates.push(p),
    };
    return { interaction, state };
  }

  await test('closing a ticket saves the transcript, DMs the owner and deletes the channel', async () => {
    appConfig.ticketDeleteDelaySeconds = 0;
    const { interaction, state } = closeFixture();
    await loadInteractions().get('ticket:confirm').execute(interaction);
    assert.equal(state.logged.length, 1);
    const file = state.logged[0].files[0];
    assert.equal(file.name, 'transcript-ticket-john.html');
    assert.equal(state.logged[0].embeds[0].toJSON().title, 'Ticket #0042 closed');
    assert.ok(state.logged[0].embeds[0].toJSON().fields.some((f) => f.name === 'Type' && /Discord Support/.test(f.value)));
    const html = file.attachment.toString('utf8');
    assert.ok(html.indexOf('first') < html.indexOf('second') && html.indexOf('second') < html.indexOf('last'));
    assert.ok(!html.includes('<b>msg</b>'));
    assert.equal(state.dms.length, 1);
    assert.equal(state.deleted, true);
  });

  await test('if the transcript cannot be saved the ticket is NOT deleted', async () => {
    appConfig.ticketDeleteDelaySeconds = 0;
    const { interaction, state } = closeFixture({ logFails: true });
    await loadInteractions().get('ticket:confirm').execute(interaction);
    assert.equal(state.deleted, false);
    assert.match(state.edits.at(-1).content, /did \*\*not\*\* delete/);
  });

  await test('people outside the ticket cannot close it', async () => {
    const { interaction, state } = closeFixture();
    interaction.user = { id: 'stranger', username: 'x' };
    interaction.member = fakeMember([]);
    await loadInteractions().get('ticket:confirm').execute(interaction);
    assert.equal(state.deleted, false);
    assert.match(state.updates[0].content, /Only the support team/);
  });

  console.log(`\n${process.exitCode ? 'SOME TESTS FAILED' : `All ${passed} checks passed`}`);
  db.close();
})();
