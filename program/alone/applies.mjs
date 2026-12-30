/**
 * Applies and undos with a bot of one's own: `applies` in core/ports.d.ts. What may be done and what is said is worked out
 * in core (features/apply.mjs, undo.mjs, apply-journal.mjs), the requests go out by engine.mjs, and every apply is written
 * down in the work folder before the first of them. How one stands that was cut off, or is undone, and what is proven ours
 * is the same as on distudio.xyz (core/apply-close.mjs, apply-notes.mjs, apply-proofs.mjs); server-utils/ai/apply.mjs is the
 * counterpart of this.
 *
 * One at a time on a server, whichever program runs it: it holds the turn of the server (turns.mjs) to its end, and the
 * system lets that go when the program is killed. So a record that says "running" while nobody holds the turn was cut
 * off, and whoever comes next closes it by the server as it is then.
 */
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { SAY } from '../../core/access.mjs';
import { entry, lookAgain } from '../../core/apply-end.mjs';
import { archivedRow } from '../../core/archive-memory.mjs';
import { begunUndo, caughtUndo, closedApply, givenBack, goneIn, intentOf, madeIn, printOf, proofsSince, settledDoubt, undoStands } from '../../core/apply-close.mjs';
import { notesOf, withoutAsked } from '../../core/apply-notes.mjs';
import { proofsIn } from '../../core/apply-proofs.mjs';
import { readOrder } from '../../core/apply-read.mjs';
import { STAGE, UNDO, busy, canBeUndone, endOf, notDone } from '../../core/apply-said.mjs';
import { designOf, stateOf } from '../../core/apply-state.mjs';
import { carryDraftOn } from '../../core/draft-ids.mjs';
import { isRefusal } from '../../core/errors.mjs';
import { holds } from '../../core/standing.mjs';
import { memoriesOf, undoOf } from '../../core/undo.mjs';
import { Said } from './discord.mjs';
import { mirrorOf, runOrder } from './engine.mjs';
import { pictureOf } from './raw.mjs';

const HOUR = 3_600_000, MOST_LOOKS = 20;
/** What is in doubt is looked up again after so long; Discord has so long to say what it has written down. */
const AGAIN_MS = 60_000, PROOF_MS = 5000;
const plain = (v) => JSON.parse(JSON.stringify(v)), ENDED = '프로그램이 끝나서 중간에 멈췄습니다.';
/** What stands in Discord's record behind everything an apply does, and undoing it: by the number it is known as ours later. Nobody else's words can be these: what an AI writes stands in quotes behind ours. */
const reasonsOf = (id) => ({ apply: `distudio 프로그램으로 설계를 적용함 (적용 ${id})`, undo: `distudio 프로그램으로 적용을 되돌림 (적용 ${id})` });

/**
 * @param {{ keep: ReturnType<typeof import('./keep.mjs').keepOf>, view: ReturnType<typeof import('./view.mjs').viewOf>, ask: (call: import('./discord.mjs').Call, patience?: number) => Promise<any>, bot: string, now: () => number, turns: any, turn: any, jobs: Map<string, any>, lookedUp: Map<string, number>, work: (it: Promise<any>) => void, report: (error: unknown) => void }} from
 *   `turn`: that of this call, with `held` and `handOver`; `jobs`: what runs in this program, by record; `lookedUp`: when what is in doubt was asked for last; `work`: goes on after the answer
 */
