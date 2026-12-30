/**
 * A plan: what the apply of a draft to the server of now would do, said before it is done. `sends` is the order as
 * core/apply-read.mjs takes it, complete; an apply carries out this and nothing else. What the plan says of it is what came
 * of trying it out on a copy of the server (core/plan-trial.mjs).
 *
 * Between the plan and the apply the server goes on living. `isStale` says whether something the plan reads or changes is
 * no longer as it was, `recount` whether it has become more dangerous; both are asked right before the start.
 */
import { REASONS } from './apply.mjs';
import { readOrder } from './apply-read.mjs';
import { askedOf } from './apply-compare.mjs';
import { plainName, whyNot } from './apply-record.mjs';
import { beforeAndAfter, countRisks } from './apply-risks.mjs';
import { botRisks, broughtIn, countedOf, followed, membersIn } from './bot-places.mjs';
import { cut } from './channel-name.mjs';
import { risksOf, yesTo } from './danger.mjs';
import { WHY, onServer } from './design-views.mjs';
import { EVERYONE, diffDesign, lostByRemaking, rolesInOrder, syncOrder, withIds } from './editor-model.mjs';
import { refusal } from './errors.mjs';
import { changedBetween, doing, touchesOf } from './plan-touches.mjs';
import { pictureOf, tryOut } from './plan-trial.mjs';
import { viewsOf } from './plan-views.mjs';

/** @typedef {import('./ports.d.ts').ServerNow} ServerNow @typedef {import('./ports.d.ts').Plan} Plan */

/** More channels and roles than this need a yes, at once and in one hour on one server. */
export const MANY = { atOnce: 20, anHour: 60 };
const plain = (v) => JSON.parse(JSON.stringify(v));

/**
 * The draft with other ids for what is new: numbered from top to bottom. So the same draft always sends the same, whatever
 * its new things were called, and nobody asks a second time for what was refused by giving them other ids.
 */
function numbered(design, live) {
  const known = new Set([...live.channels, ...live.roles].map((x) => x.id)), names = {}, fresh = (list) => list.filter((x) => !known.has(x.id) && x.id !== EVERYONE), roles = rolesInOrder(design.roles);
  fresh(design.channels).forEach((c, i) => { names[c.id] = `c-${i + 1}`; });
  fresh(roles).forEach((r, i) => { if (names[r.id]) throw new Error('core/plan: a channel and a role with one id'); names[r.id] = `role-${i + 1}`; });
  return { wanted: withIds({ channels: design.channels, roles }, names), names };
}

/** One text for one wish: the order of names of permissions, and of the rows of a channel, says nothing. */
const inOneOrder = (x) => ({
  ...x, ...(Array.isArray(x.permissions) && { permissions: [...x.permissions].sort() }),
  ...(Array.isArray(x.permissionOverwrites) && { permissionOverwrites: x.permissionOverwrites.map((o) => ({ ...o, allow: [...o.allow ?? []].sort(), deny: [...o.deny ?? []].sort() })).sort((a, b) => (a.id < b.id ? -1 : 1)) }),
});
/** What is asked for, without what it was before and without what only stands beside it: the same request on a server where something else has changed is the same request. */
function askedFor(guildId, sends) {
  const group = (c) => (c.type === 'category' ? 'categories' : `${c.parentId ?? ''}/${['voice', 'stage'].includes(c.type)}`);
  const things = (list, by) => {
    const above = new Map(), last = new Map(); for (const x of [...list].sort((a, b) => a.position - b.position)) { above.set(x.id, last.get(by(x)) ?? null); last.set(by(x), x.id); }
    return doing(list).map((x) => { const { was: _, position: _p, moved, ...rest } = x.was ? { ...askedOf(x), moved: x.moved } : x; return { ...inOneOrder(rest), ...(moved && { behind: above.get(x.id) }) }; }).sort((a, b) => (a.id < b.id ? -1 : 1));
  };
  return { server: guildId, channels: things(sends.channels, group), roles: things(sends.roles, () => ''), deletes: [...sends.deleteChannelIds, ...sends.deleteRoleIds].sort() };
}
/** How many channels and roles an order makes, changes, moves or deletes. */
const countOf = (sends) => doing(sends.channels).length + doing(sends.roles).length + deletesIn({ sends });
/** @param {Pick<Plan, 'sends'>} plan */
export const deletesIn = ({ sends }) => sends.deleteChannelIds.length + sends.deleteRoleIds.length;

