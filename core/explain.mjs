/**
 * Why somebody, or whoever has one role, may or may not do something in a server or in one of its channels: everything
 * that has a say in it, in the order in which Discord looks at it, and what decides in the end. Whether he may is worked
 * out by `inChannel` (standing.mjs), as everywhere else. What Discord takes away besides stands in its docs under
 * "Implicit Permissions" and "Timed Out Members".
 */
import { IN_CHANNELS } from './design-actions.mjs';
import { EVERYONE, isEveryone } from './editor-model.mjs';
import { PERMISSION_FLAGS } from './permission-bits.mjs';
import { inChannel } from './standing.mjs';

const ALL = Object.keys(PERMISSION_FLAGS);
/** What stays while somebody is timed out. */
const KEPT = ['VIEW_CHANNEL', 'READ_MESSAGE_HISTORY'];
/** Nothing of these without being allowed to write. */
const WRITING = ['SEND_TTS_MESSAGES', 'MENTION_EVERYONE', 'EMBED_LINKS', 'ATTACH_FILES'];
/** Nothing of these in a voice channel without being allowed to go in. */
const INSIDE = ['SEND_MESSAGES', 'SPEAK', 'STREAM', 'USE_VAD', 'PRIORITY_SPEAKER', 'REQUEST_TO_SPEAK', 'MUTE_MEMBERS', 'DEAFEN_MEMBERS', 'MOVE_MEMBERS', 'USE_EMBEDDED_ACTIVITIES', 'USE_SOUNDBOARD', 'USE_EXTERNAL_SOUNDS', 'SET_VOICE_CHANNEL_STATUS', 'MANAGE_CHANNELS', 'MANAGE_ROLES'];

/**
 * @typedef {{ from: 'owner' | 'administrator' | 'timeout' | 'server' | 'channel' | 'needs' | 'nobody', says: 'allow' | 'deny', id?: string, name?: string, needs?: string, decides: boolean }} Reason
 * @param {object} asked
 * @param {any[]} asked.roles  all roles of the design @param {string[]} asked.has  the roles he has; @everyone is had by all
 * @param {{ id: string, name: string, owner?: boolean, timedOut?: boolean } | null} [asked.person]  null: whoever has just these roles
 * @param {any} [asked.channel]  of the design; without one the server as a whole
 * @param {{ closed: boolean } | null} [asked.thread]  it is about a thread of this channel. `closed`: a private one that he has not been taken into
 * @param {string} [asked.permission]  one; without it all that there are, in a channel those that a channel can say something about
 * @returns {{ permission: string, allowed: boolean, because: Reason[] }[]}  in a thread writing goes by SEND_MESSAGES_IN_THREADS, which is answered for SEND_MESSAGES
 */
export function explain({ roles, has, person = null, channel, thread = null, permission }) {
  const mine = [...roles.filter(isEveryone), ...roles.filter((r) => !isEveryone(r) && has.includes(r.id))], idOf = (r) => (isEveryone(r) ? EVERYONE : r.id);
  const bosses = mine.filter((r) => r.permissions.includes('ADMINISTRATOR')), rows = channel?.permissionOverwrites ?? [], voice = ['voice', 'stage'].includes(channel?.type);
  const names = new Map(roles.map((r) => [idOf(r), r.name])), write = thread ? 'SEND_MESSAGES_IN_THREADS' : 'SEND_MESSAGES';
  const who = { id: person?.id ?? '', isOwner: false, permissions: [...new Set(mine.flatMap((r) => r.permissions))], top: null, roles: mine.map(idOf) };
  const general = new Set(who.permissions), here = channel ? new Set(inChannel(who, rows, EVERYONE).permissions) : general, shut = !!thread?.closed && (person?.timedOut || !here.has('MANAGE_THREADS'));

  /** What has to be allowed before this one counts, the first that is missing. */
  function missing(p) {
    if (!channel || !IN_CHANNELS.has(p)) return null;
    if (p === 'VIEW_CHANNEL') return shut ? 'MANAGE_THREADS' : null;
    if (!may('VIEW_CHANNEL')) return 'VIEW_CHANNEL';
    if (voice && INSIDE.includes(p) && !may('CONNECT')) return 'CONNECT';
    return WRITING.includes(p) && !may(write) ? write : null;
  }
  /** Of somebody who is neither the owner nor an administrator. */
  function may(p) {
    if (person?.timedOut && !KEPT.includes(p)) return false;
    return (IN_CHANNELS.has(p) ? here : general).has(p) && !missing(p);
  }

  /** Everybody who says something about it, one group for each step of Discord's; the last one counts. */
  function said(p) {
    const row = (o, says) => ({ from: 'channel', says, id: o.id, ...(o.id === person?.id ? { name: person.name } : names.has(o.id) && { name: names.get(o.id) }) });
    const both = (list) => [list.filter((o) => o.deny?.includes(p)).map((o) => row(o, 'deny')), list.filter((o) => o.allow?.includes(p)).map((o) => row(o, 'allow'))];
    return [
      mine.filter((r) => r.permissions.includes(p)).map((r) => ({ from: 'server', says: 'allow', id: idOf(r), name: r.name })),
      ...(channel && IN_CHANNELS.has(p) ? [
        ...both(rows.filter((o) => o.id === EVERYONE)), ...both(rows.filter((o) => o.type !== 'member' && o.id !== EVERYONE && who.roles.includes(o.id))), ...both(rows.filter((o) => o.type === 'member' && o.id === person?.id)),
      ] : []),
    ].filter((step) => step.length);
  }

  function answer(p) {
    if (person?.owner) return { permission: p, allowed: true, because: [{ from: 'owner', says: 'allow', id: person.id, name: person.name, decides: true }] };
    if (bosses.length) return { permission: p, allowed: true, because: bosses.map((r) => ({ from: 'administrator', says: 'allow', id: idOf(r), name: r.name, decides: true })) };
    const steps = said(p), last = steps.at(-1), allowed = may(p), lost = last?.[0].says === 'allow' && !allowed;
    const over = !lost ? [] : person?.timedOut && !KEPT.includes(p) ? [{ from: 'timeout', says: 'deny', decides: true }] : [{ from: 'needs', says: 'deny', needs: missing(p), decides: true }];
    return { permission: p, allowed, because: steps.length ? [...steps.flatMap((step) => step.map((r) => ({ ...r, decides: !lost && step === last }))), ...over] : [{ from: 'nobody', says: 'deny', decides: true }] };
  }

  const named = (p) => (thread && p === 'SEND_MESSAGES' ? write : p);
  if (!permission) return ALL.filter((p) => (!channel || IN_CHANNELS.has(p)) && named(p) === p).map(answer);
  const out = [answer(named(permission))];
  // Why he lacks what it needs is the real answer.
  for (let next = out[0].because.at(-1).needs; next; next = out.at(-1).because.at(-1).needs) out.push(answer(next));
  return out;
}
