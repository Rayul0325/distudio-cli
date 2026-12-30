/**
 * The same table as in core/bot-effects.mjs, held against the other half: the settings stay, and the channels change. A row
 * goes by the channels or categories it names, by the category a channel lies in, and by who can write, see a button or come
 * in there. Taking a channel out of the server leaves the settings as they are. Only what an AI plans is asked about this; the
 * web counts by core/danger.mjs alone.
 *
 * And it is the place where the features meet (`comesOf`): one makes a place or hands out a role that opens one, and another pays
 * there. A new feature that does either belongs into `countedOf` and `sideOf`.
 *
 * @typedef {{ channel: string, on: boolean, settings: any, at?: string | null }} Row
 * @typedef {{ rows: Record<string, Row[]>, posted: { feature: string, channel: string, settings: any }[], shop: { role_id: string | null }[] }} Bots
 *   `rows`: by feature, in the order in which the bot reads them; of LISTENING those that are on, and none when the bot cannot read one of them
 * @typedef {{ id: string, name: string, type: string, parentId: string | null, rows: { id: string, allow?: string[], deny?: string[] }[], shut?: boolean }} Place  `shut`: in the archive, where nobody is
 * @typedef {{ channels: Place[], roles: { id: string, name: string, permissions?: string[] }[] }} Side
 * @typedef {{ roles: string[], had?: string[], member?: string, unknown?: boolean, n: number | null }} Somebody  `had`: his roles of before, when these are others; `member`: a row may name him; `unknown`: which roles he has nobody knows
 */
import { earnedBy, filterOf, handsOut, isLoud, logOf, paysBy, roomOf, speaking, spotOf, staffOf } from './bot-effects.mjs';
import { coversChannel } from './bot-rules.mjs';
import { canonicalText } from './canonical.mjs';

/** The features of which only rows that are on do anything, and all of them do. */
export const LISTENING = ['level', 'filter', 'log', 'voice_gen'];
/** Those with a button, which works as long as it stands somewhere. */
export const POSTED = ['ticket', 'verify', 'reaction_role', 'attendance', 'economy'];
const EVERYONE = 'everyone', VOICE = ['voice', 'stage'], POSTS = ['forum', 'media'], CATEGORY = 'category';
const plain = (v) => JSON.parse(JSON.stringify(v));

/** What of the settings counts here, as plain data: a plan is held against it once more before it starts. @param {Bots} bots */
export function countedOf({ rows, posted, shop }) {
  const of = (feature) => rows[feature] ?? [], sold = [...new Set(shop.filter((i) => i.role_id).map((i) => String(i.role_id)))].sort(), where = (r) => ({ windowVersion: r.settings?.windowVersion ?? null, targetChannels: r.settings?.targetChannels ?? null });
  const stands = (feature) => [...posted.filter((p) => p.feature === feature), ...of(feature)], panels = (feature) => [...new Set(stands(feature).map((p) => p.channel))].sort();
  return plain({
    level: of('level').map((r) => { const { said, least, most, roles } = earnedBy(r); return { where: where(r), said, least, most: Number.isFinite(most) ? most : null, roles: [...roles] }; }),
    // One that lets everything through is like none.
    filter: of('filter').map((r) => { const does = { ...filterOf(r), channel: null, where: null }; return { where: where(r), does: Object.values(does).every((v) => !v || (Array.isArray(v) && !v.length)) ? null : canonicalText(plain(does)) }; }),
    log: of('log').filter((r) => isLoud(r)).map((r) => ({ channel: spotOf(r), types: logOf(r).types })),
    voice_gen: of('voice_gen').map((r) => ({ channel: spotOf(r), room: roomOf(r).in })),
    ticket: stands('ticket').map((p) => ({ channel: p.channel, in: p.settings?.categoryId || p.settings?.targetCategoryId || null, staff: staffOf(p.settings) })),
    button: ['verify', 'reaction_role'].flatMap((f) => stands(f).map((p) => ({ channel: p.channel, roles: [...handsOut(f, p.settings).give].sort() }))),
    // Coins are a game unless a role is sold for them.
    sold, panel: sold.length ? ['attendance', 'economy'].flatMap((f) => panels(f).map((channel) => ({ feature: f, channel, pays: paysBy(f, speaking(of(f), channel)) }))) : [],
  });
}

