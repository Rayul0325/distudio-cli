import { UNDO, busy, canBeUndone, lineOf, needsYesNow, noApply, stateNow, statusOf, undoRefused } from '../apply-said.mjs';
import { before as trouble } from '../acting.mjs';
import { designOf } from '../apply-state.mjs';
import { broughtIn } from '../bot-places.mjs';
import { canonicalText } from '../canonical.mjs';
import { cut } from '../channel-name.mjs';
import { refusal } from '../errors.mjs';
import { deletesIn, isStale, makePlan, needsYes, noPlan, recount, staleRefusal, withNamed } from '../plan.mjs';
import { doing } from '../plan-touches.mjs';
import { channelsMade, rolesMade, undoWork } from '../undo.mjs';
import { group } from './declare.mjs';
import { draftOf, serverOf } from './design.mjs';
import { all, anyId, channel, count, flag, id, int, limit, link, map, list, obj, one, opt, orNull, own, risk, role, roleId, said, server, some, text, thing, when, who, why } from './shapes.mjs';

const plan = text(64, '계획 번호', { min: 64, pattern: '^[0-9a-f]{64}$', like: 'apply.plan이 준 64자', example: 'a'.repeat(64) }), apply = own('적용 번호');
const left = obj({ ...thing, ...why });
const STATES = ['queued', 'running', 'done', 'partly', 'failed', 'undone', 'undone_partly'];

/** What would happen, worked out and kept. Nothing is changed by it, neither in Discord nor in the draft. */
async function planOf(params, handed) {
  const { ports, who } = handed, draft = await draftOf(handed, params);
  // How many people see something new can only be told when all of them are known, so everybody is asked for.
  const server = await serverOf(handed, params.server, { userId: who.userId, everybody: true });
  const [handedOut, changedLately] = await Promise.all([ports.servers.handedOut?.(params.server) ?? null, ports.applies?.changedLately(params.server) ?? null]);
  const input = { draft: { guildId: draft.guildId, design: draft.design, server: draft.server }, server: withNamed(server, draft.design.channels), handedOut, changedLately };
  const made = ports.reckon ? await ports.reckon('makePlan', input, { channels: server.design.channels.length, groups: server.people.groups.length }) : makePlan(input);
  if (made.refused) throw refusal('E_BAD_PARAMS', { message: `이 초안은 적용할 수 없습니다. ${made.refused.message}`, next: 'design.check로 고칠 것을 확인하고 초안을 고치세요.', details: { problems: [{ path: 'draft', message: made.refused.message }] } });
  const { sends, asked, kept, answer } = made, print = async (value) => ports.fingerprint(canonicalText(value));
  const { id, expiresAt } = await ports.plans.add({ userId: who.userId, connectionId: who.connectionId, guildId: draft.guildId, draftId: draft.id, draftVersion: draft.version, sends, kept, sendsHash: await print(asked), touchesHash: await print(kept.touches) });
  return { plan: id, expiresAt: new Date(expiresAt).toISOString(), ...answer };
}

