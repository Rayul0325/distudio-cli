/** What is said of an apply once it has run: what was not done and why, how it ended, and for whom asks later. */
import { REASONS } from './apply.mjs';
import { askedBy, leftOf } from './apply-journal.mjs';
import { whyNot } from './apply-record.mjs';
import { designOf } from './apply-state.mjs';
import { cut } from './channel-name.mjs';
import { WHY } from './design-views.mjs';
import { refusal } from './errors.mjs';

const OURS = {
  cut: '적용하는 동안 DIStudio가 다시 켜져서 하지 못했습니다.', maybe: '만들어졌는지 알 수 없습니다. 이름이 같은 것이 서버에 있는데 우리가 만들었다는 증거가 없어서, 적용을 되돌려도 지우지 않습니다. 직접 확인하세요.', inUse: '적용을 되돌리는 사이에 글이나 사람이 생겨서 지우지 않았습니다. 다시 되돌리면 서버 주인에게 묻습니다.', order: '일부가 맞는 자리에 서지 못했습니다.',
};
/** What stands there as `stage` once it is over, and in the log channel for an undo. */
export const STAGE = {
  over: '끝났습니다.', stopped: '중간에 멈췄습니다.', failed: '하지 못했습니다.', restarted: 'DIStudio가 다시 켜져서 중간에 멈췄습니다.', thrownOut: '봇이 서버에서 나가서 중간에 멈췄습니다.', broken: '오류 발생', undone: '적용을 되돌림', undoneStopped: '적용을 되돌리다 중간에 멈춤',
};
const words = (code, reason, lacks) => String(OURS[code] ?? (WHY[code] ? WHY[code].replace('{{perms}}', (lacks ?? []).join(', ')) : reason ?? REASONS[code] ?? whyNot({ code: Number(code) || code }))).slice(0, 400);
const ID = /^(everyone|[0-9]{15,20}|[a-z]{1,8}-[A-Za-z0-9_-]{1,100})$/;
/** What came in from a browser may be called anything. @param {unknown} id */
export const isAnId = (id) => typeof id === 'string' && ID.test(id);

/** A name out of an order may be anything; what is no text has none. @param {unknown} v */
const nameIn = (v) => (typeof v === 'string' && v ? { name: cut(v) } : {});
/** What the engine left out or Discord refused, each thing once. @param {{ success: any[], errors: any[] }} results @param {boolean} sorted  was anything to be put in order? */
export function notDone({ success, errors }, sorted) {
  const out = [], seen = new Set();
  const say = (type, x, code, why) => {
    const what = type.endsWith('_positions') ? `${type.split('_')[0]}Order` : type.startsWith('channel') ? 'channel' : 'role', key = JSON.stringify([what, typeof x.id === 'string' ? x.id : null, code]); if (seen.has(key)) return; seen.add(key);
    out.push({ what, ...(!what.endsWith('Order') && isAnId(x.id) && { id: x.id }), ...(!what.endsWith('Order') && nameIn(x.name)), code: String(code).slice(0, 60) || 'E_FAILED', why });
  };
  for (const r of success) { if (r.code && (r.code !== 'hiddenOrder' || sorted)) say(r.type, r, r.code, words(r.code, r.reason, r.lacks)); else if (r.failed > 0) say(r.type, r, 'order', words('order')); }
  for (const e of errors) say(e.type, e, e.code, words(e.code));
  return out;
}

/** Of what nobody knows whether it was made the same is said everywhere. @param {any[]} failed @param {import('./apply-journal.mjs').Journal} journal */
export function withMaybe(failed, journal) {
  const maybe = new Map((journal?.maybe ?? []).map((m) => [m.sent, m])); if (!maybe.size) return failed;
  return [...failed.filter((f) => !maybe.has(f.id)), ...[...maybe.values()].filter((m) => isAnId(m.sent)).map((m) => ({ what: m.what, id: m.sent, ...nameIn(m.name), code: 'maybe', why: OURS.maybe }))];
}
/**
 * How an apply ended: done when nothing is missing, failed when nothing was changed, else partly.
 * @param {{ results: any, changed: number | null, broken: boolean, sorted: boolean, journal?: any }} from  `changed`: null when that is not known; `broken`: it did not go through to its end
 */
