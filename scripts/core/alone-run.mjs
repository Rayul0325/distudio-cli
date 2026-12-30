// Runs inside an empty folder with nothing beside it but core/ (scripts/core/alone.mjs puts it there): a server that is a
// value in memory, a design made from it, the comparison, the rights, the risks, and the apply to its end, with the
// progress kept as text in a store between any two steps. The last line it prints is what it did.
import assert from 'node:assert/strict';
import { begin, next } from './core/apply.mjs';
import { entry, lookAgain } from './core/apply-end.mjs';
import { readOrder } from './core/apply-read.mjs';
import { NOTHING_REFUSED, refusedChanges, risksAhead } from './core/apply-rules.mjs';
import { rename, treeNames, TREE_STYLES } from './core/decoration.mjs';
import { describeChannel, describeRole, groupPeople } from './core/describe.mjs';
import { afterApply, diffDesign, EVERYONE, fromServer, syncOrder } from './core/editor-model.mjs';
import { permissionNames } from './core/discord-values.mjs';
import { yesTo } from './core/danger.mjs';

// ── what is handed in ──
const G = '100000000000000001', ME = '200000000000000001', BOT = '200000000000000002';
let clock = Date.UTC(2026, 11, 26), last = 0;
const store = new Map(), asked = [], printed = [];
const newId = (kind) => `${kind === 'r' ? 'role' : kind}-${(last += 1)}`;
const snowflake = () => `9000000000000${String((last += 1)).padStart(5, '0')}`;

// ── the pretend Discord: values, and what a request does to them ──
const channel = (id, name, type, rank, parentId = null, rows = []) => ({ id, name, type, rank, parentId, rows, thread: false, hidden: false, topic: null, nsfw: false, rateLimitPerUser: 0 });
const role = (id, name, position, permissions = '0', more = {}) => ({ id, name, color: 0, colors: { primaryColor: 0, secondaryColor: null, tertiaryColor: null }, hoist: false, mentionable: false, permissions, position, rawPosition: position, managed: false, unicodeEmoji: null, iconUrl: null, ...more });
const VIEW = '1024', TALK = String(1024 | 2048), CAT = '300000000000000001', STAFF = '400000000000000001', BOTS = '400000000000000009';
const world = {
  channels: [
    channel(CAT, '이야기', 4, 0), channel('300000000000000002', '인사', 0, 0, CAT), channel('300000000000000003', '수다', 0, 1, CAT), channel('300000000000000004', '통화', 2, 0, CAT),
    channel('300000000000000005', '운영', 0, 0, null, [{ id: G, type: 0, allow: '0', deny: VIEW }, { id: STAFF, type: 0, allow: VIEW, deny: '0' }]), channel('300000000000000006', '옛-방', 0, 1),
  ],
  roles: [role(G, '@everyone', 0, TALK), role(STAFF, '운영진', 1, TALK), role('400000000000000002', '손님', 2), role(BOTS, 'DIStudio', 3, '8', { managed: true })],
  members: [{ id: ME, bot: false, roles: [G] }, { id: BOT, bot: true, roles: [G, BOTS] }, { id: '200000000000000003', bot: false, roles: [G, STAFF] }, { id: '200000000000000004', bot: false, roles: [G, '400000000000000002'] }],
};
const top = (id) => world.members.find((m) => m.id === id).roles.map((r) => world.roles.find((x) => x.id === r)).filter((r) => r && r.id !== G).sort((a, b) => b.position - a.position)[0] ?? null;
const people = () => groupPeople({ id: G, ownerId: ME, botId: BOT, memberCount: world.members.length, members: world.members });
const picture = () => JSON.parse(JSON.stringify({
  id: G, name: '작은 서버', features: [], channels: world.channels, roles: world.roles, botTop: top(BOT).position, people: people(), archive: { categoryId: null, kept: [] },
  person: { id: ME, isOwner: true, permissions: permissionNames(TALK), top: null, roles: [G] },
}));
const number = () => [...world.roles].sort((a, b) => a.rawPosition - b.rawPosition || (a.id < b.id ? 1 : -1)).forEach((r, i) => { r.position = r.rawPosition = i; });
function discord(r) {
  asked.push(r.call);
  const it = [...world.channels, ...world.roles].find((x) => x.id === r.id);
  const write = (x, { parent, permissionOverwrites, colors, reason, lockPermissions, ...rest }) => Object.assign(x, rest, parent !== undefined && { parentId: parent }, permissionOverwrites && { rows: permissionOverwrites }, colors && { colors: { ...x.colors, ...colors }, color: colors.primaryColor });
  if (r.call === 'channels.create') { const c = write(channel(snowflake(), '', r.options.type, 99), r.options); world.channels.push(c); return c; }
  if (r.call === 'roles.create') { const x = write(role(snowflake(), '', 0), r.options); x.rawPosition = 0.5; world.roles.push(x); number(); return x; }
  if (/^(channel|role)\.edit$/.test(r.call)) return write(it, r.options);
  if (r.call === 'channel.delete') { world.channels = world.channels.filter((c) => c !== it); return it; }
  if (r.call === 'role.delete') { world.roles = world.roles.filter((x) => x !== it); number(); return it; }
  if (r.call === 'channels.setPositions') { for (const p of r.places) { const c = world.channels.find((x) => x.id === p.channel); if (p.position !== undefined) c.rank = p.position; if (p.parent !== undefined) c.parentId = p.parent; } return {}; }
  if (r.call === 'roles.setPositions') { for (const p of r.places) world.roles.find((x) => x.id === p.role).rawPosition = p.position; number(); return {}; }
  throw new Error(`the pretend Discord does not know ${r.call}`);
}
const read = () => fromServer(world.channels.map((c) => describeChannel({ ...c, position: c.rank, parentRows: world.channels.find((x) => x.id === c.parentId)?.rows ?? null })), world.roles.map((r) => describeRole(r)), G);

