/**
 * What a bot of one's own goes by, kept in the work folder: drafts, plans, shares, the log, what is remembered of the
 * archive, and the records of applies. The format stands in 작업-폴더.md. What must hold together is written under one lock
 * (`folder.hold`), in such an order that being stopped in between never allows anything: a share too many is taken, a yes
 * is used up, nothing is done.
 *
 * It goes by the measures of core/limits.mjs, as the store of distudio.xyz does (server-utils/ai/work.mjs, tally.mjs).
 */
import { createHash, randomUUID } from 'node:crypto';
import { KEPT, LIMITS, STATES as SITE_STATES } from '../../core/limits.mjs';

const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
const DRAFT_LASTS = 90 * DAY, PLAN_LASTS = 10 * MINUTE, LOG_KEPT = 90, LINES = 2000;
/** So many plans and records of applies. */
const MOST = { plans: 30, applies: 200, archived: 500 };
/** What an undo needs, in bytes: of one apply, of a server, of all on this computer. An ordinary apply takes some thousand, the largest there can be about three million. */
export const STATES = { ...SITE_STATES, all: 100_000_000 };
/** What undoing has changed counts for the hour like applies: kept with the shares under this name. */
const UNDONE = 'undone';
const plain = (v) => JSON.parse(JSON.stringify(v)), bytes = (v) => Buffer.byteLength(JSON.stringify(v) ?? '');
const sha = (text) => createHash('sha256').update(text).digest('hex');

