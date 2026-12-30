/**
 * What the bot really does with the settings of each feature, and when a change of them is surely harmless. Everything
 * else asks the owner of the server. Read from server-utils/discord (interaction-handler, event-listeners, server-log)
 * and from what bot.deploy posts; a new feature or a new use of a setting there belongs into HARMLESS here.
 *
 * It is never one row alone that counts. A posted panel goes on working when its feature is switched off, and goes by the
 * settings of its own channel or by the newest there are; levels and attendance pay coins, coins buy what the shop sells,
 * and a level gives the roles of the row that speaks for the channel in which it is reached, and of no other.
 *
 * @typedef {{ channel: string, on: boolean, settings: any, at?: string | null }} Row  `at`: when it was saved; without it, now
 * @typedef {{ level: Row[], attendance: Row[], economy: Row[], shop: any[], posted: { attendance?: string[], economy?: string[] } }} Money  `posted`: the channels where a panel was put up
 */
import { RESERVED_COMMANDS, commandName, savedByNewWindow, wholeNumber } from './bot-rules.mjs';
import { shopWrites } from './bot-feature-sync.mjs';
import { WHOLE_SERVER } from './bot-settings.mjs';
import { canonicalText } from './canonical.mjs';
import { rolesHanded } from './own-ids.mjs';
import { openedBy } from './reach.mjs';

const own = (table, key) => (table && Object.hasOwn(table, key) ? table[key] : undefined);
const list = (v) => (Array.isArray(v) ? v : []), chosen = (v) => (list(v).length ? v : null);
const on = (rows) => rows.filter((r) => r.on);
const rolesIn = (value) => [...rolesHanded(value).give];
/** Where old settings name roles twice, the bot reads the one name and never looks at the other. */
const READS = {
  verify: (c) => [c.verifyRoleId || c.buttons?.[0]?.addRoleIds?.[0]].filter(Boolean).map(String),
  autorole: (c) => list(c.roleIds || c.autoRoles).filter((id) => typeof id === 'string'),
};
/** The roles that a feature gives and takes by these settings: what it reads, and not all that they name. @param {string} feature @param {any} settings @returns {{ give: Set<string>, take: Set<string> }} */
export const handsOut = (feature, settings) => (Object.hasOwn(READS, feature) ? { give: new Set(READS[feature](settings ?? {})), take: new Set() } : rolesHanded(settings));

// ── coins and levels ──
/** What a panel pays or takes, by the settings it goes by. */
const PAYS = {
  attendance: (c) => { const n = savedByNewWindow(c); return { points: Math.min(Math.max(1, Math.floor(Number(c.rewardPoints) || 10)), 1000), streak: n ? wholeNumber(c.streakBonus, 0, 100, 5) : Math.min(Math.max(0, Math.floor(Number(c.streakBonus) || 5)), 100) }; },
  // Only settings of the new window have buttons to buy with.
  economy: (c) => ({ daily: savedByNewWindow(c) ? wholeNumber(c.dailyReward, 1, 100_000, 100) : 100, bet: Math.max(1, Math.floor(Number(c.gambleBet) || 100)), open: savedByNewWindow(c) ? 1 : 0 }),
};
/** The least and the most that a panel pays which goes by one of these rows; without any, by the numbers of the bot itself. @param {string} feature @param {Row[]} by */
export function paysBy(feature, by) {
  const all = (by.length ? by : [{ settings: {} }]).map((r) => PAYS[feature](r.settings ?? {})), of = (f) => Object.fromEntries(Object.keys(all[0]).map((k) => [k, f(...all.map((p) => p[k]))]));
  return { least: of(Math.min), most: of(Math.max) };
}
/** Behind every time that is written down. */
const NOW = '~';
/** Somewhere that no setting and no list names. The web has put up panels that nobody wrote down, so one may stand there. */
const ELSEWHERE = '';
/** The rows whose settings a panel in this channel may go by (panelConfig of the bot): its own, else the newest there are, those that are on first. Several only when they are of the same second. @param {Row[]} rows @param {string} channel */
export function speaking(rows, channel) {
  const mine = rows.filter((r) => r.channel === channel); if (mine.length) return mine;
  const lit = rows.some((r) => r.on) ? on(rows) : rows, when = (r) => (r.at === undefined ? NOW : r.at ?? ''), newest = lit.reduce((t, r) => (when(r) > t ? when(r) : t), '');
  return lit.filter((r) => when(r) === newest);
}
/**
 * Could a panel pay more than it did? In a channel with settings of its own that is asked of these, and wherever else one may
 * stand of those that speak for it. `posting`: a panel goes up there now, and `sure`: it stood there already. `loose`: which of
 * the rows after it will stay, and which will be the newest, is not known.
 */