export function appliesOf({ keep, view, ask, bot, now, turns, turn, jobs, lookedUp, work, report }) {
  const { applies } = keep, others = new Map(), isOpen = (r) => r.cutOffAt != null || (r.status === 'undone_partly' && r.after?.undo?.open === true), mine = (server) => [...jobs.values()].find((j) => j.server === server) ?? null;
  const liveOf = async (server) => { const raw = await view.raw(server); if (!raw) throw SAY.discordAway(); return { raw, archive: await keep.archive.get(server) }; };
  const personIn = (raw) => pictureOf(raw, { archive: { rows: {} }, now: now() }).person, stateIn = ({ raw, archive }) => plain(stateOf(pictureOf(raw, { archive, now: now() })));

  /** With the turn of this server: that of this call, or one of its own when nobody has it. @returns {Promise<any>} undefined: somebody is at work there */
  async function alone(server, act) {
    if (turn.held(server)) return act();
    const free = await turns.tryTake(server); if (!free) return undefined;
    try { return await act(); } finally { free(); }
  }

  // ── drafts ──
  /** core/draft-ids.mjs wants its answer at once, and a file takes a moment: it is given the draft, and what it would write is written then. */
  async function carryOn(server, { draft, names }, journal, live) {
    try {
      const had = draft && await keep.drafts.get(draft.id); let next = null;
      if (!had || !carryDraftOn({ get: () => had, save: (d) => { next = d; return { ok: true, version: 0 }; } }, { guildId: server, userId: bot, draft, names, made: journal.made, live }) || !next) return null;
      const saved = await keep.drafts.save(next); return saved.ok ? { draft: draft.id, version: saved.version } : null;
    } catch (e) { report(e); return null; }
  }
  const intentNow = async ({ after: { draft } }, live) => intentOf(draft && await keep.drafts.get(draft.draft), draft, live);
  async function giveDraftBack({ draft, intent }, r, live) {
    try { const saved = await keep.drafts.save({ id: draft.draft, version: draft.version, ...givenBack(intent, r, live) }); return saved.ok ? { draft: draft.draft, version: saved.version } : null; } catch (e) { report(e); return null; }
  }

  // ── records ──
  const change = (id, work2) => keep.hold(async (it) => { const r = await applies.get(id, it), next = r && work2(r); if (next) await applies.put(it, next); return next || null; });
  const finish = (id, { status, before, after, result }) => change(id, (r) => (r.status === 'running' ? { ...r, status, before, after, result, endedAt: now(), cutOffAt: null } : null));
  /** Nobody runs it any more: it ended when it last lived, and the server has not been looked at since. */
  const cutOff = (id) => change(id, (r) => (r.status === 'running' ? { ...r, status: 'partly', endedAt: r.result?.at ?? r.startedAt, cutOffAt: now() } : null));

  /** Discord's own record of what this apply, or undoing it, has made. @param {any} person  the bot, as it stands in the server @returns null: it cannot be read, and then nothing is taken for ours */
  async function proofs(r, person) {
    if (!holds(person, 'VIEW_AUDIT_LOG')) return null; const stop = new AbortController(), read = (asked) => ask({ method: 'GET', path: `/guilds/${r.guildId}/audit-logs?${new URLSearchParams(asked)}` });
    try { return await Promise.race([proofsIn({ read, bot: r.userId, reasons: reasonsOf(r.id), byNumber: true, from: r.startedAt, until: r.endedAt ?? now(), since: proofsSince(r) }), delay(PROOF_MS, null, { signal: stop.signal })]); } catch (e) { if (isRefusal(e)) throw e; return null; } finally { stop.abort(); }
  }
  async function closeApply(r, live, known) {
    const { before } = r, ref = r.result?.ref; if (!before?.state) return change(r.id, (is) => ({ ...is, cutOffAt: null, result: { ...is.result, kept: false } }));
    const { journal, changed, failed } = closedApply(r, live, known), draft = changed ? await carryOn(r.guildId, before, journal, live) : null; if (ref) await keep.shares.settle(ref, { delete: goneIn(journal) });
    return change(r.id, (is) => (is.cutOffAt == null ? null : { ...is, cutOffAt: null, before: withoutAsked(before), after: { journal, failed, draft }, result: { ...is.result, changed, done: changed, failed: failed.length, stage: ENDED } }));
  }
  /** How an undo stands, by the server of now: written down, and closed for the time being. */
  async function closeUndo(r, journal, live, { failed = [], stage, total, finished, draft }) {
    const { asked: _, ...undo } = r.after.undo, rest = undoOf({ before: r.before.state, journal, now: designOf(live), hidden: live.hidden, features: undo.features }), { status, nothing, failed: said } = undoStands(r, journal, rest, failed), had = await keep.archive.get(r.guildId), memories = memoriesOf(r.before.state, journal);
    await keep.archive.change(r.guildId, { remember: memories.flatMap((m) => (m.remember ? [archivedRow(m.remember.channel, m.remember.parent)] : [])), forget: memories.flatMap((m) => (m.remember || !Object.hasOwn(had.rows, m.forget) ? [] : [m.forget])) });
    if (nothing && undo.ref) await keep.shares.notUndone(undo.ref);
    return change(r.id, (is) => ({ ...is, status, after: { ...is.after, journal, ...(draft !== undefined && { draft }), undo: { ...undo, open: false, failed: said, stage, total, finished } } }));
  }
  /** A channel that is gone for the bot may only be hidden from it now. An administrator sees all; else Discord is asked, but not often: each no counts against the bot. */
  async function hiddenNow(raw, state, known) {
    if (holds(personIn(raw), 'ADMINISTRATOR')) return state;
    const here = new Set(raw.channels.map((c) => c.id)), lost = known.filter((id) => !here.has(id)), hidden = [];
    for (const [i, id] of lost.entries()) { if (i >= 5) { hidden.push(id); continue; } try { await ask({ method: 'GET', path: `/channels/${id}` }); hidden.push(id); } catch (e) { if (!(e instanceof Said && e.status === 404)) hidden.push(id); } }
    return { ...state, hidden: [...new Set([...state.hidden, ...hidden])] };
  }
  const knownIn = (r) => [...(r.before?.state?.channels ?? []).map((c) => c.id), ...Object.keys(r.after?.journal?.made?.channels ?? {})];
  /** The server as it is this moment, and what Discord has written down. */
  async function lookFor(r) { view.renew(); const at = await liveOf(r.guildId); return { live: await hiddenNow(at.raw, stateIn(at), knownIn(r)), known: await proofs(r, personIn(at.raw)) }; }
  /** Reads the server and closes what was cut off. */
  async function close(id) {
    const r = await applies.get(id); if (!r || !isOpen(r)) return;
    const { live, known } = await lookFor(r);
    if (r.cutOffAt != null) await closeApply(r, live, known); else await closeUndo(r, caughtUndo(r, live, known), live, { stage: ENDED });
  }
  /** What was in doubt at the end is looked up once more, now and then: Discord may not have answered, or have written it down only later. */
  async function settleDoubt(r) {
    const t = performance.now(); if (t - (lookedUp.get(r.id) ?? -Infinity) < AGAIN_MS) return; lookedUp.set(r.id, t);
    const { live, known } = await lookFor(r); if (!known) return;
    await change(r.id, (is) => { if (!is.after?.journal?.doubt || is.status === 'running' || isOpen(is)) return null; const { status, ...rest } = settledDoubt(is, live, known); return { ...is, ...rest, status: status ?? is.status }; });
  }
  /** Is it at work in another program? Then what that one writes down of it is shown. */
  const elsewhere = (r) => { const at = r.after?.undo?.open ? r.after.undo : r.result ?? {}; others.set(r.id, { status: 'running', phaseLabel: at.stage ?? '', totalTasks: at.total ?? 0, completedTasks: at.finished ?? 0, queuePosition: 0, results: { success: [], errors: [] }, channelIdMap: {}, roleIdMap: {} }); return r; };

  const listed = async (server) => {
    const all = (await applies.all()).filter((r) => r.guildId === server);
    for (const r of all) if (r.status === 'running' && !jobs.has(r.id)) { const cut = await alone(server, () => cutOff(r.id)); if (cut === undefined) elsewhere(r); else if (cut) Object.assign(r, { status: cut.status, endedAt: cut.endedAt, cutOffAt: cut.cutOffAt }); }
    return all;
  };
  const newest = async (server) => (await listed(server)).find((r) => canBeUndone(r))?.id ?? null;
  /** An undo and an apply count for the hour by how many things they were to change, and then by how many they did. */
  const countLately = async (server, it) => {
    const list = (await applies.all(it)).filter((r) => r.guildId === server && r.planId && r.startedAt > now() - HOUR).map((r) => r.result?.changed), undone = await keep.shares.undone(server, it);
    return list.every((n) => Number.isSafeInteger(n) && n >= 0) ? list.reduce((a, n) => a + n, undone) : null;
  };

  /** What would go with these channels, and what speaks of these roles: the onboarding, a rule of the automod, an emoji (who has them and which channels name them is seen in core/undo.mjs). What is not known is a yes; and who sits in a voice channel these addresses do not tell. @returns {Promise<Record<string, boolean>>} */
  async function used(server, ids, roles = []) {
    const { raw } = await liveOf(server), by = new Map(raw.channels.map((c) => [c.id, c])), person = personIn(raw);
    const said = Object.fromEntries(ids.map((id) => { const c = by.get(id); return [id, !c ? false : c.type === 4 ? false : [2, 13].includes(c.type) || c.last_message_id ? true : null]; })), open = ids.filter((id) => said[id] === null);
    const get = async (path, right) => { if (right && !holds(person, right)) return null; try { return await ask({ method: 'GET', path }); } catch (e) { if (isRefusal(e)) throw e; return null; } }, here = roles.filter((id) => raw.guild.roles.some((r) => r.id === id));
    for (const id of roles) said[id] = false;
    if (here.length) {
      const [boarding, rules, emojis] = await Promise.all([raw.guild.features?.includes('COMMUNITY') ? get(`/guilds/${server}/onboarding`) : { prompts: [] }, get(`/guilds/${server}/auto-moderation/rules`, 'MANAGE_GUILD'), get(`/guilds/${server}/emojis`)]), known = [boarding?.prompts, rules, emojis].every(Array.isArray), text = known ? JSON.stringify([boarding.prompts, rules, emojis]) : '';
      for (const id of here) said[id] = !known || text.includes(`"${id}"`);
    }
    if (open.length > MOST_LOOKS) for (const id of open) said[id] = true;
    else if (open.length) {
      const [invites, webhooks, active] = await Promise.all([get(`/guilds/${server}/invites`, 'MANAGE_GUILD'), get(`/guilds/${server}/webhooks`, 'MANAGE_WEBHOOKS'), get(`/guilds/${server}/threads/active`)]);
      for (const id of open) { const shut = [0, 5].includes(by.get(id).type) ? await get(`/channels/${id}/threads/archived/private?limit=1`, 'MANAGE_THREADS') : { threads: [] }; said[id] = ![invites, webhooks, active?.threads, shut?.threads].every(Array.isArray) || shut.threads.length > 0 || invites.some((x) => x.channel?.id === id) || webhooks.some((x) => x.channel_id === id) || active.threads.some((x) => x.parent_id === id); }
    }
    return said;
  }

  /** Begins an apply or an undo and answers at once; what `begin` in core/ports.d.ts says of it. The caller has just read the server, and holds its turn. */
  async function begin({ guildId, connectionId = null, via, plan, upTo, mayStart, undo, work: does, bound, grant }) {
    const first = plan && await startedBy(guildId, plan.id); if (first) return { again: first };
    const other = mine(guildId); if (other || !turn.held(guildId)) throw busy(other?.id ?? null);
    const read1 = readOrder(plain(plan ? plan.sends : does.sends), guildId); if (read1.refused) throw new Error('alone: what was kept is no order');
    const { order } = read1, id = undo ? undo.id : randomUUID(), at = await liveOf(guildId), live = stateIn(at), started = now(); let record, notes;
    if (plan) {
      notes = notesOf({ order, since: started, now: () => performance.now(), write: ({ journal }) => note(journal) });
      const before = { ...notes.take(pictureOf(at.raw, { archive: at.archive, now: started })), names: plan.kept.names, draft: plan.draftId && { id: plan.draftId, version: plan.draftVersion } };
      record = { id, guildId, userId: bot, connectionId, via, planId: plan.id, approvalId: grant.approval ?? null, status: 'running', startedAt: started, endedAt: null, cutOffAt: null, result: { changed: upTo, ref: grant.ref }, before, after: { journal: notes.journal } };
    } else {
      const { hasBefore: _, ...had } = undo; record = { ...had, status: 'undone_partly', after: begunUndo(undo, does, { at: started, ref: grant.ref, features: [...(at.raw.guild.features ?? [])] }) };
      notes = notesOf({ order, before: undo.before, journal: plain(record.after.journal), asked: does.asked, since: started, now: () => performance.now(), write: ({ journal }) => note(journal) });
    }
    const intent = undo ? await intentNow(undo, live) : null;
    /** Inside of one `hold`: of several at once each counts those before it, and the yes goes with the start. */
    const write = async (it, yes) => {
      if (plan) { const was = (await applies.all(it)).find((r) => r.guildId === guildId && r.planId === plan.id); if (was) return { again: was.id }; if (!yes) mayStart?.(await countLately(guildId, it)); await applies.makeRoom(it); } else {
        const is = await applies.get(id, it); if (!is || !canBeUndone(is) || isOpen(is) || printOf(is.after.journal) !== printOf(undo.after.journal)) throw UNDO.before();
        if (yes && yes.touches !== bound) throw UNDO.otherwise(); if (!yes) mayStart?.(await countLately(guildId, it));
      }
      await yes?.use(it); if (undo) await keep.shares.undoing(it, { ref: grant.ref, server: guildId, count: does.changes }); await applies.put(it, record); return null;
    };
    const again = grant.use ? await grant.use(write) : await keep.hold((it) => write(it, null)); if (again) return again;

    const job = { id, server: guildId, status: 'running', phaseLabel: '', totalTasks: 0, completedTasks: 0, queuePosition: 0, results: { success: [], errors: [] }, channelIdMap: {}, roleIdMap: {} }, over = turn.handOver(guildId); jobs.set(id, job);
    let writing = null;
    /** Now and then, so that little is missing when the program is killed: what is, is found out from the server. One at a time. */
    function note(journal) {
      if (writing) return; const kept = plain(journal), stand = { stage: String(job.phaseLabel).slice(0, 200), total: job.totalTasks, finished: job.completedTasks };
      writing = change(id, (r) => (undo ? (r.after?.undo?.open ? { ...r, after: { ...r.after, journal: kept, undo: { ...r.after.undo, ...stand } } } : null) : r.status === 'running' ? { ...r, after: { ...r.after, journal: kept }, result: { ...r.result, ...stand, at: now() } } : null)).catch(report).finally(() => { writing = null; });
    }
    work(go({ job, order, record, notes, written: async () => { await writing; }, at, undo, does, intent, upTo, grant }).catch(report).finally(() => { jobs.delete(id); over(); }));
    return { apply: id, status: 'running', waiting: 0 };
  }

  async function go({ job, order, record, notes, written, at, undo, does, intent, upTo, grant }) {
    const { id, guildId: server } = record;
    const mirror = mirrorOf({ ask, raw: at.raw, archive: at.archive, now, reason: reasonsOf(id)[undo ? 'undo' : 'apply'], keepArchive: (what) => keep.archive.change(server, what), read: async () => { view.renew(); return view.raw(server); }, everybody: async () => { const got = await view.everybody(server); return 'members' in got ? got.members : null; } });
    let progress = null, why = null;
    const failed = (message) => { if (job.status === 'running') { Object.assign(job, { status: 'failed', phaseLabel: STAGE.broken }); why = message; } };
    /** Somebody may have written there, or have been given the role, since it was looked at. */
    const mayNot = undo && (async (r) => {
      let inUse = false;
      if (r.call === 'channel.delete' && !does.used.channels.includes(r.id)) { view.renew(); inUse = await used(server, [r.id]).then((u) => u[r.id], () => true); }
      if (r.call === 'role.delete' && !does.used.roles.includes(r.id)) { view.changed(server); inUse = await view.everybody(server).then((g) => !('members' in g) || g.members.some((m) => m.roles.includes(r.id)), () => true); }
      return inUse ? { message: 'in use by now', code: 'inUse', reasonCode: 'inUse' } : null;
    });
    let end = null, live = null;
    try {
      end = await runOrder(order, { mirror, job, notes, mayNot, onStep: (p) => { progress = p; if (mirror.gone) failed(STAGE.thrownOut); } });
      if (end?.error !== undefined) failed(end.code ? end.error : STAGE.failed); else if (end) job.status = 'completed';
    } catch (e) { report(e); failed(STAGE.failed); }
    await written(); view.changed(server);
    try { await mirror.look(); live = plain(stateOf(mirror.picture())); } catch (e) { report(e); }
    // Without a look at the end nobody knows how it stands: it is left as one that was cut off, and closed by whoever reaches Discord next.
    if (!live) { await (undo ? change(id, (r) => ({ ...r, after: { ...r.after, journal: plain(notes.journal) } })) : change(id, (r) => ({ ...r, status: 'partly', endedAt: now(), cutOffAt: now(), after: { ...r.after, journal: plain(notes.journal) } }))); return; }
    let known = null; if (notes.doubt) { live = await hiddenNow(mirror.raw, live, knownIn({ before: record.before, after: { journal: notes.journal } })); known = await proofs(record, personIn(mirror.raw)).catch((e) => { report(e); return null; }); }
    const { journal, changed } = notes.end(mirror.picture(), known, live.hidden), { results, totalTasks: total, completedTasks: finished } = job, broken = job.status !== 'completed', sorted = order.channels.some((c) => c.moved), stage = String(why ?? (broken ? STAGE.stopped : STAGE.over)).slice(0, 200);
    let deleted;
    if (undo) {
      const left = new Set(madeIn(journal)); deleted = [...does.goes.channels, ...does.goes.roles].filter((x) => !left.has(x)).length;
      await closeUndo(record, journal, live, { failed: notDone(results, sorted), stage, total, finished, ...(intent && { draft: await giveDraftBack(intent, { before: record.before, after: { journal } }, live) }) });
    } else {
      const said = endOf({ results, changed, broken, sorted, journal }), draft = changed ? await carryOn(server, record.before, journal, live) : null; deleted = goneIn(journal);
      await finish(id, { status: said.status, before: withoutAsked(record.before), after: { journal, failed: said.failed, draft }, result: { changed: upTo, ref: grant.ref, ...said.result, total, finished, stage } });
    }
    grant.settle({ delete: deleted });
    await tellLog({ server, progress, mirror, stopped: broken, title: undo && (broken ? STAGE.undoneStopped : STAGE.undone) });
  }

  /** One entry in the log channel of the archive, when there is one. Without names: who reads along there is not looked at. */
  async function tellLog({ server, progress, mirror, stopped, title }) {
    try {
      const { log } = await keep.archive.get(server); if (!log || !progress || !mirror.raw.channels.some((c) => c.id === log && c.type === 0)) return;
      const picture = mirror.picture(), said = entry(lookAgain(progress, picture), picture, { who: null, names: false, stopped, now: new Date(now()) }); if (!said) return;
      await ask({ method: 'POST', path: `/channels/${log}/messages`, body: { embeds: [title ? { ...said, title } : said], allowed_mentions: { parse: [] } } });
    } catch (e) { report(e); }
  }

  const startedBy = async (server, planId) => (await applies.all()).find((r) => r.guildId === server && r.planId === planId)?.id ?? null;
  return {
    startedBy, newest, used, begin,
    changedLately: (server) => countLately(server),
    /** Has this very program done it with this bot within the hour? */ fresh: (r, connectionId) => r.userId === bot && r.connectionId === connectionId && now() - r.startedAt < HOUR,
    busy: async (server) => mine(server)?.id ?? null, job: (id) => jobs.get(id) ?? others.get(id) ?? null,
    state: async (server) => { const at = await liveOf(server); return stateIn(at); },
    async get(server, id) {
      const r = await applies.get(id); if (!r || r.guildId !== server) return null; if (jobs.has(id)) return r;
      if (r.status !== 'running' && !isOpen(r)) { if (r.after?.journal?.doubt && r.before?.state) { await settleDoubt(r).catch(report); return applies.get(id); } return r; }
      const done = await alone(server, async () => { if (r.status === 'running') await cutOff(id); await close(id); return true; });
      return done ? applies.get(id) : elsewhere(r);
    },
    async list(server, { limit, before = null }) {
      const all = await listed(server), from = before === null ? 0 : all.findIndex((r) => r.id === before) + 1; if (before !== null && !from) return null;
      return { records: all.slice(from, from + limit), more: all.length > from + limit };
    },
    /** What was cut off on this server is closed. @param {string} server */
    async closeAll(server) { for (const r of await listed(server)) if (!jobs.has(r.id) && !others.has(r.id) && (r.cutOffAt != null || r.status === 'undone_partly')) await alone(server, () => close(r.id)); },
  };
}