// ── who can do what where: in bits, for thousands of combinations of roles in hundreds of channels ──
const BIT = { VIEW_CHANNEL: 1, SEND_MESSAGES: 2, SEND_MESSAGES_IN_THREADS: 4, CONNECT: 8 }, SEES = 1, WRITES = 3, IN_THREADS = 5, ENTERS = 9, ALL = 15, ADMIN = 16, UNKNOWN = 255;
const bitsOf = (names) => (names ?? []).reduce((all, p) => all | (p === 'ADMINISTRATOR' ? ADMIN : BIT[p] ?? 0), 0);

/** One side with all that can be asked of it. `number`: of everybody a row can name. @param {Side} side @param {ReturnType<typeof countedOf>} counted @param {Map<string, number>} number */
function sideOf({ channels, roles }, counted, number) {
  const C = new Map(channels.map((c) => [c.id, c])), R = new Map(roles.map((r) => [r.id, r])), parentOf = (id) => C.get(id)?.parentId ?? null;
  /** The rows of the channels: for everybody, and by number who gets (the low four bits) and who loses (the high ones). The first is a place without any. */
  const all = [0], by = [null], at = new Map(), rowsOf = (c) => {
    if (!at.has(c.id)) { at.set(c.id, all.length); let every = 0; const its = new Uint8Array(number.size); for (const r of c.rows) { const says = (bitsOf(r.allow) & ALL) | ((bitsOf(r.deny) & ALL) << 4); if (r.id === EVERYONE) every = says; else its[number.get(r.id)] = says; } all.push(every); by.push(its); }
    return at.get(c.id);
  };
  /** The first row that covers a channel: found once for each it names, for a server may have five hundred of both. */
  const named = new Map(), first = (rows, id, parent) => {
    if (!named.has(rows)) { const m = new Map(); let any = rows.length; for (const [i, { where }] of rows.entries()) { if (coversChannel(where, 'nowhere', null)) any = Math.min(any, i); else for (const c of where.targetChannels) if (!m.has(c)) m.set(c, i); } named.set(rows, { m, any }); }
    const { m, any } = named.get(rows), n = Math.min(any, m.get(id) ?? Infinity, (parent && m.get(parent)) ?? Infinity); return n < rows.length ? n : -1;
  }, roomIn = (r) => (r.room && C.has(r.room) ? r.room : parentOf(r.channel));
  /** What has to be had there; `also`: and in a place whose rows say nothing about anybody; `role`: and this role. */
  const place = (id, need, { also = 0, role = undefined } = {}) => { const c = C.get(id); if (!c || c.shut) return null; const n = rowsOf(c); return { at: id, n, need, also, role: role === undefined ? -1 : number.get(role) ?? -2, /** Does it hang on what he may in the whole server? Not when the rows say it for everybody. */ base: also > 0 || (need & ~(all[n] | (all[n] >> 4))) > 0 }; };
  /** By the row that speaks there: where one can write. `maybe`: only where somebody else has made a thread, or a room. */
  const speaks = new Map(), maybe = new Map(), put = (row, it, by = speaks) => { if (row >= 0 && it) { if (!by.has(row)) by.set(row, []); by.get(row).push(it); } }, { level } = counted;
  if (level.length) {
    for (const c of channels) {
      if (c.type === CATEGORY || c.shut) continue;
      // The messages of a forum stand in its threads, and a thread lies in its channel: a row for the category does not cover it.
      if (!POSTS.includes(c.type)) put(first(level, c.id, c.parentId), place(c.id, VOICE.includes(c.type) ? WRITES | ENTERS : WRITES));
      if (!VOICE.includes(c.type)) { const row = first(level, '', c.id); put(row, place(c.id, IN_THREADS), maybe); if (POSTS.includes(c.type)) put(row, place(c.id, WRITES)); }
    }
    // What the bot makes for somebody: a ticket, in which he and those who look after them can write, and a room that says nothing about anybody else.
    for (const t of counted.ticket) { const row = first(level, '', C.has(t.in) ? t.in : null); put(row, place(t.channel, SEES)); for (const id of t.staff) if (R.has(id)) put(row, place(t.channel, 0, { role: id })); }
    for (const r of counted.voice_gen) { const row = first(level, '', roomIn(r)); put(row, place(r.channel, ENTERS, { also: WRITES | ENTERS })); put(row, place(r.channel, 0, { also: WRITES | ENTERS }), maybe); }
  }
  const button = counted.button.map((b) => place(b.channel, SEES)), panel = counted.panel.map((x) => place(x.channel, SEES)), log = counted.log.map((l) => place(l.channel, SEES)), rooms = counted.voice_gen.map((r) => place(r.channel, ENTERS));
  const mays = new Map(roles.map((r) => [r.id, bitsOf(r.permissions)])), everybody = mays.get(EVERYONE) ?? 0;
  /** Whom `ask` is about, one after the other: there are thousands, and nothing is made anew for each. */
  let may = 0, own = -1, holds = 0, guess = 0; const numbers = new Int32Array(number.size), known = new Uint8Array(all.length);
  const be = ({ member, unknown = false }, its, most) => { may = everybody; guess = !unknown ? 0 : most ? 2 : 1; holds = 0; for (const id of its) { const more = mays.get(id); if (more !== undefined) { may |= more; numbers[holds] = number.get(id); holds += 1; } } own = member === undefined ? -1 : number.get(member); known.fill(UNKNOWN); return { may, holds }; };
  function has(n) {
    if (known[n] !== UNKNOWN) return known[n];
    let got = (may & ALL & ~(all[n] >> 4)) | (all[n] & ALL); const rows = by[n];
    // Of somebody whose roles nobody knows only what his own row says is sure, and all may be that it does not deny.
    if (guess) { const his = rows ? rows[own] : 0; return (known[n] = guess === 1 ? his & ALL : (his & ALL) > 0 ? ALL & ~(his >> 4) : 0); }
    if (rows) { let says = 0; for (let k = 0; k < holds; k += 1) says |= rows[numbers[k]]; got = (got & ~(says >> 4)) | (says & ALL); if (own >= 0) got = (got & ~(rows[own] >> 4)) | (rows[own] & ALL); }
    return (known[n] = may & ADMIN ? ALL : got);
  }
  /** Is there one of these places where he has what is needed, as Discord counts? */
  const ask = (places) => { for (const p of places) if (p !== null && (has(p.n) & p.need) === p.need && (p.also === 0 || (has(0) & p.also) === p.also) && (p.role === -1 || holdsIt(p.role))) return p.at; return null; };
  function holdsIt(role) { for (let k = 0; k < holds; k += 1) if (numbers[k] === role) return true; return false; }
  return { C, R, speaks, maybe, roomIn, first, be, ask, button, panel, log, rooms, gives: (id) => { const r = R.get(id); return !!r && !r.permissions?.includes('ADMINISTRATOR'); } };
}

