/**
 * A design as somebody else is shown it: as plain values, as a table of who sees what, through the eyes of some roles,
 * and what of it Discord would refuse. And a draft on the server as it is now.
 */
import { isArchiveName } from './archive-name.mjs';
import { refusedChanges } from './apply-rules.mjs';
import { MAX_NAME, cut, discordChannelName } from './channel-name.mjs';
import { RISKY } from './danger.mjs';
import { bothOf, kindFault, lookFault, settingFault } from './design-actions.mjs';
import { EVERYONE, LIMITS, cleanDesign, diffDesign, isEveryone, rebase, rolesInOrder } from './editor-model.mjs';
import { CHANNEL_SETTINGS, ROLE_SETTINGS } from './features/shapes.mjs';

/** @typedef {import('./ports.d.ts').ServerNow} ServerNow */

/**
 * A server in the words of the editor, from its channels and roles in the words of core/describe.mjs: what the web makes
 * of GET /details and GET /management-category (`fetchServer` in utils/editor-server.ts), without the settings of bots.
 * @param {{ id: string, channels: any[], roles: any[], archive: string | null, kept?: { channelId: string, parentId?: string | null, parentName?: string | null, permissionOverwrites: any[], parentOverwrites?: any[] | null }[] }} server
 *   `kept`: what is remembered of the channels in the archive (archivedWords in core/archive-memory.mjs)
 */
export function readServer({ id, channels, roles, archive, kept = [] }) {
  // Without @everyone it is no server that was read, and a draft laid over it would lose everything.
  if (!roles.some((r) => r.id === id)) throw new Error('a server without @everyone was read');
  const design = cleanDesign({ channels, roles }, id), was = new Map(kept.map((k) => [String(k.channelId), k]));
  const rows = cleanDesign({ channels: kept.flatMap((k) => [{ id: k.channelId, permissionOverwrites: k.permissionOverwrites }, { id: `${k.channelId}/parent`, permissionOverwrites: k.parentOverwrites ?? undefined }]) }, id), own = new Map(rows.channels.map((c) => [c.id, c.permissionOverwrites]));
  return {
    ...design, channels: design.channels.map((c) => {
      const k = archive && c.parentId === archive ? was.get(c.id) : undefined;
      return k ? { ...c, archived: { parentId: k.parentId ?? undefined, parentName: k.parentName ?? undefined, permissionOverwrites: own.get(c.id) ?? [], parentOverwrites: own.get(`${c.id}/parent`) } } : c;
    }),
  };
}

const CHANNEL = ['id', 'name', 'type', 'parentId', 'position', ...Object.keys(CHANNEL_SETTINGS), 'permissionOverwrites', 'isSynced'], ROLE = ['id', 'name', 'position', 'permissions', ...Object.keys(ROLE_SETTINGS), 'people', 'managed', 'iconUrl'];
const ARCHIVED = ['parentId', 'parentName', 'afterId', 'permissionOverwrites', 'parentOverwrites'];
const pick = (x, names) => Object.fromEntries(names.filter((k) => x[k] !== undefined).map((k) => [k, x[k]]));
/** Only what core/features/shapes.mjs says of a design: what is answered, and what is kept of a draft. */
export const plainDesign = ({ channels, roles }) => ({
  channels: channels.map((c) => ({ ...pick(c, CHANNEL), parentId: c.parentId ?? null, ...(c.archived && { archived: pick(c.archived, ARCHIVED) }) })),
  roles: roles.map((r) => pick(r, ROLE)),
});

/**
 * A draft on the server of now, as the web lays kept work over a server that has changed: what the person changed stays
 * his, the rest is the server's. Reading does not write that down; the next change of the draft does, and the server it
 * was laid on is what the draft is made from after that.
 * @param {{ design: any, server: any }} draft @param {any} live
 */
export function onServer(draft, live) {
  const moved = !!draft.server && diffDesign(draft.server, live).count > 0;
  return { design: moved ? rebase(draft.server, draft.design, live) : draft.design, moved };
}