/**
 * The risks of an order as the engine counts them, and beside them those for the roles that are given to people without
 * anybody deciding it each time: such a role counts as held, also when nobody has it yet. Behind them stands what
 * the bot does to people because the channels are others (core/bot-places.mjs).
 * @param {string[] | null} handedOut  null: not known, then it may be any role @param {ServerNow} server
 */
function risksIn(order, picture, handedOut, server) {
  const { kept: _, ask: _a, ...sides } = beforeAndAfter(picture, picture.person, order), risks = countRisks(sides), managed = new Set(sides.managed);
  const given = sides.before.roles.map((r) => r.id).filter((id) => id !== EVERYONE && (handedOut ? handedOut.includes(id) : !managed.has(id)));
  const more = given.length ? risksOf(sides.before, sides.after, given.map((id) => ({ roles: [id], n: null }))) : [], had = new Set(risks.map((r) => `${r.key} ${r.gains.join()}`));
  return [...risks, ...more.filter((r) => !had.has(`${r.key} ${r.gains.join()}`)), ...(server.bots ? byTheBot(placesOf(order, picture, sides), [...sides.people.groups, ...(sides.people.known ? [] : [{ roles: [], n: null }, ...sides.before.roles.filter((r) => r.id !== EVERYONE && !managed.has(r.id)).map((r) => ({ roles: [r.id], n: null }))]), ...given.map((id) => ({ roles: [id], n: null }))], server) : [])];
}
/** And what follows from it: a role that people come to then may open the next place. */
function byTheBot([was, is], groups, server) {
  const rolesOf = (id) => (server.named ? server.named[id] : server.rolesOf?.(id)), people = [...groups, ...membersIn([was, is], rolesOf)], counted = countedOf(server.bots), out = botRisks(was, is, people, counted), had = new Set(out.map((r) => r.key));
  for (const r of followed(is, people, counted, broughtIn(out))) if (!had.has(r.key) && broughtIn([r]).length) { had.add(r.key); out.push(r); }
  return out;
}
/** The server as it can be sent to another thread: with the roles of those members that a row names, in it or in one of these. @param {any} server @param {any[]} [more]  channels as a design has them */
export function withNamed({ rolesOf, ...server }, more = []) {
  if (!rolesOf) return server;
  const ids = new Set([...server.design.channels, ...more].flatMap((c) => (c.permissionOverwrites ?? []).filter((o) => o.type === 'member').map((o) => o.id)));
  return { ...server, named: Object.fromEntries([...ids].map((id) => [id, rolesOf(id) ?? null])) };
}

/** Both sides with where each channel lies. What is not said of a channel stays; a new one without rows gets those of its category. */
function placesOf(order, picture, { before, after }) {
  const { categoryId: archive } = picture.archive, real = picture.channels.filter((c) => !c.hidden && !c.thread), parents = new Map(real.map((c) => [c.id, c.parentId ?? null])), asked = new Map(order.channels.map((c) => [c.id, askedOf(c)])), gone = new Set(order.deleteChannelIds);
  const placed = (c, parentId) => ({ ...c, parentId, shut: !!archive && parentId === archive }), was = before.channels.filter((c) => parents.has(c.id)).map((c) => placed(c, parents.get(c.id)));
  const is = after.channels.filter((c) => !gone.has(c.id) && (parents.has(c.id) || asked.has(c.id))).map((c) => { const a = asked.get(c.id), to = (a && 'parentId' in a ? a.parentId : parents.get(c.id)) ?? null; return placed(c, to); }), at = new Map(is.map((c) => [c.id, c]));
  for (const c of is) if (!parents.has(c.id) && !Array.isArray(asked.get(c.id).permissionOverwrites)) c.rows = at.get(c.parentId)?.rows ?? [];
  const fresh = order.roles.filter((r) => typeof r.id === 'string' && r.id.startsWith('role-')).map(({ id, name, permissions }) => ({ id, name, permissions }));
  return [{ channels: was, roles: before.roles }, { channels: is, roles: [...after.roles, ...fresh] }];
}

const words = (code, reason, lacks) => (WHY[code] ? WHY[code].replace('{{perms}}', (lacks ?? []).join(', ')) : reason ?? REASONS[code] ?? whyNot({ code: Number(code) || code })).slice(0, 400);
const FINAL = {
  messages: '채널을 지우면 안의 글은 되돌아오지 않습니다. 이 채널에 둔 봇 설정과 초대, 웹후크도 함께 사라집니다.',
  holders: '역할을 지우면 누가 가지고 있었는지는 되돌아오지 않습니다.',
  remade: '같은 이름으로 새로 만들지만 지운 것과는 다른 것입니다. 안의 글이나 가졌던 사람은 되돌아오지 않습니다.',
};