/**
 * What the bot does to people because of other channels: roles that somebody comes to who did not before, or did so with more, and
 * what else changes for people, in the form of the risks of a plan with `bot` for what it is and `where` for the channel by which it comes.
 * @param {Side} was @param {Side} is @param {Somebody[]} people  by the roles they hold together, and whoever a row names @param {ReturnType<typeof countedOf>} counted @param {ReturnType<typeof countedOf>} [later]  when the settings are others as well: only what makes places may be, tickets and rooms
 * @returns {(import('./danger.mjs').Risk & { bot: string, where?: string })[]}
 */
export function botRisks(was, is, people, counted, later = counted) {
  if (![counted, later].some((c) => Object.values(c).some((list) => list.length))) return [];
  const number = new Map(); for (const { channels, roles } of [was, is]) { for (const r of roles) if (!number.has(r.id)) number.set(r.id, number.size); for (const c of channels) for (const r of c.rows) if (!number.has(r.id)) number.set(r.id, number.size); }
  const before = sideOf(was, counted, number), after = sideOf(is, later, number), found = new Map(), last = new Map(), out = [], { level, sold } = counted;
  // Also a role that a channel lets in which says something else now, though nobody holds it yet.
  const allowed = new Map(); for (const c of is.channels) if (c.rows !== before.C.get(c.id)?.rows) for (const r of c.rows) if (r.id !== EVERYONE && bitsOf(r.allow) && after.R.has(r.id)) allowed.set(r.id, { roles: [r.id], n: 0 });
  // Whom a row names is there already among those with his roles, and is counted once.
  const signOf = (who) => [...who.roles].sort().join(), signs = new Set(people.filter((w) => w.member && !w.unknown).map(signOf)), counts = new Map();
  const say = (what, kind, id, name, p, place) => {
    const key = `bot/${what}/${id}`, r = found.get(key); if (r && p && last.get(key) === p) return; last.set(key, p);
    if (p?.sign !== undefined && signs.has(p.sign)) { if (!counts.has(key)) counts.set(key, new Set()); if (!p.member) counts.get(key).add(p.sign); else if (counts.get(key).has(p.sign)) return; }
    if (r) { r.people = r.people === null || p?.n === null ? null : r.people + (p?.n ?? 0); r.everyone ||= !!p?.everyone; return; }
    const it = { key, kind, id, name, people: p ? p.n : null, gains: [], everyone: !!p?.everyone, roles: [], bot: what, ...(place && { where: after.C.get(place)?.name ?? '' }) }; found.set(key, it); out.push(it);
  };
  const role = (what, id, p, place) => { if (after.gives(id)) say(what, 'role', id, after.R.get(id).name, p, place); };
  const uncrowned = [...after.R.keys()].some((id) => after.gives(id) && before.R.has(id) && !before.gives(id)), rowsIn = (k) => [...new Set([...before[k].keys(), ...after[k].keys()])], buttons = new Map(); for (const [i, b] of counted.button.entries()) for (const id of b.roles) buttons.set(id, [...(buttons.get(id) ?? []), i]);
  // Whoever may no more in the whole server than before can only come to something where a channel is another (`news`), and whoever may more also where that counts (`based`).
  const same = (a, b) => !!a && before.C.get(b.at)?.rows === after.C.get(b.at).rows, changed = (now, then = []) => { const old = new Map(then.filter(Boolean).map((p) => [keyOf(p), p])); return now.filter((p) => p && !same(old.get(keyOf(p)), p)); }, keyOf = (p) => `${p.at}/${p.need}/${p.also}/${p.role}`;
  const pair = (then, now) => { const news = changed(now, then); return { then, now, news, based: now.filter((p) => p && (p.base || news.includes(p))) }; }, pressed = [...buttons].map(([id, all]) => ({ id, given: before.gives(id), ...pair(all.map((i) => before.button[i]), all.map((i) => after.button[i])) }));
  const spoken = ['speaks', 'maybe'].flatMap((k) => rowsIn(k).map((row) => ({ row, sure: k === 'speaks', ...pair(before[k].get(row) ?? [], after[k].get(row) ?? []) }))), one = (k) => before[k].map((p, i) => ({ i, ...pair([p], [after[k][i]]) })), ways = [...new Set(counted.panel.flatMap((x) => Object.keys(x.pays.most).map((k) => `${x.feature}/${k}`)))], best = new Float64Array(ways.length), way = (x, of) => Object.entries(x.pays[of]).map(([k, n]) => [ways.indexOf(`${x.feature}/${k}`), n]),
    panels = one('panel').map((x) => ({ ...x, least: way(counted.panel[x.i], 'least'), most: way(counted.panel[x.i], 'most') })), logs = one('log'), rooms = later === counted ? one('rooms') : [];
  const only = (by) => Object.fromEntries(Object.entries({ spoken, pressed, panels, logs, rooms }).map(([k, list]) => [k, uncrowned && k === 'pressed' ? list : list.filter((x) => x[by].some(Boolean))])), lists = { news: only('news'), based: only('based'), now: only('now') };

  /** Where the one who is asked about comes to it now and did not before. */
  const { ask: then } = before, { ask: now } = after, newly = (x, by) => { const at = now(x[by]); return at !== null && then(x.then) === null ? at : null; };

  // ── what is earned by writing, and what is pressed ──
  for (const who of [{ roles: [], n: 0 }, ...people, ...allowed.values()]) {
    const p = { n: who.n, everyone: !who.roles.length && !who.had && !who.member, member: !!who.member, sign: signs.size && !who.unknown && who.n ? signOf(who) : undefined }, a = before.be(who, who.had ?? who.roles, false), z = after.be(who, who.roles, true), gained = z.may & ~a.may, by = who.unknown ? 'news' : who.had || z.holds !== a.holds || gained & ADMIN ? 'now' : gained ? 'based' : 'news', its = lists[by], fresh = []; let paid = false; for (const x of its.spoken) { const at = newly(x, by); if (at !== null) fresh.push([x.row, at]); }
    if (fresh.length || (uncrowned && spoken.length)) {
      const had = spoken.filter((x) => x.sure && then(x.then) !== null), rowsHad = had.map((x) => level[x.row]), most = Math.max(0, ...rowsHad.map((r) => r.least)), more = fresh.find(([row]) => !rowsHad.some((r) => r.said === level[row].said) && (level[row].most ?? Infinity) > most);
      if (more) { paid = true; for (const id of sold) role('coins', id, p, more[1]); }
      for (const [row, at] of fresh) for (const [id, from] of level[row].roles) if (more || !before.gives(id) || !rowsHad.some((r) => r.roles.some(([o, f]) => o === id && f <= from))) role('level', id, p, more ? more[1] : at);
      // Experience counts in the whole server: with more of it somewhere all roles come sooner. And one that the bot gives nobody may be one that it gives.
      if (more || uncrowned) for (const x of spoken) { const at = now(x.now); if (at !== null) for (const [id] of level[x.row].roles) if (more || !before.gives(id)) role('level', id, p, more ? more[1] : at); }
    }
    for (const b of its.pressed) { const at = b.given ? newly(b, by) : now(b.now); if (at !== null) role('button', b.id, p, at); }
    if (counted.panel.length && !paid) {
      // The best of what the panels pay that he saw before, in each way of paying.
      let seen = false; const pays = (x) => { if (!seen) { seen = true; best.fill(0); for (const o of panels) if (then(o.then) !== null) for (const [k, n] of o.least) if (n > best[k]) best[k] = n; } return x.most.some(([k, n]) => n > best[k]); };
      const at = its.panels.find((x) => newly(x, by) !== null && pays(x));
      if (at) for (const id of sold) role('coins', id, p, counted.panel[at.i].channel); else if (uncrowned && counted.panel.some((x, n) => x.feature === 'economy' && now(panels[n].now) !== null)) for (const id of sold) if (!before.gives(id)) role('coins', id, p);
    }
    for (const x of its.logs) if (newly(x, by) !== null) { const id = counted.log[x.i].channel; say('log', 'channel', id, after.C.get(id).name, p); }
    for (const x of its.rooms) if (newly(x, by) !== null) { const id = counted.voice_gen[x.i].channel; say('room', 'channel', id, after.C.get(id).name, p); }
  }

  // ── what acts on people, or on what they write ──
  if (counted.filter.length) for (const c of is.channels) {
    const old = before.C.get(c.id), does = (side, x) => counted.filter[side.first(counted.filter, x.id, x.parentId)]?.does ?? null; if (!old || c.type === CATEGORY || POSTS.includes(c.type) || c.shut || old.shut) continue;
    if (does(before, old) !== does(after, c)) say('filter', 'channel', c.id, c.name);
  }
  for (const { channel: id } of counted.log) if (before.C.has(id) && !after.C.has(id)) say('logLess', 'channel', id, before.C.get(id).name);
  if (later === counted) for (const r of counted.voice_gen) { const c = after.C.get(r.channel); if (c && !c.shut && before.C.has(c.id) && before.roomIn(r) !== after.roomIn(r)) say('room', 'channel', c.id, c.name); }
  return out;
}
/** The roles that come by it: whoever applies the plan has to be allowed to give them. @param {{ bot?: string, id: string }[]} risks */
export const broughtIn = (risks) => [...new Set(risks.filter((r) => ['level', 'coins', 'button'].includes(r.bot)).map((r) => r.id))].sort();