function paysMore(feature, was, is, posted, posting, loose) {
  const pays = (by) => (by.length ? by : [{ settings: {} }]).map((r) => PAYS[feature](r.settings ?? {})), after = (p) => (loose && !is.some((r) => r.channel === p) ? is : speaking(is, p));
  return [ELSEWHERE, ...new Set([...was, ...is].map((r) => r.channel).concat(posted, posting?.channel ?? []))].some((p) => {
    const stood = posting?.channel === p ? posting.sure : p === ELSEWHERE || was.some((r) => r.channel === p) || posted.includes(p);
    const before = stood ? pays(speaking(was, p)) : null; return pays(after(p)).some((a) => Object.keys(a).some((k) => a[k] > (before ? Math.min(...before.map((b) => b[k])) : 0)));
  });
}

/** What a message brings by this row: the experience, and from which level on it gives which roles. The bot stops at the first empty entry of the list. */
export function earnedBy({ settings }) {
  const said = settings?.expItems?.msg?.value || 2, plain = typeof said === 'number', all = list(settings?.levelRoles), end = all.findIndex((r) => r == null), roles = new Map();
  for (const r of end < 0 ? all : all.slice(0, end)) { const from = Math.max(1, Math.ceil(Number(r.level))); if (typeof r.roleId === 'string' && from < (roles.get(r.roleId) ?? Infinity)) roles.set(r.roleId, from); }
  // Added to a text, experience becomes a longer text: nobody can say how much that is.
  return { said: canonicalText(said), least: plain ? said : 0, most: plain ? said : Infinity, roles };
}
/** What was surely to be had, whichever of these spoke; without any, nothing. */
function surely(by) {
  if (by.length < 2) return by[0] ?? { said: null, least: 0, roles: new Map() };
  const roles = new Map(by[0].roles); for (const { roles: its } of by.slice(1)) for (const [id, from] of roles) if (its.has(id)) roles.set(id, Math.max(from, its.get(id))); else roles.delete(id);
  return { said: by.every((b) => b.said === by[0].said) ? by[0].said : null, least: Math.min(...by.map((b) => b.least)), roles };
}
/** More than this is not worked out: then everything counts as easier. */
const MOST_WORK = 3_000_000;
/**
 * For a message counts the first row that covers its channel, with its experience and its roles; which is the first is not known, only
 * that two rows that both stay keep their order (`loose`: not even that). So for every sort of channel: what was surely to be had there,
 * and what may be had now? `faster`: more experience somewhere, and that counts everywhere; `roles`: to be had where they were not, or from a lower level on.
 * @param {Row[]} was @param {Row[]} is @param {Record<string, { parent?: string | null }>} channels @param {boolean} [loose]
 */
