/**
 * Puts channels in order the way Discord takes it. It refuses a whole call (400, code 40009) in which more than one channel
 * names a category, also when that is the one the channel stands in already. So a channel that goes to another category
 * goes by itself first, with its permissions as they are, and one call without categories then says the order of all.
 * What cannot move (a full category holds 50) stays where it is and does not hold up the others. A move that did go
 * through may have made room, so the rest is tried again.
 *
 * It only says what comes next: `beginOrder` and `nextOrder` give `{ progress, do }`, where `do` is one of
 *   { send: call }   one call about the places of channels; the answer is {} when it was taken, { error } when it was refused
 *   { pause: true }  a moment, before what was refused is tried a last time; nothing is answered
 *   { end: { moved, notMoved, why, orderRefused } }   `why`: the last refusal of a move; `orderRefused`: that of the order
 * What an `error` is, is not looked at: it is handed back in the end. The progress is plain (JSON) when the errors are.
 *
 * @typedef {{ id: string, position?: number | null, parent_id?: string | null }} Place
 * @typedef {{ id: string, position?: number, parent_id?: string | null, lock_permissions?: false }[]} Call
 */

/** @template {Place} P @param {P[]} places @param {(id: string) => string | null | undefined} parentNow  undefined: not known, then a category that was named counts as a move */
export function beginOrder(places, parentNow) {
  // The places are named by their number in the list: `moves` all that go to another category, `notMoved` those of them that have not yet.
  const moves = places.flatMap((p, i) => (p.parent_id !== undefined && parentNow(p.id) !== (p.parent_id ?? null) ? [i] : []));
  return go({ places, moves, notMoved: moves, still: [], at: 0, round: 0, last: false, asked: null, why: null, orderRefused: null });
}

/** @param {ReturnType<typeof beginOrder>['progress']} progress @param {{ error?: any }} [answer] */
export function nextOrder(progress, answer = {}) {
  const s = { ...progress }, refused = 'error' in answer;
  if (s.asked === 'move') {
    if (refused) { s.why = answer.error; s.still = [...s.still, s.notMoved[s.at]]; }
    s.at += 1;
  } else if (s.asked === 'order' && refused) s.orderRefused = answer.error;
  return go(s);
}

/** On to the next call. `s` is this step's own. */
function go(s) {
  const position = (/** @type {Place} */ p) => (p.position == null ? {} : { position: p.position });
  const step = (asked, what) => ({ progress: { ...s, asked }, do: what });
  if (s.asked !== 'order') {
    while (s.notMoved.length && s.round < 5) {
      if (s.at < s.notMoved.length) {
        const p = s.places[s.notMoved[s.at]];
        return step('move', { send: [{ id: p.id, ...position(p), parent_id: p.parent_id ?? null, lock_permissions: false }] });
      }
      const stuck = s.still.length === s.notMoved.length;
      Object.assign(s, { notMoved: s.still, still: [], at: 0, round: s.round + 1 });
      if (stuck && s.last) break;
      if (stuck) { s.last = true; return step('pause', { pause: true }); }
    }
    const order = s.places.filter((p, i) => p.position != null && !s.notMoved.includes(i)).map((p) => ({ id: p.id, ...position(p) }));
    // One channel that went and took its place with it needs no second word.
    if (order.length > 1 || (order.length && !s.moves.length)) return step('order', { send: order });
  }
  const of = (list) => list.map((i) => s.places[i]);
  return step('order', { end: { moved: of(s.moves.filter((i) => !s.notMoved.includes(i))), notMoved: of(s.notMoved), why: s.why, orderRefused: s.orderRefused } });
}