// ── who sees what ──
const VOICES = ['voice', 'stage'];
/** What somebody with these roles may do in a channel, as Discord decides it (core/preview-permissions.mjs says it for one role). */
function eyesOf(design) {
  const general = new Map(design.roles.map((r) => [isEveryone(r) ? EVERYONE : r.id, new Set(r.permissions)])), all = general.get(EVERYONE) ?? new Set();
  /** @param {string[]} ids  without @everyone */
  return (ids) => {
    const own = ids.map((id) => general.get(id)).filter(Boolean), has = (p) => all.has(p) || own.some((s) => s.has(p)), boss = has('ADMINISTRATOR'), base = new Map();
    /** @param {Map<string, any>} rows  of the channel, by whom they are for */
    return (rows) => {
      const theirs = ids.map((id) => rows.get(id)).filter(Boolean), forAll = rows.get(EVERYONE);
      const may = (p) => {
        if (boss) return true;
        if (!base.has(p)) base.set(p, has(p));
        let yes = base.get(p);
        if (forAll?.deny?.includes(p)) yes = false;
        if (forAll?.allow?.includes(p)) yes = true;
        if (theirs.some((r) => r.deny?.includes(p))) yes = false;
        if (theirs.some((r) => r.allow?.includes(p))) yes = true;
        return yes;
      };
      // Who cannot see a channel can do nothing in it.
      const sees = may('VIEW_CHANNEL');
      return { sees, may: (p) => sees && may(p) };
    };
  };
}
const rowsOf = (c) => new Map((c.permissionOverwrites ?? []).map((o) => [o.id, o]));
const spot = (c) => ({ id: c.id, name: c.name, type: c.type, parentId: c.parentId ?? null });
/** Writing in a text channel or a board, speaking in a voice channel; in a category there is nothing to write. */
const writesIn = (c, it) => (c.type === 'category' ? false : VOICES.includes(c.type) ? it.may('CONNECT') && it.may('SPEAK') : it.may('SEND_MESSAGES'));

/** Channels and roles as a table. @param {any} design @param {Pick<ServerNow, 'design' | 'people'>} server */
export function showDesign(design, { design: live, people }) {
  const roles = rolesInOrder(design.roles), eyes = eyesOf(design), looks = roles.map((r) => [r.id, eyes(isEveryone(r) ? [] : [r.id])]), here = new Map(live.roles.map((r) => [r.id, r.people ?? null]));
  const everybody = people.known ? people.groups.reduce((n, g) => n + g.n, 0) : null;
  return {
    channels: design.channels.map((c) => {
      const rows = rowsOf(c), seen = looks.map(([id, look]) => [id, look(rows)]).filter(([, it]) => it.sees);
      return { ...spot(c), open: seen.some(([id]) => id === EVERYONE), sees: seen.map(([id]) => id), writes: seen.filter(([, it]) => writesIn(c, it)).map(([id]) => id) };
    }),
    // Nobody has a role yet that is only in the draft.
    roles: roles.map((r) => ({ id: r.id, name: r.name, people: isEveryone(r) ? everybody : here.has(r.id) ? here.get(r.id) : 0, risky: RISKY.filter((p) => r.permissions.includes(p)), managed: !!r.managed })),
  };
}

/** What somebody sees who has these roles together. @param {any} design @param {string[]} roles  each of them is in the design */
export function viewDesign(design, roles) {
  const look = eyesOf(design)(roles.filter((id) => id !== EVERYONE));
  return {
    channels: design.channels.map((c) => {
      const it = look(rowsOf(c)), voice = VOICES.includes(c.type);
      // Whoever cannot go into a voice channel cannot write beside it either.
      return { ...spot(c), sees: it.sees, writes: c.type !== 'category' && it.may('SEND_MESSAGES') && (!voice || it.may('CONNECT')), ...(voice && { connects: it.may('CONNECT') }) };
    }),
  };
}