function rising(was, is, channels, loose) {
  const read = (rows) => on(rows).map((r, no) => ({ no, channel: r.channel, where: savedByNewWindow(r.settings) && list(r.settings.targetChannels).length ? new Set(r.settings.targetChannels) : null, brings: earnedBy(r) }));
  const before = read(was), after = read(is), named = [...new Set([...before, ...after].flatMap((r) => [...(r.where ?? [])]))], strange = named.filter((id) => !Object.hasOwn(channels, id)), roles = new Set();
  // A list covers a channel by its own name or by that of its category, and a thread by its channel. What is no channel here may be a thread of any.
  const places = [[], ...named.map((id) => [id]), ...Object.entries(channels).flatMap(([id, c]) => (c.parent ? [[id, c.parent]] : []))];
  if ((places.length + strange.length * named.length) * [...before, ...after].reduce((n, r) => n + 1 + r.brings.roles.size, 1) > MOST_WORK) return { faster: true, roles };
  for (const id of strange) for (const other of named) if (other !== id) places.push([id, other]);
  let faster = false; const seen = new Set();
  for (const place of places) {
    const covers = (r) => !r.where || place.some((id) => r.where.has(id)), had = before.filter(covers), has = after.filter(covers);
    const alike = [had, has].map((rows) => rows.map((r) => r.no).join()).join('|'); if (seen.has(alike)) continue; seen.add(alike);
    const stay = new Set(has.map((r) => r.channel)), there = new Map(had.map((r) => [r.channel, r.brings])), gone = had.filter((r) => !stay.has(r.channel)).map((r) => r.brings), any = surely(had.map((r) => r.brings));
    // One that did not speak here may stand before all; one that did stands behind those that stay, unless it was the first before.
    const left = gone.length ? surely(gone) : null;
    for (const r of has) {
      const self = loose ? undefined : there.get(r.channel), b = self ? surely(left ? [self, left] : [self]) : any, a = r.brings;
      if (a.said !== b.said && a.most > b.least) faster = true;
      for (const [id, from] of a.roles) if (!(b.roles.get(id) <= from)) roles.add(id);
    }
  }
  return { faster, roles };
}
const sold = (shop) => shop.filter((i) => i.role_id).map((i) => String(i.role_id));
/** So many things of the shop are shown, the cheapest first and what costs nothing among them; the others cannot be bought. */
const SHOWN = 25;
const thing = (i) => i.id ?? i.name;
/** Roles that are to be had for less than before, or where they were not, or of which there are more. `restocked`: names whose number was written anew */
function cheaper(was, is, restocked = new Set()) {
  const old = new Map(was.map((i) => [thing(i), i])), goods = (shop) => canonicalText(shop.map((i) => [thing(i), i.price ?? null, i.stock ?? null])), sells = (i) => i.price > 0;
  // What stands behind them is shown once one of those before it goes.
  const shown = was.length <= SHOWN || goods(was) === goods(is) ? null : new Set([...was].sort((a, b) => (a.price ?? -Infinity) - (b.price ?? -Infinity) || a.id - b.id).slice(0, SHOWN).map(thing));
  return is.filter((i) => { const o = old.get(thing(i)); return i.role_id && !(o && String(o.role_id) === String(i.role_id) && sells(o) && i.price >= o.price && !restocked.has(i.name) && (!shown || shown.has(thing(o)))); }).map((i) => String(i.role_id));
}
/** The shop once these settings are saved and on (server-utils/shared/bot-feature-sync.mjs writes it so). */
export function shopAfter(shop, config, old) {
  const writes = shopWrites(config, old); if (!writes) return { shop, restocked: new Set() };
  const is = shop.filter((i) => !writes.remove.includes(i.name));
  for (const i of writes.items) { const at = is.findIndex((o) => o.name === i.name); is[at < 0 ? is.length : at] = { ...is[at], name: i.name, price: i.price, role_id: i.role, ...(i.restock && { stock: i.stock }) }; }
  return { shop: is, restocked: new Set(writes.items.filter((i) => i.restock && i.stock !== 0).map((i) => i.name)) };
}

/**
 * The roles that people come to more easily than before: by coins, and by levels. Whoever changes the settings has to be
 * allowed to give them, and the owner is asked. @param {Money} was @param {Money} is
 * @param {{ channels?: Record<string, { parent?: string | null }>, posting?: { feature: string, channel: string, sure: boolean }, restocked?: Set<string>, richer?: boolean, higher?: boolean, loose?: string[] }} [how]  `channels`: those of the server, with their category; `posting`: the panel that goes up with it, and whether it surely stands there already; `richer`, `higher`: people are given coins, or experience; `loose`: features whose rows are written anew, some perhaps not and in no known order
 * @returns {{ coins: string[], levels: string[] }}
 */
export function easierRoles(was, is, { channels = {}, posting, restocked, richer = false, higher = false, loose = [] } = {}) {
  const up = rising(was.level, is.level, channels, loose.includes('level')), faster = higher || up.faster, more = richer || faster || ['attendance', 'economy'].some((f) => paysMore(f, was[f], is[f], is.posted[f] ?? [], posting?.feature === f ? posting : null, loose.includes(f)));
  const levels = faster ? on(is.level).flatMap((r) => [...earnedBy(r).roles.keys()]) : [...up.roles];
  return { coins: [...new Set(more ? sold(is.shop) : cheaper(was.shop, is.shop, restocked))].sort(), levels: [...new Set(levels)].sort() };
}