export function endOf({ results, changed, broken, sorted, journal }) {
  const failed = withMaybe(notDone(results, sorted), journal), some = changed === null ? results.success.some((r) => !r.skipped) : changed > 0;
  return { status: !broken && !failed.length ? 'done' : some ? 'partly' : 'failed', failed, result: { ...(changed !== null && { changed }), done: changed ?? results.success.filter((r) => !r.skipped).length, failed: failed.length } };
}

/** What was asked for and is not there after the process ended in the middle. @param {import('./apply-state.mjs').State} before @param {any} asked  of askedBy @param {import('./apply-journal.mjs').Journal} journal */
export function missingIn(before, asked, journal) {
  const left = designOf(leftOf(before, journal)), real = new Map([...Object.entries(journal.made.channels), ...Object.entries(journal.made.roles)].map(([id, sent]) => [sent, id])), rest = askedBy({ ...asked, channels: asked.channels.map((c) => named(c, real)), roles: asked.roles.map((r) => named(r, real)), deleteChannelIds: asked.goes, deleteRoleIds: asked.goesRoles, relative: true }, leftOf(before, journal));
  const names = new Map([...before.channels, ...before.roles, ...left.channels, ...left.roles].map((x) => [x.id, x.name])), gone = new Set([...journal.gone.channels, ...journal.gone.roles]), sent = new Map([...real].map(([s, id]) => [id, s]));
  const say = (what) => (x) => ({ what, id: sent.get(x.id) ?? x.id, ...nameIn(x.name ?? names.get(x.id)), code: 'cut', why: OURS.cut }), open = (list) => list.filter((x) => Object.keys(x).some((k) => k !== 'id' && k !== 'moved' && k !== 'type'));
  return [...open(rest.channels).map(say('channel')), ...open(rest.roles).map(say('role')), ...asked.goes.filter((id) => !gone.has(id)).map((id) => say('channel')({ id })), ...asked.goesRoles.filter((id) => !gone.has(id)).map((id) => say('role')({ id }))].filter((x) => isAnId(x.id));
}
/** An item of an order under the ids that Discord has given since. */
const named = (x, real) => { const of = (id) => real.get(id) ?? id; return { ...x, id: of(x.id), ...(x.parentId && { parentId: of(x.parentId) }), ...(x.permissionOverwrites && { permissionOverwrites: x.permissionOverwrites.map((o) => ({ ...o, id: of(o.id) })) }) }; };

/** Can this apply be taken back at all? Whether it is the newest is another question. @param {any} r  a record, with or without its states */
export const canBeUndone = (r) => ['done', 'partly', 'undone_partly'].includes(r.status) && (r.hasBefore ?? !!r.before?.state) && r.result?.kept !== false && r.result?.changed > 0;

export const noApply = () => refusal('E_NOT_FOUND', { message: '그런 적용이 없습니다. 이 서버의 것이 아니거나, 90일이 지나 지워졌습니다.', next: 'apply.history에서 번호를 확인하세요.' });
export const busy = (/** @type {string | null} */ apply) => refusal('E_BUSY', { message: '이 서버에서 다른 적용이나 되돌리기가 진행 중입니다. 아무것도 바꾸지 않았습니다.', next: '끝난 뒤에 다시 하세요.', ...(apply && { details: { apply } }) });
const cannot = (why, message, next, more) => refusal('E_CONFLICT', { message, next, details: { why, ...more } });
/** Others have started since the gate counted the hour: nothing starts, and the next call asks the owner. @param {{ code: string, why: string }[]} reasons */
export const needsYesNow = (reasons) => refusal('E_STALE', { message: `그 사이에 이 계획에 서버 주인의 확인이 필요하게 되었습니다. 아무것도 바꾸지 않았습니다. ${reasons.map((r) => r.why).join(' ')}`.slice(0, 900), next: '같은 계획 번호로 다시 부르세요. 서버 주인에게 묻습니다.', details: { why: 'needs_yes', reasons } });
export const UNDO = {
  before: () => cannot('undone', '이미 되돌린 적용입니다.', '다시 적용하려면 계획을 새로 만드세요.'),
  nothing: () => cannot('nothing', '이 적용은 바꾼 것이 없어서 되돌릴 것도 없습니다.', 'apply.status로 무엇이 안 됐는지 보세요.'),
  unknown: () => cannot('not_kept', '적용하기 전의 상태가 남아 있지 않아서 되돌릴 수 없는 적용입니다.', '초안을 새로 만들어 직접 고치세요.'),
  newer: (/** @type {string} */ apply) => cannot('newer', '더 나중에 한 적용이 있습니다. 가장 최근 것부터 되돌립니다.', 'details.apply에 적힌 적용을 먼저 되돌리세요.', { apply }),
  tooMany: () => cannot('too_many', '되돌리면 채널이 500개, 역할이 250개를 넘습니다.', '쓰지 않는 것을 먼저 정리하세요.'),
  moreRisky: () => refusal('E_STALE', { message: '그 사이에 이 되돌리기에 서버 주인의 확인이 필요하게 되었습니다. 아무것도 바꾸지 않았습니다.', next: '같은 값으로 다시 부르세요. 서버 주인에게 묻습니다.' }),
  otherwise: () => refusal('E_STALE', { message: '확인을 받은 뒤에 이 되돌리기가 다루는 것이 바뀌었습니다. 아무것도 바꾸지 않았고 그 확인은 버렸습니다.', next: '지금 상태를 다시 읽고, 그래도 해야 하면 다시 부르세요. 서버 주인에게 새로 묻습니다.' }),
  opensMore: () => refusal('E_FORBIDDEN', { message: '연결을 만든 사람이 할 수 있는 것만 되돌리면 위험한 것이 더 생겨서 하지 않았습니다.', next: '채널과 역할을 모두 다룰 수 있는 사람이 되돌리세요.', details: { why: 'person_permission' } }),
};
/** Why this apply cannot be undone now, or null. @param {any} record @param {string | null} newest  the newest that can be undone */
export function undoRefused(record, newest) {
  if (record.status === 'undone') return UNDO.before();
  if (!record.before?.state || record.result?.kept === false) return UNDO.unknown();
  if (!canBeUndone(record)) return UNDO.nothing();
  return newest && newest !== record.id ? UNDO.newer(newest) : null;
}