// ── a design ──
const base = read(), who = (id, isOwner) => ({ id, isOwner, permissions: isOwner ? permissionNames(TALK) : permissionNames('8'), top: top(id) && { id: top(id).id, position: top(id).position } });
const helper = { id: newId('r'), name: '도우미', color: '#22aa66', hoist: true, mentionable: false, permissions: ['VIEW_CHANNEL', 'KICK_MEMBERS'], position: 1 };
const area = { id: newId('c'), name: '모임', type: 'category', position: 9, permissionOverwrites: [] };
let channels = [...base.channels.filter((c) => c.name !== '옛-방'), area, { id: newId('c'), name: '약속', type: 'text', parentId: area.id, position: 0, permissionOverwrites: [{ id: helper.id, type: 'role', allow: ['SEND_MESSAGES'], deny: [] }] }];
channels = channels.map((c) => (c.name === '통화' ? { ...c, parentId: area.id } : c.name === '운영' ? { ...c, permissionOverwrites: [{ id: EVERYONE, type: 'role', allow: ['VIEW_CHANNEL'], deny: [] }] } : c));
channels = rename(channels, treeNames(channels, new Set([CAT]), TREE_STYLES[0]));
const now = { ...base, channels, roles: [...base.roles, helper] };

// ── the comparison, the rights, the risks ──
const diff = diffDesign(base, now); assert.ok(diff.count > 0);
const may = { ownerId: ME, me: who(ME, true), bot: who(BOT, false) }, risks = risksAhead(base, now, true, may), yes = yesTo(risks);
assert.deepEqual(refusedChanges(diff, base, now, may), NOTHING_REFUSED);
assert.ok(risks.some((r) => r.kind === 'channel'), 'a closed channel is opened: that is a risk');

// ── the apply ──
function apply(body) {
  const { order, refused } = readOrder(JSON.parse(JSON.stringify(body)), G); assert.equal(refused, undefined);
  let step = begin(order, picture()), steps = 1;
  for (; !step.do.end; steps += 1) {
    printed.push(...step.lines); store.set('progress', JSON.stringify(step.progress));
    let answer;
    if (step.do.ask) answer = step.do.ask.map((r) => { const it = discord(JSON.parse(JSON.stringify(r))); return { id: it.id, name: it.name }; });
    else if (step.do.look) answer = step.do.look === 'channels' ? { ids: world.channels.map((c) => c.id) } : {};
    else if (step.do.wait) clock += step.do.wait;
    step = next(JSON.parse(store.get('progress')), picture(), answer);
  }
  return { ...step, steps };
}
const { order } = syncOrder(base, now, 'changed', true, newId), before = JSON.stringify(world);
assert.equal(apply(order).do.end.code, 'guilds.needsYes'); assert.equal(JSON.stringify(world), before, 'without a yes nothing is done');
const { do: { end }, progress, steps } = apply({ ...order, yes }), requests = asked.length;
assert.deepEqual([end, progress.job.results.errors], [{}, []]);
const text = entry(lookAgain(progress, picture()), picture(), { who: '나', names: true, stopped: false, now: new Date(clock) });
const made = { ...progress.job.channelIdMap, ...progress.job.roleIdMap }, fresh = read(), left = diffDesign(fresh, afterApply(base, now, fresh, { failed: new Set(), made, order: false, roleOrder: false }));
assert.equal(left.count, 0, 'after the apply the server is the design');
assert.deepEqual(fresh.channels.filter((c) => c.parentId === CAT).map((c) => c.name), ['┏ㆍ인사', '┗ㆍ수다']);
const again = syncOrder(fresh, afterApply(base, now, fresh, { failed: new Set(), made, order: false, roleOrder: false }), 'changed', true, newId).order;
assert.deepEqual(apply(again).do.end, {}); assert.equal(asked.length, requests, 'the second time nothing is left to do');
console.log(JSON.stringify({ changes: diff.count, risks: risks.length, steps, requests, log: text.title }));