// ── what runs already ──
const SHAPE = {
  verify: READS.verify, autorole: (c) => READS.autorole(c).sort(),
  reaction_role: (c) => list(c.buttons).map((b) => [list(b?.addRoleIds).map(String).sort(), list(b?.removeRoleIds).map(String).sort()]), ticket: (c) => [staffOf(c).sort(), c.categoryId || c.targetCategoryId || null],
  level: (c) => list(c.levelRoles).map((r) => [r?.level ?? null, r?.roleId ?? null]), economy: (_c, shop) => shop.filter((i) => i.role_id).map((i) => [i.name, String(i.role_id), i.price]).sort(),
};
/** These hand something out by a message with buttons, which keeps what it was put up with. */
export const PANELS = ['verify', 'reaction_role', 'ticket', 'attendance', 'economy'];
/**
 * Does it hand out the same, to the same people, for the same, in the same channel, as what is saved there and on? Then it needs no
 * yes. For a panel that goes up: only when it surely stands there and was put up with the same. Its words may be others.
 * @param {string} feature @param {{ old?: { on: boolean, settings: any }, row: Row, was: any[], is: any[], deploy: boolean, panel?: { settings: any } | null }} at  `was`, `is`: the shop
 */
export function runsAsIs(feature, { old, row, was, is, deploy, panel }) {
  const shape = Object.hasOwn(SHAPE, feature) ? SHAPE[feature] : null; if (!shape || !old?.on || !row.on) return false;
  const now = canonicalText(shape(row.settings, is)); if (canonicalText(shape(old.settings, was)) !== now) return false;
  return !deploy || !PANELS.includes(feature) || (!!panel && (feature === 'economy' || canonicalText(shape(panel.settings, is)) === now));
}

// ── what acts on people, or on what they write ──
/** Settings may name another channel than the one they are saved for, and the bot goes by that (getBotConfigs in server-utils/discord/bot-runtime.mjs). @param {Row} row */
export const spotOf = ({ channel, settings }) => { const said = own(settings, 'channelId'); return said === undefined ? channel : said; };
/** Which roles somebody has, and nicknames, are seen by everybody anyway. Who comes and goes is not: with it stands who threw him out and why, and by whose invitation he came. */
const SEEN_BY_ALL = ['역할', '닉네임'], LOGGED = ['출입', '메시지', '역할', '닉네임'];
export const logOf = (r) => { const { settings: c = {} } = r, n = savedByNewWindow(c); return { channel: spotOf(r), types: [...(c.logTypes ?? LOGGED)].sort(), n, ...(n && { text: c.monitorAllText !== false || list(c.targetTextChannels), voice: c.monitorAllVoice !== false || list(c.targetVoiceChannels) }) }; };
/** Does it write down what not everybody sees anyway? */
export const isLoud = (r) => logOf(r).types.some((t) => !SEEN_BY_ALL.includes(t));
/** Is it closed to everybody but administrators? They see what the log is about as well. */
function onlyAdministrators(channel, { server, roles, rows }) {
  const c = own(rows?.channels, channel);
  return !!c && !!roles && c.rows.some((r) => r.id === server && r.deny.includes('VIEW_CHANNEL')) && c.rows.every((r) => !r.allow.includes('VIEW_CHANNEL') || own(roles, r.id)?.permissions.includes('ADMINISTRATOR'));
}
export const filterOf = ({ channel, settings: c = {} }) => {
  const n = savedByNewWindow(c);
  return {
    channel, profanity: c.filterProfanity !== false && (c.profanityWords || true), spam: c.filterSpam !== false && [c.spamPeriod || 5, c.spamCount || 5], mention: !!c.filterMention && [c.mentionPeriod || 10, c.mentionCount || 5], links: !!c.filterLinks, invites: c.filterInvites !== false, files: !!c.filterFiles, images: !!c.filterImages,
    own: n ? list(c.customFilters).map((r) => [r?.keyword, r?.matchType ?? null, r?.action ?? null]) : [], where: n ? chosen(c.targetChannels) : null,
  };
};
export const roomOf = (r) => { const { settings: c = {} } = r; return { channel: spotOf(r), in: (savedByNewWindow(c) && c.targetCategoryId) || null }; };
const staffOf = (c) => list(c?.supportRoleIds || c?.adminRoles).map(String);
/** What the rows of the one list do and those of the other do not. */
const newIn = (is, was, of) => { const had = new Set(was.map((r) => canonicalText(of(r)))); return is.filter((r) => !had.has(canonicalText(of(r)))); };
/** The bot calls whoever is named by his number in the answer to a command. */
const CALLS = /<@!?\d+>/;

