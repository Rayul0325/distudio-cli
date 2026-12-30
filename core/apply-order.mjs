/**
 * The two tasks of an apply that take many requests: the order of the channels and that of the roles. Where such a task
 * is stands in `s.p.at`: `stage` says what was asked for last, and the functions below follow each other in the order
 * they are written in. `s` is the step core/apply.mjs is in.
 */
import { CATEGORY } from './apply-compare.mjs';
import { beginOrder, nextOrder } from './channel-order.mjs';
import { insertMoved, insertRoles } from './design-rules.mjs';
import { isLocalChannelId } from './discord-values.mjs';
import { holds, isHigher, refuseRole, reorder } from './standing.mjs';

const VOICE = ['voice', 'stage'];
/** Channels sort in groups of their own: the categories, and inside each category text above voice. */
const liveGroup = (c, parentId = c.parentId) => (c.type === CATEGORY ? 'categories' : `${parentId ?? ''}/${c.type === 2 || c.type === 13 ? 'voice' : 'text'}`);
/** Channels of one group from top to bottom. */
const byRank = (a, b) => a.rank - b.rank || (BigInt(a.id) < BigInt(b.id) ? -1 : 1);

/** Category by category, text above voice: who stands there, from top to bottom. `movedTo`: what is known better than discord.js knows it yet. */
export function channelPlaces(picture, movedTo = {}) {
  const places = {};
  for (const c of picture.channels.filter((x) => !x.thread).sort(byRank)) {
    const place = liveGroup(c, Object.hasOwn(movedTo, c.id) ? movedTo[c.id] : c.parentId);
    (places[place] ??= []).push(c.id);
  }
  return places;
}
export const roleLadder = (picture) => picture.roles.filter((r) => r.id !== picture.id).map(({ id, position }) => ({ id, position })).sort((a, b) => (isHigher(a, b) ? -1 : 1)).map((r) => r.id);

