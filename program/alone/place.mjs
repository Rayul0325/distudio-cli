/**
 * One's own bot as a place where the features run, without distudio.xyz: the way in is core/call.mjs, with hooks for a
 * person who is not signed in anywhere. What a feature may do is what the bot may do in Discord and what somebody has
 * switched on for the server; the rules, risks, words and measures are those of core, in the order of the gate of
 * distudio.xyz (server-utils/ai/gate.mjs, where that order is written down). tests/alone-same.test.mjs asks both the same.
 *
 * Nothing is remembered between two calls but the token, how much Discord still takes, and what runs.
 */
import { randomUUID } from 'node:crypto';
import { SAY as CORE, judge, reachOn } from '../../core/access.mjs';
import { call } from '../../core/call.mjs';
import { ASKS, CONFIRMS, actText, missing, sendsText, touchesText, wordsFor } from '../../core/confirm.mjs';
import { isRefusal, refusal } from '../../core/errors.mjs';
import { busy } from '../../core/apply-said.mjs';
import { undoNow } from '../../core/features/apply.mjs';
import { FEATURE_NEEDS } from '../../core/features/needs.mjs';
import { counts, planOf, rules } from '../../core/gate-rules.mjs';
import { withoutAddresses } from '../../core/hide.mjs';
import { REFUSED, drawsOf, sharesOf, tooMany, workOf } from '../../core/limits.mjs';
import { SAYS } from '../../core/manage-words.mjs';
import { isStale, noPlan, staleRefusal } from '../../core/plan.mjs';
import { appliesOf } from './applies.mjs';
import { confirmOf } from './confirm.mjs';
import { discordOf } from './discord.mjs';
import { handsOf, recordOf } from './hands.mjs';
import { keepOf } from './keep.mjs';
import { SAY, here, ofOwnBot, wordsHere } from './say.mjs';
import { turnsOf } from './turns.mjs';
import { viewOf } from './view.mjs';

/** Their files may come from a slow place, and nothing is judged by which emojis there are. */
const NO_TURN = 'emoji.add';
const OPEN_DOOR = { state: 'open', level: 'risky', guilds: [] };
const fault = (message) => new Error(`alone: ${message}`), must = (no) => { if (no) throw no; };
const own = (table, name) => (table && Object.hasOwn(table, name) ? table[name] : undefined);

/**
 * @param {{ folder: any, ownBot: ReturnType<typeof import('./own-bot.mjs').ownBotOf>, discord?: string, now?: () => number, limits?: any, asks?: typeof ASKS, patience?: number, strict?: boolean, report?: (error: unknown) => void, file?: any }} from
 *   `discord`: another address than Discord's, for tests (discord.mjs takes only one on this computer); `limits`: of the requests; `patience`: for a turn
 * @returns {import('../way.mjs').Place & { settled: () => Promise<void>, busy: () => boolean, stop: () => void, context: (bot: any, server: string | null) => any }}
 */