const iso = (ms) => new Date(ms).toISOString();
/** What stands in the answer for a job that runs, and for a record that is closed. @param {any} record @param {any} job  null when it has ended */
export const stateNow = (record, job) => ({ apply: record.id, status: !job ? record.status : job.status === 'queued' ? 'queued' : 'running', waiting: job?.status === 'queued' ? Math.min(1000, job.queuePosition ?? 0) : 0 });
/** The numbers the draft had for what was made, with those of Discord. What an undo made again is not in it. */
function madeIn(record, job) {
  const own = new Map(Object.entries(record.before?.names ?? {}).map(([mine, sent]) => [sent, mine])), table = (pairs) => Object.fromEntries(pairs.map(([sent, id]) => [own.get(sent) ?? sent, id]).filter(([sent]) => isAnId(sent) && !/^(c|role)-again-/.test(sent)));
  const made = record.after?.journal?.made, turned = (t) => Object.entries(t ?? {}).map(([id, sent]) => [sent, id]);
  return { channels: table(made && !job ? turned(made.channels) : Object.entries(job?.channelIdMap ?? {})), roles: table(made && !job ? turned(made.roles) : Object.entries(job?.roleIdMap ?? {})) };
}
/** The answer of apply.status. @param {any} record  with its states @param {any} job @param {boolean} undoable */
export function statusOf(record, job, undoable) {
  const own = new Map(Object.entries(record.before?.names ?? {}).map(([mine, sent]) => [sent, mine])), r = record.result ?? {}, undone = ['undone', 'undone_partly'].includes(record.status) ? record.after?.undo : null;
  const failed = job ? notDone(job.results, true) : (undone ?? record.after)?.failed ?? [];
  return {
    ...stateNow(record, job), stage: String(job?.phaseLabel ?? (undone ?? r).stage ?? '').slice(0, 200), total: job?.totalTasks ?? (undone ?? r).total ?? 0, finished: job?.completedTasks ?? (undone ?? r).finished ?? 0,
    startedAt: iso(record.startedAt), endedAt: job ? null : record.endedAt === null ? null : iso(record.endedAt), made: madeIn(record, job),
    failed: failed.map((f) => (f.id && own.has(f.id) ? { ...f, id: own.get(f.id) } : f)), undoable, draft: record.after?.draft ?? null,
  };
}
/** One line of apply.history. @param {any} record  without its states @param {any} job @param {boolean} undoable */
export const lineOf = (record, job, undoable) => {
  const { apply, status } = stateNow(record, job), { done = 0, failed = 0 } = record.result ?? {};
  return { apply, status, at: iso(record.startedAt), by: record.userId ? { id: record.userId } : null, via: record.via, done, failed, undoable, approval: record.approvalId ?? null };
};