// =====================
// 채널 순서 업데이트
// =====================
export function channelPositions(s, task, answer) {
  const { p } = s, { at } = p, { relative, skipUnchanged } = p.order;
  if (at?.order) return ordered(s, task, answer);
  if (at?.stage === 'pause') { p.at = { ...at, stage: 'look' }; return { look: 'channels' }; }
  if (at) return looked(s, task, answer);

  // Channels the bot cannot see are not in the editor list, so
  // re-indexing the visible ones from 0 would land on their slots.
  if (s.picture.channels.some((c) => c.hidden)) return s.refuse('channel_positions', 'hiddenOrder');

  s.label('채널 순서 분석 중...');
  s.log('[Sync] 채널 순서 업데이트 시작');

  const here = new Map(s.picture.channels.map((c) => [c.id, c])), left = new Set(p.left), newcomers = new Set(p.newcomers);
  // The wanted order of every group: the categories, and in each category text above voice.
  const gone = new Set(p.order.deleteChannelIds);
  let held = false;
  const groups = new Map();
  /** A channel that somebody else took to another category while this apply left its category alone: it stays there, and is said once. */
  const elsewhere = [], sorted = new Set();
  for (const ch of [...p.order.channels].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))) {
    const id = p.job.channelIdMap[ch.id] || ch.id;
    if (isLocalChannelId(id) || gone.has(id) || !here.has(id)) continue;
    if (relative && ch.moved && left.has(id)) held = true;
    // `was` says what the editor had read, and a category is in it with another one only when the design changes it.
    // A page that sends no `was` is taken at its word, as ever.
    if (ch.type !== 'category' && 'parentId' in ch && !left.has(id)) {
      const drawn = s.realParent(ch.parentId), now = Object.hasOwn(p.movedTo, id) ? p.movedTo[id] : here.get(id).parentId ?? null;
      const row = `${drawn ?? ''}/${VOICE.includes(ch.type)}`, itsOwn = !ch.was || typeof ch.was !== 'object' || ('parentId' in ch.was && s.realParent(ch.was.parentId) !== drawn);
      if (ch.moved) sorted.add(row);
      if (now !== drawn && !itsOwn) { elsewhere.push({ id, row, now, moved: ch.moved }); continue; }
    }
    const stays = left.has(id) || (relative && !ch.moved); // where it is now counts, not where the editor saw it
    const parentId = ch.type === 'category' ? null : stays ? here.get(id).parentId ?? null : p.job.channelIdMap[ch.parentId] || ch.parentId || null;
    if (parentId && !s.isCategoryHere(parentId)) continue; // its category was not made, or is not of this server: it stays where it is
    const place = ch.type === 'category' ? 'categories' : `${parentId ?? ''}/${VOICE.includes(ch.type) ? 'voice' : 'text'}`;
    if (!groups.has(place)) groups.set(place, []);
    groups.get(place).push({ id, parent_id: parentId, moved: !stays });
  }

  // Where nothing was to be put in order, it is nobody's concern.
  const said = [];
  for (const e of elsewhere) if (e.moved || sorted.has(e.row)) { sayTaken(s, e.id, e.now); said.push(e.id); }

  const validPositions = [];
  let moved = false;
  const placeOfId = new Map([...groups].flatMap(([place, all]) => all.map((w) => [w.id, place])));
  for (const [place, all] of groups) {
    let wanted = all;
    // Channels made in Discord meanwhile are in no list of ours; they keep standing where they are. One that is
    // still here and goes to another category in this step is not counted here any more.
    const live = s.picture.channels
      .filter((c) => liveGroup(c) === place && (placeOfId.get(c.id) ?? place) === place)
      .sort(byRank);
    if (relative) {
      // Only what was moved is put somewhere; between the others somebody may have been at work.
      const movers = new Set(all.filter((w) => w.moved).map((w) => w.id));
      if (movers.size === 0) continue;
      const byId = new Map(all.map((w) => [w.id, w]));
      wanted = insertMoved(live.map((c) => c.id), all.map((w) => w.id), movers)
        .map((id) => byId.get(id) ?? { id, parent_id: here.get(id).parentId ?? null });
    }
    const ours = new Set(wanted.map((w) => w.id));
    const now = live.filter((c) => ours.has(c.id)).map((c) => c.id);
    const same = now.length === wanted.length && now.every((id, i) => id === wanted[i].id && !newcomers.has(id));
    if (!same) moved = true;
    if (skipUnchanged && same) continue;
    wanted.forEach((w, i) => validPositions.push({ ...w, place, position: i }));
  }
  if (!holds(s.who(), 'MANAGE_CHANNELS')) {
    if (moved || held) s.refuse('channel_positions', 'needChannels');
    else s.success({ type: 'channel_positions', count: 0, skipped: true });
    return;
  }
  if (validPositions.length === 0) return s.success({ type: 'channel_positions', count: 0, skipped: true });

  p.job.positionDetails = { phase: 'applying', total: validPositions.length, processed: 0 };
  s.label(`채널 순서 적용 중... (0/${validPositions.length})`);
  s.log(`[Sync] ${validPositions.length}개 채널 순서 업데이트`);
  p.reordered = { ...p.reordered, channel: validPositions.map((w) => w.id) };
  /**
   * `there`: what Discord itself has now; null while it was not asked, or gave no answer.
   * `stuck`: those that could not change their category, after several tries.
   * `placed`: those that this apply itself put into a category. Any other that stands elsewhere now was moved by somebody
   * else meanwhile: it stays there, and is said (`said`: who has been).
   */
  p.at = { places: validPositions, there: null, stuck: [], placed: [], said };
  const nowIn = where(s);
  p.at.placed = [...new Set([...p.newcomers, ...validPositions.filter((w) => nowIn(w.id) !== (w.parent_id ?? null)).map((w) => w.id)])];
  // 1차 시도
  return put(s, task, validPositions, 'first');
}

function sayTaken(s, id, now) {
  s.refuseChanged('channel_skip', { id, name: s.channel(id).name }, { field: 'parentId', now });
  const { success } = s.p.job.results;
  s.p.job.results = { ...s.p.job.results, success: [...success.slice(0, -1), { ...success.at(-1), reason: '적용하는 동안 누가 다른 곳으로 옮겨 그대로 둠' }] };
}
/** The category of a channel as far as anybody knows: what Discord said last, or what this step did since. */
function where(s) {
  const { p } = s, parents = new Map(s.picture.channels.map((c) => [c.id, c.parentId]));
  return (id) => (!p.at.there && Object.hasOwn(p.movedTo, id) ? p.movedTo[id] : parents.get(id) ?? null);
}
function takenAway(s) {
  const isThere = known(s), nowIn = where(s), placed = new Set(s.p.at.placed);
  return (w) => isThere(w.id) && !placed.has(w.id) && nowIn(w.id) !== (w.parent_id ?? null);
}
/** At the end: those are not counted, and named. */
function nameTaken(s) {
  const { p } = s, taken = p.at.places.filter(takenAway(s)), { success } = p.job.results, last = success.at(-1), nowIn = where(s);
  p.job.results = { ...p.job.results, success: [...success.slice(0, -1), { ...last, count: last.count - taken.length }] };
  for (const w of taken) if (!p.at.said.includes(w.id)) sayTaken(s, w.id, nowIn(w.id));
}