/** The record to undo, or why it cannot be undone. @returns {Promise<{ refused?: undefined, record: any } | { refused: import('../errors.mjs').Refusal, record?: undefined }>} */
async function toUndo({ applies }, guildId, id) {
  if (applies.job(id)) return { refused: busy(id) };
  const record = await applies.get(guildId, id), refused = record ? undoRefused(record, await applies.newest(guildId)) : noApply(); return refused ? { refused } : { record };
}
/** Whatever goes wrong before the start has changed nothing: the shares are given back, also when nobody foresaw it. */
const orGiveBack = (work) => async (params, handed) => { try { return await work(params, handed); } catch (error) { handed.grant.unused(); throw error; } };
const free = async ({ server }, { applies }) => { const id = await applies.busy(server); if (id !== null) throw busy(id || null); };
/** A role that people come to by it is given by whoever applies it: he has to be allowed to, as when he changes the settings of the bot (core/features/bot.mjs). */
async function mayBring(guildId, risks, handed) {
  const ids = broughtIn(risks); if (!ids.length || !handed.ports.hands) return;
  try { await (await handed.ports.hands(guildId, { userId: handed.who.userId })).may.brings(ids); } catch (e) { throw trouble(e, handed); }
}
/** Nobody is asked while another one runs, or for what may not be done; what this connection has started before is told. */
const runReady = async (params, handed) => { const { ports, who } = handed; if (await ports.applies.startedBy(params.server, params.plan, who.connectionId)) return; await free(params, ports); await mayBring(params.server, (await ports.plans.get(params.plan, who.connectionId))?.kept.risks ?? [], handed); };
/** The undo as this call has looked at it. */
const undoing = async (guildId, id, { ports, who }) => { const it = await (ports.undoing ? ports.undoing(guildId, id, who) : undoNow(ports, guildId, id, who)); if (it.refused) throw it.refused; return it.work; };
const undoReady = async (params, handed) => {
  await free(params, handed.ports); const work = await undoing(params.server, params.apply, handed);
  if (work.opensMore) throw UNDO.opensMore();
  await mayBring(params.server, work.risks, handed);
};

/** What was kept is carried out and nothing else. The same call again gets the number of the first, also when the plan has ended since. */
async function run({ server: guildId, plan: id }, handed) {
  const { ports, who: { userId, connectionId }, grant, meta } = handed, { applies } = ports;
  const told = async (first) => { grant.unused(); const record = await applies.get(guildId, first); if (!record) throw noApply(); return stateNow(record, applies.job(first)); };
  const first = await applies.startedBy(guildId, id, connectionId); if (first) return told(first);
  const plan = await ports.plans.get(id, connectionId); if (!plan || plan.guildId !== guildId) throw noPlan();
  const handedOut = await (ports.servers.handedOut?.(guildId) ?? null), no = (now) => { const changed = isStale(plan, now); return staleRefusal(changed, changed ? [] : recount(plan, now, handedOut).more, now); };
  // The last look: from here to the start nothing waits.
  const stale = no(await serverOf(handed, guildId, { userId, everybody: true })); if (stale) throw stale;
  const mayStart = (changedLately) => { const reasons = needsYes(plan, changedLately); if (reasons.length) throw needsYesNow(reasons); };
  const got = await applies.begin({ guildId, userId, connectionId, via: meta.via, plan, upTo: doing(plan.sends.channels).length + doing(plan.sends.roles).length + deletesIn(plan), mayStart, grant, still: no });
  return got.again ? told(got.again) : got;
}

/**
 * An undo as it would be now (undoWork in core/undo.mjs), for whoever asks.
 * @param {import('../ports.d.ts').Ports} ports @param {string} guildId @param {string} id @param {{ userId: string, connectionId?: string }} who
 * @returns {Promise<{ refused: import('../errors.mjs').Refusal } | { refused?: undefined, record: any, server: any, work: any }>}
 */