/** @param {{ folder: any, bot: string, now: () => number, states?: typeof STATES }} from  `bot`: drafts of another bot are not shown */
export function keepOf({ folder, bot, now, states = STATES }) {
  /** A thing under its number. A file that says it is another one is not there. */
  const one = async (it, dir, id) => { const v = await it.read(`${dir}/${id}.json`); return v?.id === id ? v : null; };
  const all = async (it, dir) => (await Promise.all((await it.list(dir)).filter((id) => !id.endsWith('_state')).map((id) => one(it, dir, id)))).filter(Boolean);

  // ── drafts ──
  const isMine = (d) => d && d.userId === bot && d.expiresAt > now();
  const tooLarge = async (it, id, cells) => {
    const sizes = cells.map(bytes); if (sizes.some((n) => n > KEPT.design)) return { ok: false, why: 'too_large', of: 'design', size: Math.max(...sizes), most: KEPT.design };
    let size = sizes.reduce((a, n) => a + n, 0); for (const other of await it.list('drafts')) if (other !== id) size += await it.size(`drafts/${other}.json`) ?? 0;
    return size > KEPT.designs ? { ok: false, why: 'too_large', of: 'designs', size, most: KEPT.designs } : null;
  };
  const drafts = {
    async get(id) { const d = await one(folder, 'drafts', id); return isMine(d) ? d : null; },
    size: async (id) => (await folder.size(`drafts/${id}.json`)) ?? undefined,
    list: async (_userId, guildId = null) => (await all(folder, 'drafts')).filter((d) => isMine(d) && (guildId === null || d.guildId === guildId)).sort((a, b) => b.changedAt - a.changedAt || (a.id < b.id ? -1 : 1)).map(({ design: _d, server: _s, userId: _u, ...rest }) => rest),
    add: ({ guildId, name, design, server }) => folder.hold(async (it) => {
      for (const d of await all(it, 'drafts')) if (d.expiresAt <= now()) await it.remove(`drafts/${d.id}.json`);
      const count = (await it.list('drafts')).length; if (count >= KEPT.drafts) return { ok: false, why: 'too_many', count, most: KEPT.drafts };
      const id = randomUUID(), at = now(), large = await tooLarge(it, id, [design, server]); if (large) return large;
      await it.write(`drafts/${id}.json`, { id, userId: bot, guildId, name, version: 1, createdAt: at, changedAt: at, expiresAt: at + DRAFT_LASTS, design, server }); return { ok: true, id, version: 1 };
    }),
    save: ({ id, version, name, design, server }) => folder.hold(async (it) => {
      const had = await one(it, 'drafts', id); if (!isMine(had)) return { ok: false, why: 'not_there' }; if (had.version !== version) return { ok: false, why: 'other_version', version: had.version };
      const next = { ...had, version: version + 1, changedAt: now(), expiresAt: now() + DRAFT_LASTS, ...(name !== undefined && { name }), ...(design !== undefined && { design }), ...(server !== undefined && { server }) }, large = (design || server) && await tooLarge(it, id, [next.design, next.server]); if (large) return large;
      await it.write(`drafts/${id}.json`, next); return { ok: true, id, version: next.version };
    }),
    remove: (id) => folder.hold(async (it) => { if ((await one(it, 'drafts', id))?.userId !== bot) return false; await it.remove(`drafts/${id}.json`); return true; }),
  };

  // ── plans ──
  /** The number is the SHA-256 of all of it with something random, so a plan that says something else than what was planned has another number. */
  const numberOf = ({ id: _, ...plan }) => sha(JSON.stringify(plan));
  const isHeld = (plan, asks) => asks.some((a) => a.planId === plan.id && a.status === 'waiting' && a.expiresAt > now());
  const plans = {
    add: (sent) => folder.hold(async (it) => {
      const t = now(), had = await all(it, 'plans'), asks = await all(it, 'approvals'), free = had.filter((p) => !isHeld(p, asks)).sort((a, b) => a.createdAt - b.createdAt), over = Math.max(0, had.length - MOST.plans + 1);
      for (const [i, p] of free.entries()) if (p.expiresAt <= t || i < over) await it.remove(`plans/${p.id}.json`);
      const plan = plain({ ...sent, createdAt: t, expiresAt: t + PLAN_LASTS, salt: randomUUID() }), id = numberOf(plan); await it.write(`plans/${id}.json`, { ...plan, id }); return { id, expiresAt: plan.expiresAt };
    }),
    async get(id) {
      const plan = await one(folder, 'plans', id); if (!plan || numberOf(plan) !== id || plan.userId !== bot) return null;
      const { salt: _, ...rest } = plan; return plan.expiresAt > now() || isHeld(plan, await all(folder, 'approvals')) ? rest : null;
    },
  };

  // ── shares ──
  /** Why these cannot be taken, or null. A share from "later" (the clock was turned back) counts as well. */
  function full(rows, { ref, server, shares }) {
    const at = now();
    for (const { kind, count, most, window, per = 'guild' } of shares) {
      if (rows.some((r) => r.ref === ref && r.kind === kind)) return { ok: false, why: 'taken_before', kind };
      const taken = rows.filter((r) => r.kind === kind && (per !== 'guild' || r.server === server) && r.at > at - window).sort((a, b) => a.at - b.at), used = taken.reduce((n, r) => n + r.count, 0); if (used + count <= most) continue;
      let left = used, freeAt = null; if (count <= most) for (const r of taken) { left -= r.count; if (left + count <= most) { freeAt = r.at + window; break; } }
      return { ok: false, why: 'too_many', kind, used, most, freeAt, by: [] };
    }
    return null;
  }
  const FILE = 'shares.json', rowsIn = async (it) => { const v = await it.read(FILE); return Array.isArray(v?.shares) ? v.shares : []; };
  /** What no window reaches any more goes; an hour later, for the clock may be turned back. */
  const writeRows = (it, rows) => it.write(FILE, { shares: rows.filter((r) => r.at > now() - HOUR - (LIMITS[r.kind]?.window ?? DAY)) });
  const shares = {
    look: async (asked, it = folder) => full(await rowsIn(it), asked) ?? { ok: true },
    /** All or none. Inside of a `hold`. @param {any} it @param {{ ref: string, server: string | null, shares: any[] }} asked */
    async take(it, asked) {
      const rows = await rowsIn(it), no = full(rows, asked); if (no) return no; const at = now();
      await writeRows(it, [...rows, ...asked.shares.map(({ kind, count }) => ({ ref: asked.ref, server: asked.server, kind, count, at }))]); return { ok: true };
    },
    /** Whatever there is already: for what has happened. */
    add: ({ server, shares: list }) => folder.hold(async (it) => { const at = now(), ref = randomUUID(); await writeRows(it, [...await rowsIn(it), ...list.map(({ kind, count }) => ({ ref, server, kind, count, at }))]); }),
    /** Undoing begins, and counts with what it is going to change. Inside of a `hold`. */
    undoing: async (it, { ref, server, count }) => { if (count > 0) await writeRows(it, [...await rowsIn(it), { ref, server, kind: UNDONE, count, at: now() }]); },
    /** Nothing was undone after all. @param {string} ref */ notUndone: (ref) => shares.settle(ref, { [UNDONE]: 0 }),
    /** How much was undone within the hour. */
    undone: async (server, it = folder) => (await rowsIn(it)).filter((r) => r.kind === UNDONE && r.server === server && r.at > now() - HOUR).reduce((n, r) => n + r.count, 0),
    /** Gives back what was not used: how much really was, by kind. @param {string} ref @param {Record<string, number>} used */
    settle: (ref, used) => folder.hold(async (it) => {
      const rows = await rowsIn(it), next = rows.flatMap((r) => (r.ref !== ref || !Object.hasOwn(used, r.kind) || used[r.kind] >= r.count ? [r] : used[r.kind] > 0 ? [{ ...r, count: used[r.kind] }] : [])); await writeRows(it, next);
    }),
  };

  // ── the log ──
  const day = (ms) => new Date(ms).toISOString().slice(0, 10), linesIn = async (it, name) => { const v = await it.read(name); return Array.isArray(v?.lines) ? v.lines : []; };
  const SAME = ['server', 'feature', 'via', 'client', 'code', 'approval'];
  const log = {
    /** Before a call that changes something. Inside of a `hold`; when it throws, the call must not be done. */
    async begin(it, line) {
      const at = now(), name = `log/${day(at)}.json`, lines = await linesIn(it, name), id = randomUUID();
      if (!lines.length) for (const old of (await it.list('log')).sort().slice(0, -LOG_KEPT)) await it.remove(`log/${old}.json`);
      // What changed nothing goes first.
      while (lines.length >= LINES) { const i = lines.findIndex((l) => !l.stays); lines.splice(Math.max(0, i), 1); }
      await it.write(name, { lines: [...lines, { id, at, ...line, code: 'STARTED', approval: null, stays: true, times: 1 }] }); return { name, id };
    },
    /** What became of it. `stays`: it may have changed something; else it is counted with those like it. */
    finish: ({ name, id }, { code, approval = null, stays }) => folder.hold(async (it) => {
      const lines = await linesIn(it, name), mine = lines.find((l) => l.id === id); if (!mine) return;
      Object.assign(mine, { code, approval, stays, last: now() });
      const like = !stays && lines.find((l) => l !== mine && !l.stays && l.at > now() - HOUR && SAME.every((k) => (l[k] ?? null) === (mine[k] ?? null)));
      if (like) { like.times += 1; like.last = now(); lines.splice(lines.indexOf(mine), 1); }
      await it.write(name, { lines });
    }),
  };

  // ── the archive of a server ──
  const area = async (it, server) => { const v = await it.read('archive.json'), a = v?.servers && Object.hasOwn(v.servers, server) ? v.servers[server] : {}; return { category: a.category, log: a.log ?? null, rows: a.rows ?? {} }; };
  const changeArea = (server, work) => folder.hold(async (it) => {
    const v = await it.read('archive.json') ?? {}, next = work(await area(it, server)), rows = Object.entries(next.rows).sort(([, a], [, b]) => (a.archived_at < b.archived_at ? 1 : -1)).slice(0, MOST.archived);
    await it.write('archive.json', { servers: { ...v.servers, [server]: { ...next, rows: Object.fromEntries(rows) } } });
  });
  const archive = {
    get: (server) => area(folder, server),
    place: (server, { category, log: channel }) => changeArea(server, (a) => ({ ...a, category, log: channel })),
    /** @param {string} server @param {{ remember: any[], forget: string[] }} what  `remember`: rows as archivedRow of core/archive-memory.mjs makes them */
    change: (server, { remember, forget }) => (remember.length || forget.length ? changeArea(server, (a) => ({ ...a, rows: { ...Object.fromEntries(Object.entries(a.rows).filter(([id]) => !forget.includes(id))), ...Object.fromEntries(remember.map((r) => [r.channel_id, { ...r, archived_at: new Date(now()).toISOString() }])) } })) : undefined),
  };

  // ── applies ──
  const at = (id) => `applies/${id}.json`, stateAt = (id) => `applies/${id}_state.json`, short = ({ before: _b, after: _a, ...rest }) => rest;
  const applies = {
    all: async (it = folder) => (await all(it, 'applies')).sort((a, b) => b.startedAt - a.startedAt || (a.id < b.id ? 1 : -1)),
    /** With its states, which have to be of this record. */
    async get(id, it = folder) { const r = await one(it, 'applies', id); if (!r) return null; const s = r.hasBefore ? await it.read(stateAt(id)) : null; return { ...r, before: s?.id === id ? s.before : null, after: s?.id === id ? s.after : null }; },
    /** The states first: a record without them can only be looked at. What is too large to be kept is not. Inside of a `hold`. */
    async put(it, record) {
      const kept = { id: record.id, before: record.before ?? null, after: record.after ?? null }, fits = !!record.before && bytes(kept) <= states.one;
      // The state of an undo that is under way, or was cut off, is still needed.
      const open = record.status === 'undone_partly' && record.after?.undo?.open === true;
      if (fits) await it.write(stateAt(record.id), kept); else await it.remove(stateAt(record.id));
      await it.write(at(record.id), { ...short(record), hasBefore: fits, open }); if (fits) await makeRoomFor(it, record);
    },
    /** Before a new one: old records go, and states without a record. */
    async makeRoom(it) {
      const list = (await applies.all(it)).filter((r) => r.status !== 'running'), old = now() - 90 * DAY;
      for (const [i, r] of list.entries()) if (i >= MOST.applies - 1 || r.startedAt < old) { await it.remove(at(r.id)); await it.remove(stateAt(r.id)); }
      const known = new Set((await it.list('applies')).filter((id) => !id.endsWith('_state'))); for (const id of await it.list('applies')) if (id.endsWith('_state') && !known.has(id.slice(0, -6))) await it.remove(`applies/${id}.json`);
    },
  };
  /** Of what undoing needs the oldest goes first: of this server when it has too much, else of the one that has the most. Never what was written just now, nor what runs or is being undone. */
  async function makeRoomFor(it, { id, guildId }) {
    const all = await Promise.all((await applies.all(it)).filter((r) => r.hasBefore).map(async (r) => ({ r, server: r.guildId, size: await it.size(stateAt(r.id)) ?? 0 }))), sum = (list) => list.reduce((n, x) => n + x.size, 0), of = (server) => all.filter((x) => x.server === server);
    for (;;) {
      const servers = sum(of(guildId)) > states.server ? [guildId] : sum(all) > states.all ? [...new Set(all.map((x) => x.server))].sort((a, b) => sum(of(b)) - sum(of(a))) : [];
      const [victim] = servers.flatMap((server) => of(server).filter((x) => x.r.id !== id && x.r.status !== 'running' && !x.r.open).slice(-1)); // the newest stand first
      if (!victim) return;
      all.splice(all.indexOf(victim), 1); await it.write(at(victim.r.id), { ...victim.r, hasBefore: false }); await it.remove(stateAt(victim.r.id));
    }
  }

  const approvals = {
    all: (it = folder) => all(it, 'approvals'), get: (id, it = folder) => one(it, 'approvals', id), put: (it, a) => it.write(`approvals/${a.id}.json`, a),
    /** For a day an ended one still says what became of it, and what was refused or asked too often. */
    async makeRoom(it) { for (const a of await all(it, 'approvals')) if (Math.max(a.askedAt, a.endedAt ?? 0) < now() - DAY) await it.remove(`approvals/${a.id}.json`); },
  };
  return { drafts, plans, shares, log, archive, applies, approvals, hold: folder.hold, fingerprint: sha };
}