// ── the settings change, or somebody's roles, and the channels stay ──
const KINDS = { coins: 'coins', level: 'levels', button: 'buttons' }, MOST_LOOKED = 2000, MOST_ROWS = 8;
/** @typedef {{ coins: string[], levels: string[], buttons: string[] }} Comes  roles that people come to: by coins, by levels, and by a button they see */
/** @type {() => Comes} */
export const nothingComes = () => ({ coins: [], levels: [], buttons: [] });
/** @param {Comes[]} all @returns {Comes} */
export const together = (...all) => /** @type {any} */ (Object.fromEntries(Object.values(KINDS).map((k) => [k, [...new Set(all.flatMap((c) => c[k] ?? []))].sort()])));
/** @param {Partial<Comes>} comes */
export const allThatComes = (comes) => [...new Set(Object.values(KINDS).flatMap((k) => comes[k] ?? []))].sort();
const kindsOf = (risks) => /** @type {Comes} */ (Object.fromEntries(Object.entries(KINDS).map(([bot, k]) => [k, [...new Set(risks.filter((r) => r.bot === bot).map((r) => r.id))].sort()])));

/** Whoever the rows of these channels name, each with the roles he really has. @param {Side[]} sides @param {(id: string) => string[] | null | false | undefined} rolesOf  null: not known; false: nobody to ask about, like the owner or a bot */
export function membersIn(sides, rolesOf) {
  const roles = new Set(sides.flatMap((s) => s.roles.map((r) => r.id))), ids = new Set(sides.flatMap((s) => s.channels.flatMap((c) => c.rows.map((r) => r.id)))), out = /** @type {Somebody[]} */ ([]);
  for (const id of ids) if (id !== EVERYONE && !roles.has(id)) { const its = rolesOf(id) ?? null; if (its) out.push({ roles: its, member: id, n: 1 }); else if (its === null) out.push({ roles: [], member: id, unknown: true, n: null }); }
  return out;
}
/**
 * What follows for people who get a role (`give`) or lose one (`take`), and from what they then come to: a channel may open that pays, or that has a button.
 * Everybody with every role is too much for a large server: then only those of his roles count that are named where one of these is, and if that is still too much, the most common. @param {Side} side @param {Somebody[]} people @param {ReturnType<typeof countedOf>} counted @param {string[]} give @param {string[]} [take]
 */
