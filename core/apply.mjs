/**
 * Applies an order to a server, one step at a time. A step takes how far things are and gives what comes next; sending,
 * waiting and keeping are done by whoever asks:
 *
 *   let step = begin(order, picture);
 *   while (!step.do.end) step = next(step.progress, picture, answer);     // `answer`: what came of step.do
 *
 * `progress` is plain JSON: it may be written down between any two steps and read again by somebody else. Nothing that is
 * handed in is changed. `picture` is the server at the moment of the step. `do` is one of these (core/apply.d.mts has the
 * exact shapes), and `lines` is what may be printed:
 *
 *   { ask: [request, …] }   send these to Discord, together; an answer for each: { id, name } or { error }
 *   { wait: ms }            wait; nothing is answered. `between`: no task is half done, so an order that was given up stops here
 *   { look: what }          ask Discord for all its 'channels', 'roles' or 'members'; the answer is { ids } or { error }
 *   { count: …, size }      a large server only: work out countOrder(count) of core/apply-risks.mjs, wherever that holds up nobody; the
 *                           answer is { counted } or { error }. Without an answer it is worked out here, in the next step
 *   { keep: … }             write down (`remember`) what a channel was before it goes into the archive, or `forget` it
 *   { end: … }              that was all: {} when it went through to the end, { error, code } when it was not begun
 *
 * An error is plain too (`code`, `message`, …); a refusal of Discord never makes a step throw. progress.job is what is
 * shown to the person who waits. What was done is written up by lookAgain and entry in core/apply-end.mjs.
 */
import { whyNot } from './apply-record.mjs';
import { askedOf, sameRole } from './apply-compare.mjs';
import { channelPlaces, channelPositions, roleLadder, rolePositions } from './apply-order.mjs';
import { beforeAndAfter, countOrder, countRisks, isLarge, lay, sameGroups, serverText, sizeOf, takeUp } from './apply-risks.mjs';
import { channelCreate, channelDelete, channelUpdate, everyoneUpdate, roleCreate, roleDelete, roleUpdate, sortOut } from './apply-tasks.mjs';
import { yesTo } from './danger.mjs';
import { madeAgain } from './design-rules.mjs';

// Why something was left out. The editor words it in the reader's language; `reason` is for the log channel.
export const REASONS = {
  // By the rule of core/standing.mjs, for the person who applies:
  lacksPermission: '적용한 사람에게 역할 관리하기 권한이 없음',
  roleManaged: '봇이나 연동이 만든 역할',
  roleNotBelow: '적용한 사람의 가장 높은 역할보다 아래가 아님',
  roleBeyondYou: '적용한 사람에게 없는 권한은 뺌',
  needChannels: '적용한 사람에게 채널 관리하기 권한이 없음',
  rowsNeedRoles: '적용한 사람에게 역할 관리하기 권한이 없어 채널 권한은 그대로 둠',
  rowsBeyondYou: '적용한 사람에게 없는 권한이라 채널 권한은 그대로 둠',
  newNeedsRoles: '권한을 함께 정할 수 없어 채널을 만들지 않음',
  newBeyondYou: '적용한 사람에게 없는 권한이 들어 있어 채널을 만들지 않음',
  aboveBot: '봇보다 높은 위치',
  noPermission: '권한 부족',
  hidden: '봇이 볼 수 없는 채널',
  hiddenOrder: '봇이 볼 수 없는 채널이 있어 순서는 바꾸지 않았어요',
  gone: '서버에 이미 없음',
  managed: '봇이나 연동이 만든 역할',
  changedMeanwhile: '편집기가 읽은 뒤에 디스코드에서 바뀌어 그대로 둠',
  rowUnknown: '채널 권한에 이 서버에 없는 역할이 있어 그대로 둠',
};
const skip = (type, code, item = {}) => ({ type, id: item.id, name: item.name, skipped: true, code, reason: REASONS[code] });

const TASKS = {
  channel_delete: channelDelete, role_delete: roleDelete, everyone_update: everyoneUpdate, role_create: roleCreate, role_update: roleUpdate,
  channel_create: channelCreate, channel_update: channelUpdate, channel_positions: channelPositions, role_positions: rolePositions,
};