// ── what would be refused ──
/** Why something is not applied: the words of the web (editor:apply.why in i18n/locales/ko/editor.json) for the codes of core/apply-rules.mjs and of an apply. */
export const WHY = {
  50013: '봇에게 이 일을 할 권한이 없습니다. 디스코드 서버 설정에서 DIStudio 역할에 ‘채널 관리하기’와 ‘역할 관리하기’를 켜 주세요.',
  50074: '커뮤니티 서버에 꼭 있어야 하는 채널이라 지울 수 없습니다. 디스코드의 커뮤니티 설정에서 먼저 다른 채널로 바꿔 주세요.',
  30005: '역할이 250개로 꽉 찼습니다. 쓰지 않는 역할을 지워 주세요.',
  aboveBot: '봇보다 위에 있는 역할입니다. 디스코드 서버 설정의 역할 목록에서 DIStudio를 더 위로 올려 주세요.',
  hiddenOrder: '봇이 볼 수 없는 채널이 있어 순서는 바꿀 수 없습니다. DIStudio 역할이 모든 채널을 볼 수 있게 해 주세요.',
  noParent: '들어갈 카테고리가 없거나 만들지 못해 함께 멈췄습니다.',
  lacksPermission: '역할을 만들거나 바꾸려면 디스코드에서 내게 「역할 관리하기」 권한이 있어야 합니다.',
  roleManaged: '봇이나 연동이 만든 역할은 디스코드에서만 바꿀 수 있습니다.',
  roleNotBelow: '내 가장 높은 역할보다 아래에 있는 역할만 바꾸거나 옮길 수 있습니다.',
  roleBeyondYou: '내게 없는 권한은 줄 수 없어 이 권한은 뺍니다: {{perms}}',
  needChannels: '채널을 바꾸려면 디스코드에서 내게 「채널 관리하기」 권한이 있고, 그 채널을 볼 수 있어야 합니다.',
  rowsNeedRoles: '채널 권한은 그대로 둡니다. 바꾸려면 디스코드에서 내게 「역할 관리하기」 권한이 있어야 합니다.',
  rowsBeyondYou: '채널 권한은 그대로 둡니다. 내게 없는 권한은 켜거나 끌 수 없습니다.',
  newNeedsRoles: '권한을 따로 정한 채널이라 만들지 않습니다. 디스코드에서 내게 「역할 관리하기」 권한이 있어야 합니다.',
  newBeyondYou: '내게 없는 권한을 정해 둔 채널이라 만들지 않습니다.',
};
/** The editor shows the permissions beside these words; whoever has only the words is told where they stand. */
const WHERE = { rowsBeyondYou: ' 내 권한은 server.get의 me에 있습니다.', newBeyondYou: ' 내 권한은 server.get의 me에 있습니다.' };
const wordsOf = ({ code, lacks }) => (WHY[code] ?? code).replace('{{perms}}', (lacks ?? []).join(', ')) + (WHERE[code] ?? '');
const MANY = 500;

/**
 * What of a draft would not be applied, and why: Discord's own limits, then what the bot or the person may not do. Only
 * what the draft changes is looked at: what stands in Discord already has been taken by it.
 * @param {any} design @param {ServerNow} server  with `may`
 */