export function followed(side, people, counted, give, take = []) {
  // Only what a channel says something about counts, or what may more than everybody.
  const everybody = bitsOf(side.roles.find((r) => r.id === EVERYONE)?.permissions), named = new Set(side.channels.flatMap((c) => c.rows.map((r) => r.id)).concat(counted.ticket.flatMap((t) => t.staff))), matters = new Set(side.roles.filter((r) => r.id !== EVERYONE && (named.has(r.id) || bitsOf(r.permissions) & ~everybody)).map((r) => r.id));
  const sorted = (list, only = matters) => {
    const sorts = new Map(); for (const p of list) { const roles = p.roles.filter((id) => only.has(id)).sort(), key = `${p.member ?? ''}/${roles.join()}`, had = sorts.get(key); if (had) had.of += p.of ?? p.n ?? 0; else sorts.set(key, { roles, of: p.of ?? p.n ?? 0, ...(p.member && { member: p.member }) }); }
    return [...sorts.values()];
  }, tooMany = (list, given) => list.length * given.length > MOST_LOOKED;
  // Of whom nobody knows the roles his own row is known.
  const done = new Set(), out = []; let sorts = sorted(people), more = give.filter((id) => matters.has(id)), less = take.filter((id) => matters.has(id));
  while (more.length || less.length) {
    for (const id of more) done.add(id);
    const given = [...more, ...less];
    if (tooMany(sorts, given)) { const its = new Set(given); sorts = sorted(sorts, new Set(side.channels.filter((c) => c.rows.some((r) => its.has(r.id))).flatMap((c) => c.rows.map((r) => r.id)))); }
    if (tooMany(sorts, given)) sorts = sorts.sort((a, b) => Number(!!b.member) - Number(!!a.member) || b.of - a.of).slice(0, Math.ceil(MOST_LOOKED / given.length));
    const steps = sorts.flatMap((p) => [...more.filter((id) => !p.roles.includes(id)).map((id) => ({ ...p, had: p.roles, roles: [...p.roles, id], n: null })), ...less.map((id) => ({ ...p, had: [...new Set([...p.roles, id])], roles: p.roles.filter((r) => r !== id), n: null }))]);
    const risks = botRisks(side, side, steps, counted); out.push(...risks); less = []; more = broughtIn(risks).filter((id) => matters.has(id) && !done.has(id)); sorts = sorted([...sorts, ...steps]);
  }
  return out;
}
/** A server as `whole` of Things has it. @param {any} now @returns {Side} */
export const sideNow = ({ design, archive }) => ({ channels: design.channels.map((c) => ({ id: c.id, name: c.name, type: c.type, parentId: c.parentId ?? null, rows: c.permissionOverwrites ?? [], shut: !!archive && c.parentId === archive })), roles: design.roles });
/** Everybody who is there. Where not all are known, also one with each role alone. */
const peopleIn = ({ people, design, named = {} }, side) => [{ roles: [], n: 0 }, ...people.groups, ...(people.known ? [] : design.roles.filter((r) => r.id !== EVERYONE && !r.managed).map((r) => ({ roles: [r.id], n: null }))), ...membersIn([side], (id) => named[id])];