/**
 * By feature: why a change is not surely harmless, as keys of WHY; [] when it is. What hands out roles, takes something
 * out of a list, or brings people coins and levels is counted beside this, for all features alike.
 * @type {Record<string, (at: { was: Row[], is: Row[], row: Row, old?: any, asIs?: boolean, now: any }) => string[]>}
 */
export const HARMLESS = {
  // The number in a name: nothing happens until it is posted, and for that the person has to be allowed to rename the channel (server-utils/ai/manage.mjs).
  stats_total: () => [], stats_user: () => [], stats_bot: () => [],
  // Writes what it hears into its channel, whoever reads there. Going silent is no harmless thing either.
  log({ was, is, now }) {
    const real = (rows) => on(rows).filter((r) => spotOf(r) !== WHOLE_SERVER);
    return [...(newIn(real(is), real(was), logOf).some((r) => isLoud(r) && !onlyAdministrators(spotOf(r), now)) ? ['log'] : []), ...(newIn(real(was), real(is), logOf).some(isLoud) ? ['logLess'] : [])];
  },
  // Whoever enters gets a room in which he manages the channel and moves people.
  voice_gen: ({ was, is }) => (newIn(on(is), on(was), roomOf).length ? ['room'] : []),
  // Experience, coins and the roles of the levels: easierRoles.
  level: () => [], attendance: () => [], economy: () => [],
  // Buttons that give a role and take one: counted as handed out, unless they stand there already (runsAsIs).
  verify: () => [], reaction_role: () => [],
  // A role may shut its holder out: who comes in and no longer gets it sees more.
  autorole({ was, is, now }) {
    const of = (rows) => [...new Set(on(rows).flatMap((r) => [...handsOut('autorole', r.settings).give]))], before = of(was), after = of(is);
    if (before.every((id) => after.includes(id))) return [];
    if (!now.roles || !now.rows) return ['autoroleLess'];
    const { known, opens, gains } = openedBy([[before, after]], now.server, now);
    return known && !opens.length && !gains.length ? [] : ['autoroleLess'];
  },
  // Whoever looks after tickets reads what people write there in private, and may delete it.
  ticket: ({ row, asIs }) => (row.on && !asIs && staffOf(row.settings).length ? ['staff'] : []),
  // Deletes what people write, and silences whoever does it three times; switched off it lets everything through.
  filter: ({ was, is }) => (newIn(on(is), on(was), filterOf).length || newIn(on(was), on(is), filterOf).length ? ['filter'] : []),
  // Says once more, and aloud, what anybody writes there.
  tts: ({ was, is }) => (newIn(on(is), on(was), spotOf).length ? ['tts'] : []),
  // Links to new videos; it calls nobody (server-utils/routes/youtube.mjs).
  youtube: () => [],
  // Answers whoever types it. Two names delete messages instead.
  custom_commands({ row, old }) {
    if (!row.on) return [];
    const had = new Set(old?.on ? list(old.settings.commands).map((c) => `${commandName(c?.name)} ${c?.response}`) : []), more = list(row.settings.commands).filter((c) => !had.has(`${commandName(c?.name)} ${c?.response}`));
    return [...(more.some((c) => CALLS.test(String(c?.response))) ? ['calls'] : []), ...(more.some((c) => RESERVED_COMMANDS.includes(commandName(c?.name))) ? ['cleans'] : [])];
  },
  // Plays nothing yet: it can only be switched off.
  music: () => [],
};
/** For the owner, a line for each reason. */
export const WHY = {
  log: '이 채널을 볼 수 있는 사람은 닫힌 채널의 글이나 사람들에게 한 처벌도 이 기록으로 읽을 수 있게 됩니다.',
  logLess: '지금까지 적던 기록 가운데 일부를 더는 적지 않습니다.',
  room: '음성 채널에 들어온 사람마다 새 방을 만들어 주고, 그 방에서 채널을 관리하고 사람을 옮길 수 있게 합니다.',
  autoroleLess: '들어오는 사람이 더는 받지 않게 되는 역할이 있어서, 그 사람들에게 닫힌 채널이 보일 수 있습니다.',
  filter: '걸린 글은 바로 지워지고, 세 번 걸린 사람은 5분 동안 말하지 못합니다. 경고만 하는 규칙은 걸릴 때마다 쓴 사람에게 개인 메시지를 보냅니다. 바뀐 규칙이 모든 멤버에게 바로 쓰입니다.',
  tts: '이 채널에 누가 쓰든 봇이 그 글을 다시 올리고 소리로 읽습니다.',
  calls: '명령어의 답이 정해 둔 사람을 부릅니다.',
  cleans: '메시지를 한꺼번에 지우는 명령어가 들어 있습니다.',
};
export { staffOf };
/** All that look after tickets by these settings. @param {any[]} settings */
export const staffIn = (settings) => [...new Set(settings.flatMap(staffOf))].sort();
/** The reason that stands for all a feature does, where it is told of the whole of it. */
const DOES = { log: 'log', voice_gen: 'room', filter: 'filter', tts: 'tts' };

