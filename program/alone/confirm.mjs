/**
 * The owner's yes with a bot of one's own: the bot writes to the owner of the server and puts two signs under it, and a ✅
 * by exactly him is the yes. What a yes is bound to and what he reads is core/confirm.mjs, as with distudio.xyz.
 *
 * Nothing runs in between: whether he has pressed is asked of Discord when the same call comes again, so the yes is never
 * written down here. What makes it one is the message in Discord: written by this bot, never changed since, not ten minutes
 * old by Discord's own clock nor by that of this computer, and with a print in its last line of what it is about. The file
 * says only which message it was, and that it has been used; one that somebody edits points to a message that says something else.
 */
import { randomUUID } from 'node:crypto';
import { SAY } from '../../core/access.mjs';
import { ASKS, textOf } from '../../core/confirm.mjs';
import { isRefusal } from '../../core/errors.mjs';
import { bornAt } from '../../core/discord-values.mjs';
import { NO, Said, YES } from './discord.mjs';
import { SAY as MINE } from './say.mjs';

const HOUR = 3_600_000;
/** "Cannot send messages to this user". */
const CLOSED = 50007;
/** A message that was not noted down in so long never will be: whoever sent it has ended. */
const SENDING = 60_000;
const QUIET = { flags: 4, allowed_mentions: { parse: [] } }, MOST = 2000;
const iso = (ms) => new Date(ms).toISOString();
const footOf = (id, print) => `-# ✅ 허락, ❌ 거절. ✅ 뒤에 AI가 같은 일을 다시 부르면 시작되고, 한 번만 쓸 수 있습니다.\n-# 확인 ${id} · ${print}`;
/** What the message says once it is over. */
const ENDS = {
  done: '✅ 허락했고, 그 일을 했습니다. 이 확인은 다시 쓸 수 없습니다.', started: '✅ 허락했고, 그 일이 시작됐습니다. 이 확인은 다시 쓸 수 없습니다.', failed: '✅ 허락했지만 하지 못했거나 일부만 됐을 수 있습니다. 디스코드에서 확인하세요. 이 확인은 다시 쓸 수 없습니다.',
  refused: '❌ 거절했습니다. 아무 일도 하지 않습니다.', expired: '이 확인은 끝났습니다. 아무 일도 하지 않았습니다. 필요하면 AI에게 다시 부탁하세요.',
};

/**
 * @typedef {{ id: string, server: string, feature: string, sendsHash: string, actHash: string, touchesHash: string, planId: string | null, owner: string, status: 'waiting' | 'used' | 'refused' | 'expired', askedAt: number, expiresAt: number, endedAt?: number, channel: string | null, message: string | null, content: string, words: any }} Approval
 * @param {{ keep: ReturnType<typeof import('./keep.mjs').keepOf>, whole: (call: import('./discord.mjs').Call) => Promise<{ body: any, date: number | null }>, bot: string, now: () => number, later: (work: Promise<any>) => void, asks?: typeof ASKS }} from  `later`: goes on after the answer, but before the program ends
 */