/**
 * @param {{ draft: Pick<import('./ports.d.ts').Draft, 'guildId' | 'design' | 'server'>, server: ServerNow, handedOut: string[] | null, changedLately: number | null }} from
 *   `server` with `may`; `handedOut`: roles that a bot feature or the onboarding gives to people; `changedLately`: channels and roles changed by an AI in this
 *   server within the last hour. null: not known
 * @returns {{ refused: { code: string, message: string } } | { sends: Record<string, any>, asked: any, kept: Plan['kept'], answer: any }}
 *   what is not there may be undefined. The fingerprints are those of `asked` and of `kept.touches`
 */
export function makePlan({ draft, server, handedOut, changedLately }) {
  if (!server.may) throw new Error('core/plan: whose plan is it?');
  const { guildId } = draft, live = server.design, { design, moved } = onServer(draft, live), { wanted, names } = numbered(design, live), diff = diffDesign(live, wanted);
  // `seen` stays out: with it the engine refuses as soon as there is anything new in the server. What would matter of that is in `touches` (alike, inside).
  const { seen: _, ...body } = syncOrder(live, wanted, 'changed', true, () => { throw new Error('core/plan: everything new has its id'); }).order;
  const twins = lostByRemaking(diff).length > 0, picture = pictureOf(guildId, server), read = readOrder(plain(body), guildId);
  if ('refused' in read) return { refused: { code: read.refused.code, message: read.refused.message } };
  // Deleting needs the owner's yes in any case, and `final` says what is made again. Without the word for it the engine would also stop when
  // somebody else has deleted a channel of the same name.
  const risks = risksIn(read.order, picture, handedOut, server), sends = plain({ ...body, yes: yesTo(risks), ...(deletesIn({ sends: body }) > 0 && { remake: true }) });

  const { after, results, orders } = tryOut(readOrder(sends, guildId).order, picture, server), mine = new Map(Object.entries(names).map(([own, sent]) => [sent, own])), own = (id) => mine.get(id) ?? id;
  const named = (what, x, more) => ({ what, ...(x?.id && { id: own(x.id) }), ...(x?.name && { name: cut(x.name) }), ...more });
  // What the channels say of a role goes with it: that is a part of deleting it.
  const roles = new Set(after.roles.map((r) => r.id)), dead = new Set(live.roles.filter((r) => !roles.has(r.id)).map((r) => r.id)), before = !dead.size ? live : { ...live, channels: live.channels.map((c) => (c.permissionOverwrites?.some((o) => dead.has(o.id)) ? { ...c, permissionOverwrites: c.permissionOverwrites.filter((o) => !dead.has(o.id)) } : c)) };
  const done = diffDesign(before, after), skipped = skippedIn({ results, orders, after, wanted, diff, own, named, gone: moved ? passed(draft, live, diff) : [], unseen: server.hidden.length > 0 });

  const changes = [['channel', done.channels], ['role', done.roles]].flatMap(([what, list]) => list.map(({ kind, before: old, after: now, fields }) => ({
    do: kind === 'added' ? 'add' : kind === 'removed' ? 'delete' : what === 'channel' && server.archive && now.parentId === server.archive && old.parentId !== server.archive ? 'archive' : fields.every((f) => f === 'order' || f === 'parentId') ? 'move' : 'change',
    ...named(what, now ?? old), fields, ...(old && now && old.name !== now.name && { was: cut(old.name) }),
  }))), counts = { add: 0, change: 0, move: 0, archive: 0, delete: 0, skip: skipped.length };
  for (const c of changes) counts[c.do] += 1;
  const again = new Set(twins ? lostByRemaking(done) : []), final = changes.filter((c) => c.do === 'delete').flatMap((c) => {
    const code = again.has(c.name) ? 'remade' : c.what === 'role' ? 'holders' : live.channels.find((x) => x.id === c.id)?.type === 'category' ? null : 'messages';
    return code ? [{ what: c.what, id: c.id, name: c.name, code, why: FINAL[code] }] : [];
  });
  const { views, newPeople } = viewsOf(live, after, server.people), said = risks.map((r) => ({ ...r, key: cut(r.key, 300), id: own(r.id), name: cut(r.name), roles: r.roles.map((n) => cut(n)), ...(r.where !== undefined && { where: cut(r.where) }) }));
  const kept = { touches: touchesOf(sends, server), risks: said, names, counts, newPeople, final }, reasons = needsYes({ sends, kept }, changedLately), ids = (list) => list.map(own);
  return {
    sends, asked: askedFor(guildId, sends), kept,
    answer: {
      needsApproval: reasons.length > 0, approvalFor: reasons, nothing: changes.length === 0, counts, changes, skipped, newPeople, risks: said, final,
      views: views.map((v) => ({ ...v, role: own(v.role), name: cut(v.name), sees: ids(v.sees), loses: ids(v.loses), writes: ids(v.writes), silent: ids(v.silent) })),
    },
  };
}