/** Is this channel still there, as far as anybody knows? */
function known(s) {
  const here = new Set(s.picture.channels.map((c) => c.id)), there = s.p.at.there && new Set(s.p.at.there);
  return (id) => here.has(id) && (!there || there.has(id));
}

/** Whoever was deleted meanwhile is left out. How it went is for `wasPut`; who could not change its category is found by `misplaced`. */
function put(s, task, places, stage) {
  const { p } = s, isThere = known(s), taken = takenAway(s);
  p.at = { ...p.at, stage };
  return call(s, task, beginOrder(places.filter((w) => isThere(w.id) && !taken(w)), where(s)));
}
/** One call of core/channel-order.mjs after the other. */
function call(s, task, { progress, do: now }) {
  const { p } = s;
  p.at = { ...p.at, order: progress };
  if (now.pause) return { wait: 1500 };
  if (now.send) {
    const goes = now.send.filter((w) => w.parent_id !== undefined).map((w) => [w.id, w.parent_id]);
    return s.write(task, { call: 'channels.setPositions', places: now.send.map((w) => ({ channel: w.id, position: w.position, parent: w.parent_id, lockPermissions: w.lock_permissions })) }, { ...p.at, goes });
  }
  const { notMoved, orderRefused } = now.end;
  p.at = { ...p.at, order: null, goes: null, stuck: [...new Set([...p.at.stuck, ...notMoved.map((w) => w.id)])].filter((id) => !Object.hasOwn(p.movedTo, id)) };
  return wasPut(s, task, orderRefused);
}
function ordered(s, task, answer) {
  const { at } = s.p;
  if (!answer) return call(s, task, nextOrder(at.order)); // after a pause
  if (!answer.error) s.moved(at.goes);
  return call(s, task, nextOrder(at.order, answer.error ? { error: answer.error } : {}));
}
function wasPut(s, task, refused) {
  const { p } = s, { stage, places } = p.at;
  if (stage === 'first' && refused) {
    s.warn('[Sync] 채널 순서 배치 오류, 1.5초 후 재시도:', refused.message);
    s.label('채널 순서 재시도 중...');
    p.at = { ...p.at, stage: 'pause' };
    return { wait: 1500 };
  }
  if (stage === 'second' && refused) {
    s.error('[Sync] 채널 순서 배치 재시도 실패:', refused.message);
    return oneByOne(s, task, places);
  }
  if (stage === 'each') {
    if (refused) s.error('[Sync] 채널 순서 개별 적용 실패:', refused.message);
    return nextGroup(s, task);
  }
  // That it was taken does not yet mean that it came about.
  p.at = { ...p.at, stage: 'check' };
  return { look: 'channels' };
}
/** Discord was asked who stands where. */
function looked(s, task, answer) {
  const { p } = s, { stage, places } = p.at;
  p.at = { ...p.at, there: answer.ids ?? null }; // without an answer, what discord.js heard has to do
  // 2차 시도
  if (stage === 'look') return put(s, task, places, 'second');
  const wrong = misplaced(s);
  if (stage === 'check') return oneByOne(s, task, wrong);
  const failedCount = wrong.length, processedCount = places.length - failedCount;
  p.job.positionDetails = { phase: 'done', total: places.length, processed: processedCount, failed: failedCount };
  s.label(`채널 순서 적용 완료 (${processedCount}/${places.length}${failedCount > 0 ? `, 실패: ${failedCount}` : ''})`);
  s.success({ type: 'channel_positions', count: places.length, note: '개별 처리', failed: failedCount });
  nameTaken(s);
}
/** Who does not stand where it was put, as Discord says when asked again. */
function misplaced(s) {
  const { places } = s.p.at, isThere = known(s), taken = takenAway(s), nowIn = where(s);
  const placeOf = (c) => liveGroup(c, nowIn(c.id));
  return [...new Set(places.map((w) => w.place))].flatMap((place) => {
    const mine = places.filter((w) => w.place === place && isThere(w.id) && !taken(w)), ids = new Set(mine.map((w) => w.id));
    const stand = s.picture.channels.filter((c) => ids.has(c.id) && placeOf(c) === place).sort(byRank).map((c) => c.id);
    const inside = mine.filter((w) => stand.includes(w.id));
    return [...mine.filter((w) => !stand.includes(w.id)), ...inside.filter((w, i) => stand[i] !== w.id)];
  });
}
/**
 * Each category by itself, one after the other: what is refused in one does not hold up the others. Never several at
 * once: every call says where all of its group stand, and the later one would undo the earlier.
 */