export function confirmOf({ keep, whole, bot, now, later, asks = ASKS }) {
  const { approvals } = keep, ask = async (call) => (await whole(call)).body;
  const isOpen = (a) => a.status === 'waiting' && a.expiresAt > now(), printOf = (a) => keep.fingerprint(JSON.stringify([a.id, a.server, a.feature, a.sendsHash, a.touchesHash, a.planId, a.owner])).slice(0, 32);

  /** Says under the words what became of it. They stand in the message alone: in the file they could be read by whoever may not know them. */
  async function endIt(a, how) {
    const path = `/channels/${a.channel}/messages/${a.message}`, { content } = await ask({ method: 'GET', path }), at = content.lastIndexOf('\n\n-# ✅'); if (keep.fingerprint(content) !== a.content || at < 0) return;
    await ask({ method: 'PATCH', path, body: { content: `${content.slice(0, at)}\n${ENDS[how]}`.slice(0, MOST), ...QUIET } });
  }
  /** A message that cannot be changed is no matter: its yes is used up here. */
  const close = (a, how) => { if (a.channel && a.message) later(endIt(a, how).catch(() => {})); };
  /** @param {Approval} a @param {'refused' | 'expired'} status */
  async function end(a, status) {
    await keep.hold(async (it) => {
      const all = await approvals.all(it), mine = all.filter((x) => x.status === 'waiting' && (x.id === a.id || (status === 'refused' && x.server === a.server && x.actHash === a.actHash)));
      for (const x of mine) { await approvals.put(it, { ...x, status, endedAt: now() }); close(x, status); }
    });
  }

  /** What the owner says to it now. Whatever is not clear is no yes. @param {Approval} a @returns {Promise<'yes' | 'no' | 'waiting' | 'ended'>} */
  async function answerOf(a) {
    if (!isOpen(a) || !a.channel || !a.message) return 'ended';
    const path = `/channels/${a.channel}/messages/${a.message}`; let got;
    try { got = await whole({ method: 'GET', path }); } catch (e) { if (e instanceof Said && [403, 404].includes(e.status)) return 'ended'; if (isRefusal(e)) throw e; throw MINE.notHeard(); }
    const { body: m, date } = got, age = date === null ? Infinity : date - bornAt(a.message);
    if (!(age < asks.lasts) || m.id !== a.message || m.author?.id !== bot || m.edited_timestamp || keep.fingerprint(m.content) !== a.content || !m.content.endsWith(footOf(a.id, printOf(a)))) return 'ended';
    const others = (sign) => (Array.isArray(m.reactions) ? m.reactions : []).some((r) => r.emoji?.name === sign && !r.emoji.id && r.count > (r.me ? 1 : 0) + (r.me_burst ? 1 : 0));
    /** Is he among those who gave this sign, in either of the two kinds there are? */
    const has = async (sign) => { for (const type of [0, 1]) { const all = await ask({ method: 'GET', path: `${path}/reactions/${sign}?limit=100&type=${type}` }).catch((e) => { throw isRefusal(e) ? e : MINE.notHeard(); }); if (Array.isArray(all) && all.some((u) => u?.id === a.owner)) return true; } return false; };
    const yes = others('✅') && await has(YES);
    // The no is looked for last, and whatever the list said a moment ago.
    if ((yes || others('❌')) && await has(NO)) return 'no';
    return yes ? 'yes' : 'waiting';
  }

  /** Has he said no, whether or not anybody came back in time to hear it? Null: Discord does not say now. @param {Approval} a */
  async function saidNo(a) {
    if (!a.channel || !a.message) return false; const path = `/channels/${a.channel}/messages/${a.message}`;
    try {
      const m = await ask({ method: 'GET', path }); if (m.id !== a.message || m.author?.id !== bot || keep.fingerprint(m.content) !== a.content) return false;
      for (const type of [0, 1]) { const all = await ask({ method: 'GET', path: `${path}/reactions/${NO}?limit=100&type=${type}` }); if (Array.isArray(all) && all.some((u) => u?.id === a.owner)) return true; } return false;
    } catch (e) { if (isRefusal(e)) throw e; return e instanceof Said && [403, 404].includes(e.status) ? false : null; }
  }

  /** The message to the owner. @returns {Promise<Pick<Approval, 'channel' | 'message' | 'content'>>} */
  async function tell(a, text) {
    const dm = await ask({ method: 'POST', path: '/users/@me/channels', body: { recipient_id: a.owner } });
    if (dm?.type !== 1 || dm.recipients?.length !== 1 || dm.recipients[0]?.id !== a.owner) throw new Error('this is no private channel with him');
    const m = await ask({ method: 'POST', path: `/channels/${dm.id}/messages`, body: { content: text, ...QUIET, nonce: a.id.replaceAll('-', '').slice(0, 25), enforce_nonce: true } }), foot = footOf(a.id, printOf(a));
    if (typeof m?.id !== 'string' || typeof m.content !== 'string' || !m.content.endsWith(foot)) throw new Error('Discord wrote something else');
    Object.assign(a, { channel: dm.id, message: m.id, content: keep.fingerprint(m.content) }); // as Discord keeps it, for later
    for (const sign of [YES, NO]) await ask({ method: 'PUT', path: `/channels/${dm.id}/messages/${m.id}/reactions/${sign}/@me` });
    return { channel: a.channel, message: a.message, content: a.content };
  }

  const asked = (a, told) => MINE.askOwner({ approval: a.id, status: 'waiting', title: a.words.title, lines: a.words.open, endsAt: iso(a.expiresAt), secondsLeft: Math.max(0, Math.min(asks.lasts / 1000, Math.ceil((a.expiresAt - now()) / 1000))) }, told);
  const yesOf = (a) => ({
    approval: a.id, touches: a.touchesHash, owner: a.owner, /** Once more, right before it is used. */ still: async () => { if (await answerOf(a) !== 'yes') { await end(a, 'expired'); throw SAY.yesGone(a.id, 'expired'); } },
    /** Uses it up, inside of a `hold`: of two at once one gets it. */
    async use(it) { const is = await approvals.get(a.id, it); if (!is || !isOpen(is)) throw SAY.yesGone(a.id, is?.status ?? 'expired'); await approvals.put(it, { ...is, status: 'used', endedAt: now() }); },
    /** @param {'done' | 'started' | 'failed'} how */ over: (how) => close(a, how), drop: () => end(a, 'expired'),
  });

  /**
   * @param {{ server: string, feature: string, planId?: string | null, sendsHash: string, actHash: string, touchesHash: string | null, owner: string, words: () => any, named?: string, stale?: Error | null }} about
   *   `named`: the number that came with the call; `stale`: why the thing cannot be done any more as it was planned
   * @returns {Promise<ReturnType<typeof yesOf>>}  or a refusal: he was asked, has not answered, or said no
   */
  async function confirm({ server, feature, planId = null, sendsHash, actHash, touchesHash, owner, words, named, stale = null }) {
    const call = { server, feature, planId, sendsHash }, isIt = (a) => Object.keys(call).every((k) => a[k] === call[k]), all = await approvals.all();
    if (named !== undefined && !all.some((a) => a.id === named && isIt(a))) throw SAY.notThisApproval();
    const refusedUntil = (list) => { const at = Math.max(-Infinity, ...list.filter((a) => a.status === 'refused' && a.server === server && a.actHash === actHash).map((a) => a.endedAt)); return at + asks.blocked > now() ? at + asks.blocked : null; };
    const until = refusedUntil(all); if (until) throw SAY.refusedBefore(until);
    // A no counts for the same thing in other words too, and it stands in Discord alone until somebody reads it.
    for (const a of all) if (a.status === 'waiting' && a.server === server && a.actHash === actHash && a.owner === owner && !(isIt(a) && isOpen(a)) && a.askedAt + asks.lasts + asks.blocked > now()) { const no = await saidNo(a); if (no === null) throw MINE.notHeard(); if (no) { await end(a, 'refused'); throw SAY.refusedBefore(now() + asks.blocked); } }
    const open = all.filter((a) => isIt(a) && a.status === 'waiting').sort((a, b) => b.askedAt - a.askedAt)[0];
    if (open) {
      if (!open.message && isOpen(open) && now() - open.askedAt < SENDING) throw asked(open, false);
      const said = open.owner === owner ? await answerOf(open) : 'ended';
      if (said === 'no') { await end(open, 'refused'); throw SAY.refusedBefore(now() + asks.blocked); }
      const other = !!stale || open.touchesHash !== touchesHash;
      if (said === 'ended' || other) await end(open, 'expired'); else if (said === 'yes') return yesOf(open); else throw asked(open, false);
      if (other && said === 'yes') throw stale ?? SAY.yesStale(open.id);
    }
    if (stale) throw stale;
    if (touchesHash === null) throw SAY.thingGone();

    const at = now(), said = words(), a = /** @type {Approval} */ ({ id: randomUUID(), ...call, actHash, touchesHash, owner, status: 'waiting', askedAt: at, expiresAt: at + asks.lasts, channel: null, message: null, content: '', words: { title: said.title, open: said.open } });
    const text = `## ${textOf(said)}\n\n${footOf(a.id, printOf(a))}`; if (text.length > MOST) throw new Error('the words for the owner do not fit');
    const other = await keep.hold(async (it) => {
      await approvals.makeRoom(it); const now2 = await approvals.all(it), again = now2.find((x) => isIt(x) && isOpen(x) && x.touchesHash === touchesHash && x.owner === owner); if (again) return again;
      const no = refusedUntil(now2); if (no) throw SAY.refusedBefore(no);
      const here = now2.filter((x) => x.server === server), waiting = here.filter(isOpen), hour = here.filter((x) => x.askedAt > at - HOUR).sort((x, y) => y.askedAt - x.askedAt);
      if (waiting.length >= asks.waiting) throw SAY.manyAsks('waiting', waiting.length, asks.waiting, Math.min(...waiting.map((x) => x.expiresAt)), false);
      if (hour.length >= asks.hour) throw SAY.manyAsks('hour', hour.length, asks.hour, hour[asks.hour - 1].askedAt + HOUR, false);
      await approvals.put(it, a); return null;
    });
    if (other) throw asked(other, false);
    for (const old of all) if (old.status === 'waiting' && !isOpen(old)) { const no = await saidNo(old).catch(() => null); if (no !== null) await end(old, no ? 'refused' : 'expired'); }
    let sent; try { sent = await tell(a, text); } catch (e) {
      await end({ ...a }, 'expired'); close(a, 'expired'); if (isRefusal(e)) throw e;
      throw MINE.notTold(e instanceof Said && e.code === CLOSED);
    }
    await keep.hold(async (it) => { const is = await approvals.get(a.id, it); if (is?.status === 'waiting') await approvals.put(it, { ...is, ...sent }); });
    throw asked({ ...a, ...sent }, true);
  }
  return { confirm, /** The server has another owner, or is off: what waits there ends. @param {string} server */ async endAll(server) { for (const a of await approvals.all()) if (a.server === server && a.status === 'waiting') await end(a, 'expired'); } };
}