/** One step: `p` is the progress it gives back. Lists and tables in it are those of the step before and are replaced, never changed. */
function stepOf(progress, picture) {
  const p = { ...progress, job: { ...progress.job } }, lines = [];
  const say = (level) => (...words) => { lines.push([level, ...words]); };
  const s = {
    p, picture, lines, log: say('log'), warn: say('warn'), error: say('error'),
    channel: (id) => picture.channels.find((c) => c.id === id),
    role: (id) => picture.roles.find((r) => r.id === id),
    /** For asking after many of them at once. */
    rolesHere: () => { const ids = new Set(picture.roles.map((r) => r.id)); return (id) => ids.has(id); },
    has: (feature) => picture.features.includes(feature),
    // Everything is judged by what this person may do in Discord itself. What his permissions were at the start counts to
    // the end; places move with every new role.
    who: () => ({ ...p.atStart, top: picture.person.top }),
    // An id from the request counts only when it is a category of this very server, or was just made in it.
    isCategoryHere: (id) => Object.values(p.job.channelIdMap).includes(id) || s.channel(id)?.type === 4,
    realParent: (id) => (id ? p.job.channelIdMap[id] || id : null),
    sameRole: (live, role) => sameRole(live, role, { enhanced: p.enhanced, icons: s.has('ROLE_ICONS') }),

    label: (text) => { p.job.phaseLabel = text; },
    success: (result) => { p.job.results = { ...p.job.results, success: [...p.job.results.success, result] }; },
    refuse: (type, code, item, lacks) => s.success({ ...skip(type, code, item), ...(lacks && { lacks }) }),
    refuseChanged: (type, item, found) => s.success({ ...skip(type, 'changedMeanwhile', item), field: found.field, now: found.now }),
    /** Something that has really happened, by the names of core/apply-record.mjs. */
    note: (...what) => { p.notes = [...p.notes, what]; },
    leave: (id) => { p.left = [...p.left, id]; },
    moved: (list) => { if (list.length) p.movedTo = { ...p.movedTo, ...Object.fromEntries(list) }; },
    /** What a task has found out about itself before it asked. */
    ofTask: (task) => ({ ...(task.type === 'role_update' && { role: task.role, wasSame: task.wasSame }), ...(task.wanted && { wanted: task.wanted }) }),
    /** Said only when something is really written: most of an order may be as it is already. `at`: where the task is while it waits. */
    write: (task, request, at = {}) => {
      p.job.current = { type: task.type, name: task.name || task.channel?.name || task.role?.name, ...((task.isCategory || task.channel?.type === 'category') && { category: true }) };
      p.at = { ...at, task: s.ofTask(task) };
      return { ask: [request] };
    },
  };
  return s;
}
/** What was refused before anything was done, or cannot go on. */
const stop = (code, message) => { throw Object.assign(new Error(message), { errorCode: code }); };
function step(s, go) {
  let next;
  try { next = go(s); } catch (error) {
    s.error('[Sync Fatal Error]', error.errorCode ? error.message : error.stack);
    next = { end: { error: error.message, ...(error.errorCode && { code: error.errorCode }) } };
  }
  return { progress: s.p, do: next, lines: s.lines };
}

/** @param {import('./apply.d.mts').Order} order  from core/apply-read.mjs @param {import('./apply.d.mts').Picture} picture @returns {import('./apply.d.mts').Step} */
export function begin(order, picture) {
  const { seen, remake, yes, ...rest } = order;
  return step(stepOf({
    order: rest, stage: 'begin', atStart: null, atFirst: null, enhanced: false, kept: {},
    tasks: [], index: 0, at: null, pace: { delay: 50, good: 0 },
    left: [], newcomers: [], movedTo: {}, reordered: { channel: [], role: [] }, troubles: [], notes: [],
    job: { results: { success: [], errors: [] }, channelIdMap: {}, roleIdMap: {} },
  }, picture), (s) => start(s, { seen, remake, yes }));
}