export async function undoNow(ports, guildId, id, { userId }) {
  const { applies } = ports, { record, refused } = await toUndo(ports, guildId, id); if (refused) return { refused };
  const handedOut = await (ports.servers.handedOut?.(guildId) ?? null), server = await serverOf({ ports }, guildId, { userId, everybody: true });
  const used = await applies.used(guildId, channelsMade(record.after), rolesMade(record.after)), now = await applies.state(guildId), changedLately = await applies.changedLately(guildId);
  const input = { id, before: record.before.state, journal: record.after.journal, now, server: withNamed(server, designOf(record.before.state).channels), handedOut, used, changedLately, foreign: record.connectionId === null || record.userId === null || record.userId !== userId };
  const work = await (ports.reckon ? ports.reckon('undoWork', input, { channels: server.design.channels.length, groups: server.people.groups.length }) : undoWork(input));
  return work ? { record, server, work } : { refused: UNDO.tooMany() };
}
async function undo({ server: guildId, apply: id }, handed) {
  // What comes by it now and did not then is no part of the yes, or needs one. Whether he may give it is asked before the last look.
  await mayBring(guildId, (await undoing(guildId, id, handed)).risks, handed);
  const { ports, who, grant } = handed, it = await undoNow(ports, guildId, id, who); if (it.refused) throw it.refused;
  const { record, work } = it, print = async (work1) => ports.fingerprint(canonicalText(work1.bound));
  if (work.reasons.length && !grant.use) throw UNDO.moreRisky();
  if (work.opensMore) throw UNDO.opensMore();
  const bound = await print(work), still = async () => { const later = await undoNow({ ...ports, applies: { ...ports.applies, job: () => null, get: () => record, newest: () => id } }, guildId, id, who); return later.refused ?? ((await print(later.work)) === bound ? null : UNDO.otherwise()); };
  // Others may have begun since it was counted.
  const mayStart = (changedLately) => { if (needsYes({ sends: work.sends, kept: { risks: work.risks } }, changedLately).some((r) => r.code !== 'deletes')) throw UNDO.moreRisky(); };
  const got = await ports.applies.begin({ guildId, userId: who.userId, undo: record, work, bound, mayStart, grant, still }), said = (list) => list.map((x) => ({ ...x, ...(x.name !== undefined && { name: cut(x.name) }) }));
  return { ...got, untouched: said(work.untouched), lost: said(work.lost) };
}

async function status({ server: guildId, apply: id }, { ports: { applies } }) {
  const record = await applies.get(guildId, id); if (!record) throw noApply();
  const job = applies.job(id); return statusOf(record, job, !job && canBeUndone(record) && (await applies.newest(guildId)) === id);
}
async function history({ server: guildId, limit: most, before }, { ports: { applies } }) {
  const got = await applies.list(guildId, { limit: most, before }); if (!got) throw noApply();
  const newest = await applies.newest(guildId); return { applies: got.records.map((r) => { const job = applies.job(r.id); return lineOf(r, job, !job && r.id === newest); }), more: got.more };
}

const started = { apply, status: one(STATES, '지금 상태'), waiting: int(0, 1000, '앞에서 기다리는 적용의 수') };