// ── a whole backup ──
const read = (config) => { if (typeof config !== 'string') return config && typeof config === 'object' ? config : {}; try { const v = JSON.parse(config); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
/**
 * What a file would bring about: the features that are on in it, the roles they hand out, and those that people come to
 * more easily because of it. @param {any} file @param {{ mode: string, sections?: string[] | null }} how @param {Money} saved @param {Record<string, { parent?: string | null }>} [channels]
 * @returns {{ on: string[], give: string[], take: string[], coins: string[], levels: string[], staff: string[], why: string[], rows: { feature: string, channel: string, on: boolean, settings: any }[] | null }}  `rows`: the settings in it, null when there are none; `why`: what the features that are on in it do to people, as keys of WHY
 */
export function broughtBy(file, { mode, sections }, saved, channels = {}) {
  const part = (id) => (!sections?.length || sections.includes(id) ? own(file, id) : undefined), filled = (v) => list(v).length > 0, plain = (rows) => list(rows).filter((r) => r && typeof r === 'object');
  const rows = plain(part('bot_configs')).map((r) => ({ channel: String(r.channel_id), feature: String(r.feature_type), on: !!Number(r.is_enabled ?? 1), settings: read(r.config) })), economy = part('economy') ?? {}, replace = mode === 'replace';
  // Some rows of the file may be left out, and then what is saved there stays.
  const mine = (feature) => rows.filter((r) => r.feature === feature), after = (feature) => [...(replace && Array.isArray(part('bot_configs')) ? [] : saved[feature]), ...mine(feature)];
  const goods = plain(economy.shop).map((i) => ({ name: i.item_name, price: Number(i.price) || 0, role_id: i.role_id })), names = new Set(goods.map((i) => i.name)), brings = ['balances', 'shop', 'transactions'].some((k) => filled(economy[k]));
  const shop = [...(replace && brings && goods.length ? [] : saved.shop.filter((i) => !names.has(i.name))), ...goods], is = { level: after('level'), attendance: after('attendance'), economy: after('economy'), shop, posted: saved.posted };
  const easier = easierRoles(saved, is, { richer: filled(economy.balances) || filled(economy.transactions) || filled(part('attendance')), higher: filled(part('levels')), restocked: names, channels, loose: ['level', 'attendance', 'economy'].filter((f) => mine(f).length) }), handed = rolesHanded([on(rows).map((r) => r.settings), goods]);
  const lit = on(rows), features = [...new Set(lit.map((r) => r.feature))];
  return { rows: Array.isArray(part('bot_configs')) ? rows : null, on: features, staff: [...new Set(lit.filter((r) => r.feature === 'ticket').flatMap((r) => staffOf(r.settings)))].sort(), why: features.filter((f) => Object.hasOwn(DOES, f)).map((f) => DOES[f]), give: [...handed.give].sort(), take: [...handed.take].sort(), ...easier };
}