/** From the first look to the first task. `had`: what a large server was counted as; then all of this is done once more, on the server of now. */
function start(s, said, had) {
  const { p, picture } = s, { seen, remake, yes } = said, { channels, roles, deleteChannelIds, deleteRoleIds } = p.order;
  p.atStart = JSON.parse(JSON.stringify(picture.person));
  /** The server as it was, for the order of what was there before. */
  p.atFirst = { archiveId: picture.archive.categoryId, places: channelPlaces(picture), ladder: roleLadder(picture), channels: picture.channels.map((c) => c.id), roles: picture.roles.map((r) => r.id) };
  // Between the editor's last look and now somebody made something, perhaps this very design from another tab. What
  // is new in the order could be there already, so the editor has to look again before anything is made.
  if (Array.isArray(seen)) {
    const known = new Set(seen);
    const stranger = picture.channels.find((c) => !c.thread && !c.hidden && !known.has(c.id)) ?? picture.roles.find((r) => r.id !== picture.id && !known.has(r.id));
    if (stranger) stop('guilds.serverChanged', '편집기가 읽은 뒤에 서버에 새로 생긴 것이 있습니다.');
  }
  // The last guard: what would be deleted and made again under its own name loses its messages, or its members. That
  // is nearly always a design that did not recognise the server, so it needs a word of its own.
  if (remake !== true) {
    const theChannels = new Map(picture.channels.map((c) => [c.id, c])), theRoles = new Map(picture.roles.map((r) => [r.id, r]));
    const gone = (cache, list) => list.map((id) => cache.get(id)).filter(Boolean);
    const twins = [
      ...madeAgain(gone(theChannels, deleteChannelIds), channels.filter((c) => !theChannels.has(c.id))),
      ...madeAgain(gone(theRoles, deleteRoleIds).map(({ id, name }) => ({ id, name })), roles.filter((r) => !theRoles.has(r.id)).map(({ id, name }) => ({ id, name }))),
    ];
    if (twins.length) stop('guilds.madeAgain', '지우고 같은 이름으로 다시 만들게 되는 것이 있습니다.');
  }
  // What it does to the people who are here is counted here and not taken from the editor: who gets a dangerous
  // permission by a role he holds, who sees a channel that was closed to him. Each needs a yes by its name.
  const size = sizeOf(picture);
  if (isLarge(size)) return countLarge(s, said, size, had);
  const { kept, ask, ...sides } = beforeAndAfter(picture, s.who(), p.order);
  p.kept = kept;
  if (!ask) return counted(s, countRisks(sides), yes);
  p.stage = 'counting';
  p.at = { sides: lay(sides), said };
  return { look: 'members' };
}

/** So often it is counted again because the server has changed meanwhile; then it is counted here, where nothing comes between. */
const COUNTS = 5;
/**
 * A large server is counted elsewhere, and goes on living meanwhile. So nothing is begun with that count unless the server
 * is still what was counted: `start` has just looked at everything again, and from here to the first task nobody comes between.
 */
function countLarge(s, said, size, { server: was, groups: before, asked = false, silent = false, times = 0, result } = {}) {
  const { p, picture } = s, { roles, channels, deleteRoleIds } = p.order, { known, groups } = picture.people;
  // Without an answer nobody can say how many there are.
  const server = serverText(picture, s.who(), known && !silent), what = { server, groups, order: { roles, channels, deleteRoleIds }, asked };
  const still = result && result !== 'here' && server === was && sameGroups(before, groups), here = still ? result : result === 'here' || times >= COUNTS ? countOrder(what) : null;
  p.stage = 'counting';
  if (!here) { p.at = { said, server, groups, asked, silent, times: times + 1 }; return { count: what, size }; }
  p.kept = here.kept;
  if (here.risks) { p.at = null; return counted(s, here.risks, said.yes); }
  p.at = { said, look: true };
  return { look: 'members' };
}

/** @param {import('./apply.d.mts').Progress} progress @param {import('./apply.d.mts').Picture} picture @param {import('./apply.d.mts').Answer | import('./apply.d.mts').Answer[]} [answer] @returns {import('./apply.d.mts').Step} */
export function next(progress, picture, answer) {
  return step(stepOf(progress, picture), (s) => {
    const { p } = s;
    if (p.stage === 'counting' && p.at.sides) {
      const { sides, said } = p.at;
      // Few were known, and now there are many.
      if (isLarge(sizeOf(picture))) return start(s, said, { asked: true, silent: !!answer.error });
      const all = takeUp(sides);
      p.at = null;
      return counted(s, countRisks(answer.error ? all : { ...all, people: picture.people }), said.yes); // without an answer nobody can say how many
    }
    if (p.stage === 'counting') {
      const { said, look, ...had } = p.at;
      if (look) return start(s, said, { asked: true, silent: !!answer.error });
      if (answer?.error) { s.error('[Sync] 위험을 세지 못함:', answer.error.message); stop(undefined, '지금 있는 사람들에게 미칠 영향을 세지 못해 적용하지 않았습니다. 잠시 뒤에 다시 적용해 주세요.'); }
      return start(s, said, { ...had, result: answer?.counted ?? 'here' });
    }
    if (p.stage === 'between') return nextTask(s);
    // One request at a time so far, so one answer.
    return doTask(s, taskOf(p), Array.isArray(answer) ? answer[0] : answer);
  });
}