export default group('apply', '계획과 적용', [
  {
    name: 'apply.plan', about: '무엇이 바뀌고 누가 영향을 받는지 미리 보기. 계획 번호를 준다', kind: 'read', alone: true, errors: ['E_NOT_FOUND', 'E_CONFLICT'], run: planOf,
    params: { server, draft: own('초안 번호'), version: int(1, Number.MAX_SAFE_INTEGER, '적용할 판 번호. 지금 판과 다르면 E_CONFLICT') },
    gives: {
      plan, expiresAt: when('이 계획이 끝나는 때'), needsApproval: flag('적용할 때 서버 주인의 확인이 필요한지'), approvalFor: all(obj(why), 10, '확인이 필요한 까닭'), nothing: flag('적용해도 바뀌는 것이 하나도 없는지'),
      counts: obj({ add: count('만들 것'), change: count('바꿀 것'), move: count('옮길 것'), archive: count('보관할 것'), delete: count('지울 것'), skip: count('건너뛸 것') }, '모두 몇 개인지'),
      changes: all(obj({ do: one(['add', 'change', 'move', 'archive', 'delete'], '무엇을 하는지'), ...thing, fields: list(text(60), 40, '바뀌는 항목'), was: opt(said(100, '전의 이름')) }), 2000, '바뀌는 것 모두'),
      skipped: all(left, 2000, '하지 못하거나 이미 그런 것과 까닭'),
      views: all(obj({ role: roleId('역할'), name: said(100, '이름'), people: orNull(count('가진 사람 수. 서버 주인과 봇은 세지 않는다. 모르면 null')), sees: list(anyId(), 500, '새로 보게 되는 채널. 카테고리는 적지 않는다'), loses: list(anyId(), 500, '더는 못 보는 채널'), writes: list(anyId(), 500, '새로 쓸 수 있는 채널'), silent: list(anyId(), 500, '더는 쓸 수 없는 채널') }), 502, '역할마다 달라지는 것. 그 역할 하나만 가진 사람의 눈으로 본다'),
      newPeople: orNull(count('무엇이든 새로 보게 되는 사람 수. 모르면 null')), risks: all(risk, 2000, '위험한 것'), final: all(left, 1000, '되돌릴 수 없는 것과 까닭'),
    },
  },
  {
    name: 'apply.run', about: '그 계획을 적용', kind: 'write', riskyWhen: 'planIsRisky', alone: true, errors: ['E_NOT_FOUND', 'E_STALE', 'E_BUSY'], web: ['POST /api/guilds/:guildId/sync'],
    params: { server, plan }, gives: started, ready: runReady, run: orGiveBack(run),
  },
  {
    name: 'apply.status', about: '적용이 어디까지 됐나', kind: 'read', alone: true, params: { server, apply }, errors: ['E_NOT_FOUND'], run: status, web: ['GET /api/guilds/:guildId/sync-status/:jobId'],
    gives: {
      ...started, stage: text(200, '지금 하는 일', { min: 0 }), total: count('할 일의 수'), finished: count('끝낸 일의 수'), startedAt: when('시작한 때'), endedAt: orNull(when('끝난 때. 진행 중이면 null')),
      made: obj({ channels: map(anyId(), channel, 500, '설계의 번호와 디스코드가 준 번호'), roles: map(anyId(), role, 250, '설계의 번호와 디스코드가 준 번호') }, '새로 만든 것'),
      failed: all(left, 2000, '안 된 것과 까닭'), undoable: flag('지금 되돌릴 수 있는지'),
      draft: orNull(obj({ draft: own('초안 번호'), version: int(1, Number.MAX_SAFE_INTEGER, '새 판 번호') }, '적용한 초안의 새 판. 새로 만든 것은 디스코드의 번호를 갖고, 되돌리면 다시 새것이 된다. 바뀐 것이 없거나 그 사이에 초안을 고쳤으면 초안은 그대로고 null')),
    },
  },
  {
    name: 'apply.history', about: '적용 기록', kind: 'read', alone: true, run: history, params: { server, limit: limit(100, 20), before: opt({ ...apply, about: '이 적용보다 앞선 것만' }) }, errors: ['E_NOT_FOUND'],
    gives: some('applies', obj({
      apply, status: one(STATES, '상태'), at: when('시작한 때'), by: who('적용한 사람. 지워졌으면 null'), via: one(['web', 'cli', 'api', 'mcp', 'remote', 'core'], '어디서 했는지'),
      done: count('한 것'), failed: count('못 한 것'), undoable: flag('지금 되돌릴 수 있는지. 가장 최근 것부터 된다'), approval: opt(orNull(own('주인이 확인한 번호'))),
    }), 100, '새것부터'),
  },
  {
    name: 'apply.undo', about: '적용을 되돌리기', kind: 'write', ready: undoReady, run: orGiveBack(undo), riskyWhen: 'undoIsRisky', alone: true, params: { server, apply: { ...apply, about: '되돌릴 적용. 가장 최근 것부터 된다' } }, errors: ['E_NOT_FOUND', 'E_CONFLICT', 'E_BUSY'],
    gives: { ...started, apply: { ...apply, about: '되돌리는 적용의 번호. apply.status로 어디까지 됐는지 본다' }, untouched: all(left, 2000, '그 뒤에 다른 사람이 고쳐서 그대로 두는 것'), lost: all(left, 2000, '되돌아오지 않는 것') },
  },
]);