export function ownBotPlace({ folder, ownBot, discord: base, now = Date.now, limits: given, asks = ASKS, patience, strict = false, report = () => {}, file }) {
  const turns = turnsOf({ folder, patience }), jobs = new Map(), going = new Set(), looked = new Set(), lookedUp = new Map(); let line = null;
  /** What goes on after an answer. The program does not end before it. */
  const work = (it) => { const p = Promise.resolve(it).catch(report).finally(() => going.delete(p)); going.add(p); };
  const clientFor = ({ token, made }) => { if (line?.made !== made || line.token !== token) line = { made, token, client: discordOf({ token, ...(base && { base }), limits: given }), shared: { all: new Map() } }; return line; };

  /** Everything that one call needs, for this bot. */
  function context(bot, server) {
    const { client, shared } = clientFor(bot), keep = keepOf({ folder, bot: bot.id, now }), turn = turns.one(), at = { refused: 0, changed: false, full: null, counted: Promise.resolve() };
    const tries = () => sharesOf(REFUSED).filter((s) => s.per !== 'guild' || server !== null);
    /** After many answers that said no nothing more is asked for a while: Discord counts them against the bot. But once something was changed nothing of the call is stopped any more: what follows may be the second half of it. */
    const mayAsk = async () => { if (at.changed) return; at.full ??= keep.shares.look({ ref: randomUUID(), server, shares: tries() }); const no = await at.full; if (!no.ok) throw tooMany(no, 1); };
    const refused = () => { at.refused += 1; const p = keep.shares.add({ server, shares: tries() }).catch(report); work(p); at.counted = Promise.all([at.counted, p]); at.full = p.then(() => keep.shares.look({ ref: randomUUID(), server, shares: tries() })); };
    const whole = async (request, wait) => { const got = await client.whole(request, { refused, ...(request.method === 'GET' && { mayAsk }), ...(wait && { patience: wait }) }); if (request.method !== 'GET') at.changed = true; return got; }, ask = async (request, wait) => (await whole(request, wait)).body;
    const view = viewOf({ ask, bot: bot.id, shared, now, archive: keep.archive.get }), applies = appliesOf({ keep, view, ask, bot: bot.id, now, turns, turn, jobs, lookedUp, work, report });
    return { keep, view, ask, whole, turn, applies, at, mayAsk, refused, confirm: confirmOf({ keep, whole, bot: bot.id, now, later: work, asks }) };
  }

  // ── may this be done? ──
  /** What core/access.mjs judges by. There is no outer door, no sign-in and no person here: the bot stands for all of them. */
  const factsOf = ({ server, setting, guild, kind, needs }) => ({
    door: OPEN_DOOR, connection: { kind: 'own-bot', guilds: [server ?? '0'], level: 'risky' }, server, kind, needs: { person: [], bot: needs.bot }, agreed: true, ownerAgreed: true, guild,
    setting: setting ? { level: setting.level, enabledBy: setting.owner, enabledAt: setting.at } : null,
  });
  const judged = (facts) => { const no = judge(facts); return no && here(no, facts.server ?? ''); };
  /** Another owner, or the bot was away: what was switched on, and what waits for a yes there, ends for good. */
  async function endOld(bot, ctx, server, no) { if (!['owner_changed', 'bot_came_back'].includes(no?.details?.why)) return; await ownBot.allow(bot.id, server, null); await ctx.confirm.endAll(server); }

  /** The owner's yes to what this call would do, bound to all that server-utils/ai/confirm.mjs binds it to. */
  async function askOwner(ctx, { feature, params, meta, server, guild, who, ports }) {
    const entry = own(CONFIRMS, feature.name), { keep, view, applies } = ctx; if (!entry || server === undefined) throw fault(`what a yes to ${feature.name} is bound to is not written down`);
    const plan = entry.plan ? await planOf(params, { who, ports }) : null; if (entry.plan && !plan) throw noPlan();
    const inRun = !!(plan || entry.inRun), print = keep.fingerprint, sendsHash = plan ? plan.sendsHash : print(sendsText(feature.name, params)), actHash = plan ? sendsHash : print(actText(feature.name, params));
    let is, design, lately;
    try { [is, design, lately] = await Promise.all([Promise.all(Object.entries(entry.reads?.(params) ?? {}).map(async ([k, what]) => [k, await ports.things.read(server, what[0], what[1], what[2], who)])).then(Object.fromEntries), plan && ports.servers.read(server), plan && applies.changedLately(server)]); } catch (e) { if (isRefusal(e)) throw e; report(e); throw CORE.notRead(); }
    if (plan && !design) throw CORE.notRead();
    const lost = !plan && missing(feature.name, params, is), changed = plan && isStale(plan, design);
    const yes = await ctx.confirm.confirm({
      server, feature: feature.name, planId: plan?.id ?? null, sendsHash, actHash, touchesHash: plan ? plan.touchesHash : lost ? null : print(touchesText(feature.name, params, is)), owner: guild.owner, named: meta.approval, stale: changed ? staleRefusal(changed, [], design) : null,
      words: () => wordsFor({ feature, params, now: plan ? { design: design.design, changedLately: lately } : is, plan, server: guild.name, by: { name: '', username: '' }, byOwner: false, connection: meta.client ?? 'distudio', alone: true }),
    });
    view.changed(server); return { ...yes, inRun }; // who is in it as well: he may have taken his time
  }

  /** @type {import('../way.mjs').Place['run']} */
  async function run(feature, params, { meta, signal }) {
    const bot = await ownBot.open(), sent = JSON.stringify([params, meta]); if (sent.includes(bot.token)) throw SAY.tokenInValues();
    const server = own(FEATURE_NEEDS, feature.name)?.open ? undefined : typeof params?.server === 'string' ? params.server : undefined, ctx = context(bot, server ?? null), { keep, view, turn, applies } = ctx;
    const at = { ref: randomUUID(), line: null, taken: null, settled: false, nothing: false, changing: false, yes: null, used: false, approval: null, wrote: Promise.resolve() };
    const later = (f) => { at.wrote = at.wrote.then(f).catch(report); work(at.wrote); };
    const settle = (used) => { at.settled = true; if (at.taken) later(() => keep.shares.settle(at.ref, used)); }, giveBack = (which) => settle(Object.fromEntries((at.taken ?? []).filter(which).map((s) => [s.kind, 0])));
    /** Surely nothing was done to the server. */
    const unused = () => { at.nothing = true; giveBack((s) => s.per !== 'user'); };
    const caller = { connectionId: 'own-bot', userId: bot.id, kind: 'own-bot', name: 'distudio' };
    /** A call that is judged, counted and put into words is worked out once. */
    const undos = new Map(), undoing = (guildId, id, who) => { if (!undos.has(id)) undos.set(id, undoNow(ports, guildId, id, who)); return undos.get(id); };
    const ports = {
      ...view.ports(() => ports), drafts: keep.drafts, plans: keep.plans, applies, undoing, fingerprint: keep.fingerprint,
      hands: async (id, _by, why) => handsOf({ view, ask: ctx.ask, server: id, bot: bot.id, reason: recordOf(feature.about, meta?.client, why), now, archive: await keep.archive.get(id), keepArchive: (it) => keep.archive.place(id, it), ...(file && { file }) }),
    };

    async function may({ feature: f, params: p, meta: m, who }) {
      const needs = own(FEATURE_NEEDS, f.name), switched = await ownBot.servers(bot.id), setting = server === undefined ? null : own(switched, server) ?? null; if (!needs) throw fault(`what ${f.name} needs is not written down`);
      let kind = f.kind, guild; const facts = () => factsOf({ server, setting, guild, kind, needs });
      const look = async () => { guild = await view.facts(server); const no = judged(facts()); await endOld(bot, ctx, server, no); must(no); };
      if (server !== undefined) { if (!setting || setting.level === 'off') must(judged(facts())); await look(); }
      const seen = () => ({ server, person: guild?.bot ?? null, bot: guild?.bot ?? null, who, meta: m, ports }), writes = f.kind === 'write' || f.kind === 'risky';
      if (server !== undefined && writes && f.name !== NO_TURN) {
        const free = await turns.take(server), runs = free ? null : (await applies.list(server, { limit: 50 })).records.find((r) => applies.job(r.id)); if (!free) throw !runs ? SAYS.waited() : f.name.startsWith('apply.') ? busy(runs.id) : SAYS.applying();
        turn.has(server, free); if (!looked.has(server)) { looked.add(server); await applies.closeAll(server); }
        view.changed(server); await look();
      }
      // What is worked out before anybody can say whether it may be done is paid at once and not given back.
      const size = f.name.startsWith('apply.') && writes ? (await Promise.all([view.guild(server), view.channels(server)])).reduce((n, x) => n + (x.roles ?? x).length, 0) : 0, costs = sharesOf(workOf(f.name, () => size));
      if (costs.length) { const paid = await keep.hold((it) => keep.shares.take(it, { ref: `${at.ref}/work`, server, shares: costs })); if (!paid.ok) throw tooMany(paid, costs[0].count); }
      let servers;
      if (needs.each) {
        const ids = Object.keys(switched).filter((id) => switched[id].level !== 'off'); if (!ids.length) throw SAY.noServers();
        const all = await Promise.all(ids.map(async (id) => { const it = factsOf({ server: id, setting: switched[id], guild: await view.facts(id), kind, needs }), no = judged(it); await endOld(bot, ctx, id, no); return { id, no, known: it.guild.known, level: reachOn(it) }; }));
        servers = { there: all.filter((s) => !s.no).map(({ id, level }) => ({ id, level })), unknown: all.filter((s) => !s.known).length };
      }
      if (f.kind === 'risky' || (f.riskyWhen && await isRisky(f, p, seen()))) kind = 'risky';
      if (server !== undefined) must(judged(facts()));

      const draws = drawsOf(f.name, p), told = Object.values(draws).includes(true) ? await own(counts, f.name)?.(p, seen()) : undefined, shares = sharesOf(draws, told), asked = { ref: at.ref, server: server ?? null, shares };
      const fits = (no) => { if (!no.ok) throw no.why === 'too_many' ? tooMany(no, shares.find((s) => s.kind === no.kind).count) : fault(`shares: ${no.why}`); };
      if (writes) await ctx.mayAsk(); if (kind === 'risky' && shares.length) fits(await keep.shares.look(asked));
      await f.ready?.(p, { ...handed, meta: m, who, grant: { server, person: null, bot: guild?.bot ?? null } });
      if (kind === 'risky') {
        try { at.yes = await askOwner(ctx, { feature: f, params: p, meta: m, server, guild, who, ports }); } catch (e) { if (isRefusal(e) && typeof e.details?.approval === 'string') at.approval = e.details.approval; throw e; }
        at.approval = at.yes.approval;
      }
      // As the owner's yes was given: who owns the server now, and what the bot may, is asked for once more, and the yes itself last of all.
      if (server !== undefined && f.kind !== 'read') { view.renew(); await look(); if (at.yes && at.yes.owner !== guild.owner) { await at.yes.drop(); throw CORE.yesGone(at.approval, 'expired'); } }
      if (at.yes && !at.yes.inRun) await at.yes.still();
      if (signal?.aborted) throw SAY.givenUp();
      if (f.kind !== 'read' || shares.length) await keep.hold(async (it) => {
        const no = shares.length ? await keep.shares.look(asked, it) : { ok: true }; fits(no);
        if (f.kind !== 'read') try { at.line = await keep.log.begin(it, { server: server ?? null, feature: f.name, via: m.via, client: m.client === undefined ? null : withoutAddresses(m.client) }); } catch (e) { report(e); throw CORE.notWritten(); }
        if (shares.length) { await keep.shares.take(it, asked); at.taken = shares; }
        if (at.yes && !at.yes.inRun) { await at.yes.use(it); at.used = true; }
      });
      at.changing = writes;
      const { yes } = at;
      return {
        ref: at.ref, server, person: null, bot: guild?.bot ?? null, approval: at.approval, touches: yes?.touches ?? null, settle, unused, ...(servers && { servers }),
        /** Uses the yes together with what is written down of the start (applies.mjs). */
        ...(yes?.inRun && { use: async (start) => { await yes.still(); const got = await keep.hold((it) => start(it, yes)); at.used = !got; return got; } }),
      };
    }
    async function isRisky({ riskyWhen, name }, p, seen) { const rule = own(rules, riskyWhen); try { return (await rule(p, seen, name)) !== false; } catch (e) { if (isRefusal(e)) throw e; report(e); return true; } }

    const handed = { alone: true, strict, report, ports };
    try {
      const answer = await call({ feature: feature.name, params, meta }, { ...handed, enter: () => caller, may });
      const code = answer.ok ? 'OK' : answer.error.code;
      if (!answer.ok && at.taken && !at.settled && code !== 'E_FAILED') unused();
      if (!answer.ok && at.changing && !ctx.at.refused) ctx.refused();
      if (at.yes && at.used) at.yes.over(!answer.ok ? 'failed' : at.yes.inRun ? 'started' : 'done');
      const nothing = at.nothing || (!at.settled && !['OK', 'E_FAILED'].includes(code)); if (at.line) later(() => keep.log.finish(at.line, { code, approval: at.approval, stays: at.changing && !nothing }));
      await Promise.all([at.wrote, ctx.at.counted]); // the next call goes by it
      if (answer.ok) return wordsHere(answer.result);
      // An error that nobody foresaw: "could not" would say more than is known.
      if (at.changing && code === 'E_FAILED' && !answer.error.details) throw CORE.lost();
      const { message, next, details } = answer.error; throw refusal(code, { message: ofOwnBot(message), next: ofOwnBot(next), details });
    } finally { turn.leave(); }
  }

  /** Until all that goes on after an answer has ended: an apply, the last word on a message. */
  const settled = async () => { while (going.size) await Promise.allSettled([...going]); };
  return {
    run, settled, context, busy: () => going.size > 0, /** Applies end between two steps, and say so in their records. */ stop() { for (const job of jobs.values()) if (job.status === 'running') job.status = 'failed'; },
  };
}