function counted(s, risks, yes) {
  const { p, picture } = s;
  const said = new Set(Array.isArray(yes) ? yes.slice(0, 5000).map(String) : []);
  if (yesTo(risks).some((k) => !said.has(k))) {
    p.job.risks = risks;
    stop('guilds.needsYes', '지금 있는 사람들의 권한이나 볼 수 있는 채널이 늘어납니다.');
  }
  s.log(`[Sync] 서버 ${picture.name}: 채널 ${picture.channels.length}개, 역할 ${picture.roles.length}개`);

  // 2. 작업 목록 생성
  p.job.phase = 'analyzing';
  s.label('변경사항 분석 중...');
  p.enhanced = s.has('ENHANCED_ROLE_COLORS');
  p.tasks = sortOut(s);
  p.job.totalTasks = p.tasks.length;
  p.job.phase = 'processing';
  s.label('변경사항 적용 중...');

  // 작업 요약 로그
  const taskSummary = p.tasks.reduce((acc, t) => {
    acc[t.type] = (acc[t.type] || 0) + 1;
    return acc;
  }, {});
  s.log(`[Sync] 총 ${p.tasks.length}개 작업 시작:`, taskSummary);
  p.stage = 'between';
  return { wait: 0, between: true };
}

/** The task whose turn it is, with its channel or role of the order, and what it has found out about itself. */
function taskOf(p) {
  const t = p.tasks[p.index];
  return { ...t, ...(t.channel !== undefined && { channel: p.order.channels[t.channel] }), ...(t.role !== undefined && { role: p.order.roles[t.role] }), ...p.at?.task };
}

// 3. 작업 순차 실행 (동적 딜레이 + 레이트리밋 대응)
function nextTask(s) {
  const { p, picture } = s;
  for (; p.index < p.tasks.length;) {
    const task = taskOf(p);
    // A category holds 50. Where it is full now, others may still have to leave it or be deleted: this one waits for them.
    if ((task.type === 'channel_update' || task.type === 'channel_create') && !task.waited && task.channel.type !== 'category') {
      const to = s.realParent(askedOf(task.channel).parentId);
      if (to && s.channel(task.channel.id)?.parentId !== to && picture.channels.filter((c) => c.parentId === to).length >= 50) {
        const tasks = p.tasks.filter((_, i) => i !== p.index);
        tasks.splice(tasks.findIndex((x) => x.type === 'channel_positions'), 0, { ...p.tasks[p.index], waited: true });
        p.tasks = tasks;
        continue;
      }
    }
    p.job.completedTasks = p.index;
    p.job.progress = Math.round((p.index / p.tasks.length) * 100);
    p.stage = 'task';
    return doTask(s, task);
  }

  // 완료
  p.stage = 'end';
  p.job.phase = 'done';
  s.label('동기화 완료');
  p.job.completedTasks = p.tasks.length;
  p.job.progress = 100;
  return { end: {} };
}

function doTask(s, task, answer) {
  const { p } = s;
  try {
    const now = TASKS[task.type](s, task, answer);
    if (now) return now;
  } catch (error) { failed(s, task, error); }
  // 성공 시 딜레이 점진적 감소 (최소 30ms)
  const good = p.pace.good + 1;
  p.pace = { good, delay: good > 5 && p.pace.delay > 30 ? Math.max(Math.floor(p.pace.delay * 0.8), 30) : p.pace.delay };
  p.at = null;
  p.index += 1;
  p.stage = 'between';
  return { wait: p.pace.delay, between: true };
}

function failed(s, task, error) {
  const { p } = s;
  const errMsg = error.message || error.text || String(error);
  const errCode = error.code || error.httpStatus || '';
  const detailedError = errCode ? `[${errCode}] ${errMsg}` : errMsg;

  s.error(`[Sync Error] ${task.type}:`, detailedError);
  s.error('[Sync Error Stack]', error.stack);

  // Discord API 에러 상세 정보
  if (error.rawError) s.error('[Sync Error Raw]', JSON.stringify(error.rawError, null, 2));

  /** What did not come through is looked at again at the end. */
  const { id, name, type } = task.channel ?? task.role ?? task;
  p.troubles = [...p.troubles, { type: task.type, item: { id, name, type }, isCategory: task.isCategory, ...s.ofTask(task), why: whyNot(error) }];
  p.job.results = {
    ...p.job.results,
    errors: [...p.job.results.errors, {
      type: task.type,
      id: task.id || task.channel?.id || task.role?.id,
      name: task.name || task.channel?.name || task.role?.name || 'Unknown',
      code: error.reasonCode || String(errCode),
      error: detailedError,
    }],
  };

  // 레이트리밋 에러 시 딜레이 증가
  if (error.httpStatus === 429 || error.code === 429) {
    p.pace = { delay: Math.min(p.pace.delay * 2, 2000), good: 0 };
    s.log(`[Sync] 레이트리밋 감지 → 딜레이 ${p.pace.delay}ms로 증가`);
  }
}