function oneByOne(s, task, wrong) {
  const { p } = s, { places, stuck } = p.at;
  if (wrong.length === 0) {
    p.job.positionDetails = { phase: 'done', total: places.length, processed: places.length };
    s.label(`채널 순서 적용 완료 (${places.length}개)`);
    s.success({ type: 'channel_positions', count: places.length });
    return nameTaken(s);
  }
  s.label(`채널 순서 개별 적용 중... (0/${places.length})`);
  p.at = { ...p.at, stage: null, groups: [...new Set(wrong.filter((w) => !stuck.includes(w.id)).map((w) => w.place))], mine: 0, processed: 0 };
  return nextGroup(s, task);
}
function nextGroup(s, task) {
  const { p } = s, { places, groups, mine } = p.at;
  if (p.at.stage === 'each') {
    const processed = p.at.processed + mine;
    p.at = { ...p.at, processed };
    p.job.positionDetails = { phase: 'individual', total: places.length, processed };
    s.label(`채널 순서 개별 적용 중... (${processed}/${places.length})`);
  }
  if (!groups.length) { p.at = { ...p.at, stage: 'last' }; return { look: 'channels' }; }
  const its = places.filter((w) => w.place === groups[0] && !p.at.stuck.includes(w.id));
  p.at = { ...p.at, groups: groups.slice(1), mine: its.length };
  return put(s, task, its, 'each');
}

// =====================
// 역할 순서 업데이트
// =====================
/** Lowest first. */
const inOrder = (list) => [...list].sort((a, b) => (isHigher(a, b) ? 1 : -1));
/** What the order of roles is worked out from; read once, because discord.js counts a position anew each time it is asked. */
const plainRoles = (s) => s.picture.roles.map(({ id, position, rawPosition, managed }) => ({ id, position, rawPosition, managed }));