/**
 * The roles that people come to when tickets or rooms are made otherwise (`was`, `is`: the settings of the bot before and after), or when a role is
 * handed out or taken. @param {any} now  `whole` of Things @param {{ was?: Bots, is?: Bots, give?: string[], take?: string[], people?: Somebody[] }} change  `people`: only about these @returns {Comes}
 */
export function comesOf(now, { was = now.bots, is = was, give = [], take = [], people }) {
  const side = sideNow(now), who = people ?? peopleIn(now, side), old = countedOf(was), counted = was === is ? old : countedOf(is);
  const risks = was === is ? [] : botRisks(side, side, who, old, counted);
  return kindsOf([...risks, ...followed(side, who, counted, [...give, ...broughtIn(risks)], take)]);
}
/** The roles that this member comes to by one that is given to him or taken. @param {{ member: string, role: string, do: 'give' | 'take' }} p @param {{ member: any, whole: any }} now @returns {Comes} */
export function comesByRole({ member: id, role, do: what }, { member, whole }) {
  if (!member || !whole || member.bot) return nothingComes(); // the bot answers no other bot
  const had = member.roles.filter((r) => r !== role); return comesOf(whole, { people: [{ roles: had, member: id, n: 1 }], ...(what === 'give' ? { give: [role] } : { take: [role] }) });
}
/** What a backup file brings along with the tickets, rooms and roles in it, by any of the rows for levels that may speak then. @param {any} now @param {{ rows: { feature: string, channel: string, on: boolean, settings: any }[] | null, replace: boolean, give: string[] }} file @returns {Comes} */
export function comesByFile(now, { rows, replace, give }) {
  const saved = now.bots.rows, of = (feature) => (rows ?? []).filter((r) => r.feature === feature && (r.on || !LISTENING.includes(feature))), merged = Object.fromEntries([...LISTENING, ...POSTED].map((f) => [f, [...(replace ? [] : saved[f] ?? []), ...of(f)]]));
  const levels = [...new Map(merged.level.map((r) => [canonicalText(plain(countedOf({ rows: { level: [r] }, posted: [], shop: [] }).level)), r])).values()], one = (bots, level) => ({ ...bots, rows: { ...bots.rows, level: level ? [level] : [] } }), is = { ...now.bots, rows: merged };
  if (levels.length > MOST_ROWS) return { ...nothingComes(), levels: [...new Set(levels.flatMap((r) => [...earnedBy(r).roles.keys()]))] };
  return together(...(levels.length ? levels : [null]).map((r) => comesOf(now, { was: one({ ...is, rows: { ...merged, ticket: saved.ticket ?? [], voice_gen: saved.voice_gen ?? [] } }, r), is: one(is, r), give })));
}