/** What the draft wanted of things that are gone meanwhile, or that are as it wanted already. */
function passed(draft, live, diff) {
  const here = new Set([...live.channels, ...live.roles].map((x) => x.id)), open = new Set([...diff.channels, ...diff.roles].map((d) => (d.after ?? d.before).id)), all = diffDesign(draft.server, draft.design);
  return [['channel', all.channels], ['role', all.roles]].flatMap(([what, list]) => list.filter((d) => d.kind !== 'added').flatMap((d) => {
    const it = d.before; // under the name it had in the server
    return !here.has(it.id) ? [{ what, it, code: 'gone' }] : d.kind === 'changed' && !open.has(it.id) && d.fields.some((f) => f !== 'order') ? [{ what, it, code: 'already' }] : [];
  }));
}
/** What the engine left out, and whatever else did not come about: nothing of a draft is passed over in silence. */
function skippedIn({ results, orders, after, wanted, diff, own, named, gone, unseen }) {
  const out = [], seen = new Set(), say = (what, it, code, why) => { const key = `${what} ${it?.id ?? ''} ${code}`; if (!seen.has(key)) { seen.add(key); out.push(named(what, it, { code: String(code).slice(0, 60) || 'E_FAILED', why })); } };
  for (const { what, it, code } of gone) say(what, it, code, code === 'gone' ? words(code) : '서버가 이미 그렇게 되어 있습니다.');
  const kindOf = (type) => (type.endsWith('_positions') ? `${type.split('_')[0]}Order` : type.startsWith('channel') ? 'channel' : 'role');
  const sorts = diff.channels.some((d) => d.kind === 'added' || d.fields.includes('order') || d.fields.includes('parentId')), all = new Map([...wanted.channels, ...wanted.roles].map((x) => [x.id, x]));
  for (const r of results.success) if (r.code && (r.code !== 'hiddenOrder' || (unseen && sorts))) { const what = kindOf(r.type); say(what, what.endsWith('Order') ? null : { id: r.id, name: r.name ?? all.get(r.id)?.name }, r.code, words(r.code, r.reason, r.lacks)); }
  for (const e of results.errors) { const what = kindOf(e.type); say(what, what.endsWith('Order') ? null : { id: e.id, name: e.name }, e.code, words(e.code)); }

  for (const [what, code] of Object.entries(orders)) say(`${what}Order`, null, code, words(code));

  const told = new Set(out.map((s) => `${s.what} ${s.id ?? ''}`)), left = diffDesign(after, wanted);
  for (const [what, list] of [['channel', left.channels], ['role', left.roles]]) for (const d of list) {
    const it = d.after ?? d.before, fields = d.fields.filter((f) => f !== 'order' || !told.has(`${what}Order `));
    if (!told.has(`${what} ${own(it.id)}`) && (fields.length || d.kind !== 'changed')) say(what, it, 'stays', `적용해도 그대로 남습니다${fields.length ? `: ${fields.join(', ')}` : '.'}`);
  }
  return out;
}

/**
 * How many channels that are there already open for a single person by a row of his own. The web leaves that to whoever
 * applies; an AI does not let anybody in (nor itself, by the person it works for) without the owner.
 */
const opensForOne = (sends) => sends.channels.filter((c) => {
  const now = c.permissionOverwrites, was = c.was?.permissionOverwrites;
  if (!Array.isArray(now) || !Array.isArray(was)) return false;
  const says = (rows, id) => { const r = rows.find((o) => o.id === id); return r?.allow?.includes('VIEW_CHANNEL') ? 1 : r?.deny?.includes('VIEW_CHANNEL') ? -1 : 0; };
  return [...new Set([...now, ...was].filter((o) => o.type !== 'role' && o.type !== 0 && o.id !== EVERYONE).map((o) => o.id))].some((id) => says(now, id) > says(was, id));
}).length;

/**
 * Why the owner has to say yes to this plan; empty when he need not. Counted from what is sent, not from what is said of it.
 * @param {Pick<Plan, 'sends' | 'kept'>} plan @param {number | null} changedLately  as in `makePlan`, at this moment @param {typeof MANY} [many]
 * @returns {{ code: string, why: string }[]}
 */