export function rolePositions(s, task, answer) {
  const { p } = s, { at } = p, { relative, skipUnchanged } = p.order;
  if (at) return rolesGoOn(s, task, answer);
  s.label('역할 순서 분석 중...');
  s.log('[Sync] 역할 순서 업데이트 시작');

  const theRoles = plainRoles(s), here = new Map(theRoles.map((r) => [r.id, r])), everyoneRoleId = s.picture.id, { roles } = p.order;
  // A new role enters Discord at the bottom, so numbers say nothing: only the
  // order counts. The roles the bot may move share the places they already hold between them.
  const botHighestPosition = s.picture.botTop || 0;
  const goneRoles = new Set(p.order.deleteRoleIds);
  const movers = new Set(roles.filter((r) => r.moved).map((r) => p.job.roleIdMap[r.id] || r.id));
  let wantedRoles = roles
    .map((role, i) => ({ live: here.get(p.job.roleIdMap[role.id] || role.id), position: role.position ?? 1, i }))
    .filter(({ live }) => live && live.id !== everyoneRoleId && !live.managed && !goneRoles.has(live.id))
    .sort((a, b) => a.position - b.position || b.i - a.i)
    .map(({ live }) => live);
  if (relative) {
    const all = inOrder(theRoles.filter((r) => r.id !== everyoneRoleId && !r.managed && !goneRoles.has(r.id)));
    wantedRoles = insertRoles(all.map((r) => r.id), wantedRoles.map((r) => r.id), movers, new Set(Object.values(p.job.roleIdMap))).map((id) => here.get(id));
  }
  const liveRoles = inOrder(wantedRoles);
  const wantedIds = wantedRoles.map((r) => r.id), liveIds = liveRoles.map((r) => r.id);
  if (skipUnchanged && wantedIds.every((id, i) => id === liveIds[i])) return s.success({ type: 'role_positions', count: 0, skipped: true });
  // Neither the bot nor the person moves a role that is not below them: those keep their places.
  const judge = s.who(), below = new Set(liveRoles.filter((r) => r.position < botHighestPosition).map((r) => r.id));
  const mine = new Set(liveRoles.filter((r) => !refuseRole(judge, r)).map((r) => r.id));
  const differs = (order) => order.some((id, i) => id !== wantedIds[i]);
  if (differs(reorder(liveIds, wantedIds, (id) => mine.has(id)))) s.refuse('role_positions', holds(judge, 'MANAGE_ROLES') ? 'roleNotBelow' : 'lacksPermission');
  else if (differs(reorder(liveIds, wantedIds, (id) => mine.has(id) && below.has(id)))) s.refuse('role_positions', 'aboveBot');
  const order = reorder(liveIds, wantedIds, (id) => mine.has(id) && below.has(id));
  const rolePositionData = order.map((id, i) => ({ role: id, position: liveRoles[i].position })).filter(({ role }) => mine.has(role) && below.has(role));
  if (skipUnchanged && order.every((id, i) => id === liveIds[i])) return;

  p.reordered = { ...p.reordered, role: rolePositionData.map(({ role }) => role) };
  if (rolePositionData.length === 0) return;
  p.job.rolePositionDetails = { phase: 'applying', total: rolePositionData.length, processed: 0 };
  s.label(`역할 순서 적용 중... (0/${rolePositionData.length})`);
  s.log(`[Sync] ${rolePositionData.length}개 역할 순서 업데이트`);
  p.at = { stage: 'number', order, data: rolePositionData };
  // discord.js counts the roles from the bottom; Discord's own numbers have gaps after a deletion, and every
  // new role has the 1, as a freshly invited bot has. Counted numbers then land above the bot (refused) or on
  // the wrong side of a role that is not in the list. Any call about the order makes Discord number them all
  // anew, 1, 2, 3: one that changes nothing goes first.
  if (theRoles.some((r) => r.id !== everyoneRoleId && r.rawPosition !== undefined && r.rawPosition !== r.position)) {
    return s.write(task, { call: 'roles.renumber', id: rolePositionData[0].role }, p.at);
  }
  return allRoles(s, task);
}
function allRoles(s, task) {
  const { at } = s.p;
  return s.write(task, { call: 'roles.setPositions', places: at.data }, { ...at, stage: 'all' });
}
function rolesGoOn(s, task, answer) {
  const { p } = s, { at } = p, total = at.data.length;
  if (at.stage === 'number') return answer.error ? roleByRole(s, task, answer.error) : allRoles(s, task);
  if (at.stage === 'all') {
    if (answer.error) return roleByRole(s, task, answer.error);
    p.at = { ...at, stage: 'check' };
    return { look: 'roles' };
  }
  if (at.stage === 'check') {
    if (misplacedRoles(s)) return roleByRole(s, task, { message: 'taken, but the roles do not stand in that order' });
    p.job.rolePositionDetails = { phase: 'done', total, processed: total };
    s.label(`역할 순서 적용 완료 (${total}개)`);
    return s.success({ type: 'role_positions', count: total });
  }
  if (at.stage === 'one') {
    if (answer.error) {
      p.at = { ...at, failed: at.failed + 1 };
      s.log(`[Sync] 역할 ${at.data[at.next].role} 순서 설정 실패: ${answer.error.message}`);
    } else {
      p.at = { ...at, processed: at.processed + 1 };
      p.job.rolePositionDetails = { phase: 'individual', total, processed: p.at.processed, failed: p.at.failed };
      s.label(`역할 순서 개별 적용 중... (${p.at.processed}/${total})`);
    }
    return afterOne(s);
  }
  if (at.stage === 'pause') return oneRole(s, task);
  const failedCount = misplacedRoles(s); // what counts is how they stand, not what was answered
  const processedCount = Math.max(0, total - failedCount);
  p.job.rolePositionDetails = { phase: 'done', total, processed: processedCount, failed: failedCount };
  s.label(`역할 순서 적용 완료 (${processedCount}/${total}, 실패: ${failedCount})`);
  s.success({ type: 'role_positions', count: total, note: '개별 처리', failed: failedCount });
}
/** Asked of Discord itself: how many of the roles that were to move do not stand where they were put. */
function misplacedRoles(s) {
  const theRoles = plainRoles(s), here = new Set(theRoles.map((r) => r.id));
  const should = s.p.at.order.filter((id) => here.has(id)), all = new Set(should);
  const stand = inOrder(theRoles.filter((r) => all.has(r.id)));
  return should.filter((id, i) => stand[i].id !== id).length;
}
function roleByRole(s, task, posErr) {
  const { p } = s;
  s.error('[Sync] 역할 순서 업데이트 오류:', posErr.message);
  s.label(`역할 순서 개별 적용 중... (0/${p.at.data.length})`);
  p.at = { ...p.at, next: 0, processed: 0, failed: 0 };
  return oneRole(s, task);
}
function oneRole(s, task) {
  const { p } = s, { at } = p, pos = at.data[at.next];
  if (!pos) { p.at = { ...at, stage: 'last' }; return { look: 'roles' }; }
  const role = s.role(pos.role);
  if (role && !role.managed) return s.write(task, { call: 'role.setPosition', id: pos.role, position: pos.position, reason: 'DIStudio 동기화' }, { ...at, stage: 'one' });
  return afterOne(s);
}
function afterOne(s) {
  const { at } = s.p;
  s.p.at = { ...at, stage: 'pause', next: at.next + 1 };
  return { wait: 10 };
}