export function checkDesign(design, server) {
  const { design: live } = server, diff = diffDesign(live, design), problems = [];
  const say = (what, it, code, why) => problems.push({ what, ...(it && { id: it.id, ...(it.name && { name: cut(it.name) }) }), code, why: why ?? wordsOf({ code }) });
  const inside = (list) => { const n = new Map(); for (const c of list) if (c.parentId) n.set(c.parentId, (n.get(c.parentId) ?? 0) + 1); return n; };

  const categories = (list) => list.filter((c) => c.type === 'category').length, n = categories(design.channels), before = inside(live.channels);
  if (design.channels.length > LIMITS.channels) say('channel', null, 'channels', `채널이 ${design.channels.length}개입니다. 한 서버에는 ${LIMITS.channels}개까지 만들 수 있습니다.`);
  if (n > LIMITS.categories && n > categories(live.channels)) say('channel', null, 'categories', `카테고리가 ${n}개입니다. 한 서버에는 ${LIMITS.categories}개까지 만들 수 있습니다.`);
  for (const [id, count] of inside(design.channels)) if (count > LIMITS.perCategory && count > (before.get(id) ?? 0)) say('channel', design.channels.find((c) => c.id === id), 'perCategory', `이 카테고리에 채널이 ${count}개입니다. ${LIMITS.perCategory}개까지 넣을 수 있습니다.`);
  if (design.roles.length > 251) say('role', null, '30005');

  for (const { kind, before: old, after: c, fields } of diff.channels) {
    if (kind === 'removed') {
      if (server.needed.includes(old.id)) say('channel', old, '50074');
      if (old.id === server.archive || old.parentId === server.archive) say('channel', old, 'archive', 'DIStudio 보관함과 그 안의 채널은 초안에서 지우지 않습니다.');
      continue;
    }
    const added = kind === 'added', changed = added ? Object.keys(CHANNEL_SETTINGS) : fields.filter((f) => Object.hasOwn(CHANNEL_SETTINGS, f));
    if (added || fields.includes('type')) { const why = kindFault(c.type, server); if (why) say('channel', c, 'type', why); }
    if (added || fields.includes('name')) {
      if (!c.name.trim() || c.name.length > MAX_NAME || !discordChannelName(c.name, c.type)) say('channel', c, 'name', `이름은 1자에서 ${MAX_NAME}자까지이고, 디스코드가 받는 글자가 있어야 합니다.`);
      if (c.type === 'category' && isArchiveName(c.name) && c.id !== server.archive) say('channel', c, 'name', 'DIStudio 보관함의 이름은 다른 카테고리에 쓸 수 없습니다.');
    }
    // A new channel may carry what is usual everywhere: that is not a setting somebody made.
    for (const f of changed) if (c[f] != null && (!added || !usual(f, c[f]))) { const why = settingFault(f, c[f], c.type, server); if (why) say('channel', c, f, why); }
  }
  for (const { kind, after: r, fields } of diff.roles) {
    if (kind === 'removed') continue;
    if ((kind === 'added' || fields.includes('name')) && (!r.name.trim() || r.name.length > MAX_NAME)) say('role', r, 'name', `이름은 1자에서 ${MAX_NAME}자까지입니다.`);
    for (const f of kind === 'added' ? Object.keys(ROLE_SETTINGS) : fields.filter((k) => Object.hasOwn(ROLE_SETTINGS, k))) { const why = lookFault(f, r, server); if (why) say('role', r, f, why); }
  }

  const no = refusedChanges(diff, live, design, bothOf(server.may)), all = new Map([...diff.channels, ...diff.roles].map((d) => [(d.after ?? d.before).id, d.after ?? d.before]));
  for (const [what, list] of [['channel', no.channels], ['role', no.roles]]) for (const [id, r] of list) say(what, all.get(id), r.code, wordsOf(r));
  if (server.hidden.length && diff.channels.some((d) => d.kind === 'added' || d.fields.includes('order') || d.fields.includes('parentId'))) say('channelOrder', null, 'hiddenOrder');
  else if (no.channelOrder) say('channelOrder', null, no.channelOrder.code, wordsOf(no.channelOrder));
  if (no.roleOrder) say('roleOrder', null, no.roleOrder.code, wordsOf(no.roleOrder));
  return { fine: problems.length === 0, problems: problems.slice(0, MANY), more: problems.length > MANY };
}
/** What describeChannel says of every channel, whatever its kind. */
const usual = (field, value) => value === '' || value === false || value === 0 || (field === 'bitrate' && value === 64_000) || (field === 'videoQualityMode' && value === 'auto') || (Array.isArray(value) && !value.length);