export function needsYes({ sends, kept }, changedLately, many = MANY) {
  const n = countOf(sends), deletes = deletesIn({ sends }), forOne = opensForOne(sends), out = [];
  if (!n) return out;
  if (deletes) out.push({ code: 'deletes', why: `채널과 역할 ${deletes}개를 지웁니다.` });
  if (kept.risks.length || sends.yes.length) out.push({ code: 'risks', why: `위험한 것이 ${kept.risks.length}가지 있습니다. risks에 적었습니다.` });
  if (forOne) out.push({ code: 'opensForOne', why: `채널 ${forOne}개가 한 사람에게 새로 보이게 됩니다.` });
  if (n > many.atOnce) out.push({ code: 'atOnce', why: `한 번에 채널과 역할 ${n}개를 바꿉니다. ${many.atOnce}개가 넘으면 서버 주인이 확인합니다.` });
  if (!Number.isSafeInteger(changedLately)) out.push({ code: 'anHour', why: '지난 한 시간 동안 이 서버에서 얼마나 바꾸었는지 알 수 없습니다.' });
  else if (changedLately + n > many.anHour) out.push({ code: 'anHour', why: `지난 한 시간 동안 바꾼 ${changedLately}개와 합치면 ${changedLately + n}개입니다. 한 시간에 ${many.anHour}개가 넘으면 서버 주인이 확인합니다.` });
  return out;
}

/**
 * Whether something the plan reads or changes is no longer as it was. Something else in the server is none of its business.
 * @param {Pick<Plan, 'sends' | 'kept'>} plan @param {ServerNow} server  as it is now, with `may` of the same person
 * @returns {ReturnType<typeof changedBetween> | null}  what, or null
 */
export function isStale({ sends, kept }, server) {
  const changed = changedBetween(kept.touches, touchesOf(sends, server));
  return changed.length ? changed : null;
}
/**
 * The risks of the plan counted again on the server of now. `more`: those that nobody was told of. More people with the
 * same risk are not one; that it reaches everybody now and did not before is.
 * @param {Pick<Plan, 'guildId' | 'sends' | 'kept'>} plan @param {ServerNow} server @param {string[] | null} handedOut
 */
export function recount({ guildId, sends, kept }, server, handedOut) {
  const read = readOrder(sends, guildId);
  if ('refused' in read) throw new Error('core/plan: what was kept is no order');
  const risks = risksIn(read.order, pictureOf(guildId, server), handedOut, server), told = new Set(sends.yes), wide = new Set(kept.risks.filter((r) => r.everyone).map((r) => r.key));
  return { risks, more: risks.filter((r) => yesTo([r]).some((k) => !told.has(k)) || (r.everyone && !wide.has(cut(r.key, 300)))) };
}

/** Never made, ended, of another connection or for another server: one answer. */
export const noPlan = () => refusal('E_NOT_FOUND', { message: '그런 계획이 없습니다. 끝났거나 이 연결로 만든 것이 아닙니다.', next: 'apply.plan으로 계획을 새로 만드세요.' });

const CALLED = { channel: '채널', role: '역할', channelOrder: '채널의 순서', roleOrder: '역할의 순서', person: '연결을 만든 사람의 권한', botSettings: '봇 기능의 설정', bot: 'DIStudio 봇의 권한', server: '서버의 상태' };
/**
 * The refusal for what `isStale` and `recount` found, or null when they found nothing.
 * @param {ReturnType<typeof isStale>} changed @param {ReturnType<typeof recount>['more']} more @param {ServerNow} server
 */
export function staleRefusal(changed, more, server) {
  if (!changed && !more.length) return null;
  const names = new Map([...server.design.channels, ...server.design.roles].map((x) => [x.id, x.name])), call = ({ what, id }) => (names.has(id) ? `${CALLED[what]} 「${plainName(names.get(id))}」` : CALLED[what]);
  const list = [...new Set((changed ?? []).map(call))], some = list.slice(0, 5).join(', ') + (list.length > 5 ? ` 외 ${list.length - 5}개` : '');
  return refusal('E_STALE', {
    message: `${changed ? `계획을 만든 뒤에 계획이 다루는 것이 바뀌었습니다: ${some}.` : `계획을 만든 뒤에 위험한 것이 ${more.length}가지 늘었습니다.`} 아무것도 바꾸지 않았습니다.`,
    details: { ...(changed && { changed: changed.slice(0, 50).map((c) => ({ ...c, ...(names.has(c.id) && { name: cut(names.get(c.id)) }) })) }), ...(more.length && { risks: more.slice(0, 50).map(({ key, name, gains, everyone }) => ({ key, name: cut(name), gains, everyone })) }) },
  });
}
