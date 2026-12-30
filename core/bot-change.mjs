/**
 * What bot.set and bot.deploy would do, worked out from what was sent and what is saved: where it goes, the settings as
 * they will be, which roles they hand out from then on and which of these nobody is handed now, and what goes for good.
 * One answer for the rule that asks the owner, for the words he reads, for the share of deletions, and for doing it.
 */
import { comesOf, nothingComes, together } from './bot-places.mjs';
import { HARMLESS, easierRoles, handsOut, runsAsIs, shopAfter, speaking, spotOf, staffOf } from './bot-effects.mjs';
import { commandWrites } from './bot-feature-sync.mjs';
import { AskFirst, ENTRY, WHOLE_SERVER, choosePlace, settleBot } from './bot-settings.mjs';
import { refusal } from './errors.mjs';
import { HIDDEN } from './hide.mjs';
import { rolesHanded } from './own-ids.mjs';
import { quoted } from './quote.mjs';
import { holdsHidden } from './unhide.mjs';

/** The list of a feature; ENTRY says what names an entry in it, and when two names are the same. */
const LISTS = { economy: 'shopItems', custom_commands: 'commands', youtube: 'youtubeChannels', filter: 'customFilters' };
/** By these people come to coins or levels, and by those to roles. */
const PLAYED = ['level', 'attendance', 'economy'];
const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
const unique = (all) => [...new Set(all)];
const wrong = (message) => refusal('E_BAD_PARAMS', { message, next: 'bot.list로 지금 설정을 보고 값을 고쳐서 다시 부르세요.', details: { problems: [{ path: '(전체)', message }] } });

const ROLE = { kind: 'role', message: '모든 사람이 가진 역할이나 봇·연동이 쓰는 역할은 여기에 쓸 수 없습니다. 사람에게 줄 수 있는 역할을 고르세요.' }, CATEGORY = { types: [4], message: '카테고리가 아닙니다. 카테고리의 번호를 적으세요.' };
/** What a number in the settings has to be the number of. A level and a filter follow channels of every kind, categories too, and every role can be counted. */
const KIND_OF = {
  verifyRoleId: ROLE, autoRoles: ROLE, addRoleIds: ROLE, removeRoleIds: ROLE, adminRoles: ROLE, roleId: ROLE, targetCategoryId: CATEGORY,
  targetTextChannels: { types: [0, 2, 5, 13, 15, 16], message: '글을 쓸 수 있는 채널이 아닙니다. 카테고리는 쓸 수 없습니다.' }, targetVoiceChannels: { types: [2, 13], message: '음성 채널이나 스테이지 채널이 아닙니다.' },
};
/** Numbers in what was sent that are there and of another kind. Nobody but us looks at them; what is not there at all is refused where it is saved, and what was saved before stays. */
function otherKinds(sent, { server, channels, roles }) {
  const found = [], fits = (id, { kind, types }) => (kind === 'role' ? id !== server && !roles?.[id]?.managed : !Object.hasOwn(channels, id) || types.includes(channels[id].type));
  const look = (value, path, is) => {
    if (Array.isArray(value)) value.forEach((v, i) => look(v, `${path}[${i}]`, is));
    else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) look(v, `${path}.${k}`, Object.hasOwn(KIND_OF, k) ? KIND_OF[k] : null);
    else if (is && typeof value === 'string' && !fits(value, is)) found.push({ path, message: is.message });
  };
  look(sent, 'bot', null); return found;
}

/** @typedef {{ channel: string, on: boolean, settings: any }} Saved */
/**
 * @param {{ server?: string, channel?: string, bot: { feature: string } & Record<string, any>, remove?: string[], on?: boolean }} params
 * @param {{ saved: import('./ports.d.ts').Things['bots'], channels: import('./ports.d.ts').Things['channels'], roles?: import('./ports.d.ts').Things['roles'] | null, rows?: import('./ports.d.ts').Things['rows'] | null, panel?: import('./ports.d.ts').Things['panel'] | null, whole?: import('./ports.d.ts').Things['whole'] | null }} now @param {{ deploy?: boolean }} [how]
 * @returns {{ feature: string, channel: string, from: string | null, config: any, on: boolean, save: boolean, drops: number[], removed: string[], give: string[], take: string[], fresh: { give: string[], take: string[] }, easier: import('./bot-places.mjs').Comes, staff: string[], why: string[], spot: string | null, risky: boolean }}
 *   `from`: the row without a channel whose settings move along; `save` false: only rows of the shop go (`drops`); `removed`: names of what is lost;
 *   `easier`: roles that people come to more easily by coins or levels, or by what another feature does then where this one leads; `staff`: roles that read tickets; `why`: what else is not surely harmless, as keys of WHY in core/bot-effects.mjs;
 *   `spot`: the channel the bot really goes by, when the settings name another one
 */
export function changeOf(params, now, { deploy = false } = {}) {
  try { return worked(params, now, deploy); } catch (e) {
    if (!(e instanceof AskFirst)) throw e;
    throw wrong(e.message.replaceAll('channelId', 'channel'));
  }
}

function worked({ server, channel, bot: { feature, ...sent }, remove = [], on: switched }, { saved, channels, roles, rows: said, panel, whole }, deploy) {
  const rows = saved.bots.map((b) => ({ channelId: b.channel, isEnabled: b.on, config: b.settings })), shop = saved.shop ?? [];
  // Names out of Discord stand in the sentences of choosePlace.
  const places = Object.entries(channels).map(([id, c]) => ({ id, name: quoted(c.name), type: c.type }));
  if (holdsHidden(sent)) throw wrong(`${HIDDEN}는 가려 둔 값이라 저장할 수 없습니다. 바꾸지 않을 설정은 빼고 보내세요. 적지 않은 설정은 그대로 남습니다.`);
  const others = otherKinds(sent, { server, channels, roles }); if (others.length) throw refusal('E_BAD_PARAMS', { details: { problems: others.slice(0, 20) } });
  const bare = !Object.keys(sent).length, key = LISTS[feature], [by, same] = ENTRY[key] ?? [];
  if (remove.length && !key) throw wrong('이 기능에는 목록이 없어서 remove를 쓸 수 없습니다.');
  const going = new Set(remove.map((r) => same?.(r))), named = (all) => list(all).map((x) => same(x[by]));
  if (key && named(sent[key]).some((n) => going.has(n))) throw wrong('같은 것을 더하면서 지울 수는 없습니다.');
  if (key && new Set(named(sent[key])).size < list(sent[key]).length) throw wrong(`${key}에 같은 것이 두 번 들어 있습니다. 하나만 남기고 다시 부르세요.`);

  const only = bare && remove.length > 0 && switched === undefined && !deploy;
  const off = switched === false && bare && !remove.length;
  if (feature === 'music' && !off) throw wrong('음악은 아직 되지 않아서 끄기만 할 수 있습니다.');
  const drops = feature === 'economy' ? shop.filter((s) => going.has(same(s.name))).map((s) => s.id) : [];
  /** Things of the shop can be there without any settings. */
  const loose = only && feature === 'economy' && !rows.length;
  const place = loose ? { channelId: channel ?? WHOLE_SERVER, row: undefined } : choosePlace(feature, channel, rows, places, { off });
  const old = place.row?.config ?? {};
  const settled = off || loose ? old : settleBot(feature, place, places.find((c) => c.id === place.channelId), sent, { on: switched === true || remove.length > 0, deploy }).config;
  const config = going.size && Array.isArray(settled[key]) ? { ...settled, [key]: settled[key].filter((x) => !going.has(same(x?.[by]))) } : settled;
  const on = !loose && (deploy || (switched ?? place.row?.isEnabled ?? true));

  const left = new Set(key ? named(config[key]) : []), was = key ? named(old[key]) : [];
  /** Rows of the other tables that go because the settings do not name them. */
  let rowsGone = [];
  if (feature === 'custom_commands') {
    const others = saved.bots.filter((b) => b.on && b.channel !== place.channelId && b.channel !== place.from).map((b) => JSON.stringify(b.settings));
    const { remove: ids } = commandWrites(on ? config : {}, old, others, (saved.commands ?? []).map(({ id, name }) => ({ id, name })));
    rowsGone = (saved.commands ?? []).filter((c) => ids.includes(c.id)).map((c) => c.name);
  } else if (feature === 'youtube') rowsGone = (saved.youtube ?? []).filter((y) => y.channel === place.channelId || y.channel === place.from).map((y) => y.youtube);
  else if (feature === 'economy') rowsGone = shop.filter((s) => drops.includes(s.id)).map((s) => same(s.name));
  // A word of the filter is no thing that is lost: whoever took it out can write it again.
  const removed = key && feature !== 'filter' ? unique([...was, ...rowsGone]).filter((n) => n !== '' && !left.has(n)) : [];
  const known = new Set([...was, ...rowsGone, ...(feature === 'custom_commands' ? (saved.commands ?? []).map((c) => c.name) : [])]), strange = remove.filter((r) => !known.has(same(r)));
  if (strange.length) throw refusal('E_NOT_FOUND', { message: '지우려는 것 가운데 목록에 없는 것이 있습니다. 아무것도 바꾸지 않았습니다.', next: 'bot.list로 이름을 확인하세요.', details: { missing: strange } });

  const sold = (rowsOf) => rowsOf.map((s) => ({ role_id: s.role_id })), selling = feature === 'economy' && saved.bots.some((b) => b.on);
  const handing = (settings, goods) => { const its = handsOut(feature, settings), shops = rolesHanded(goods); return { give: new Set([...its.give, ...shops.give]), take: its.take }; };
  const after = handing(on ? config : {}, on && feature === 'economy' ? sold(shop.filter((s) => !removed.includes(same(s.name)))) : []), before = handing(place.row?.isEnabled ? old : {}, selling ? sold(shop) : []);
  const give = [...after.give].sort(), take = [...after.take].sort();

  const row = { channel: place.channelId, on, settings: config }, is = loose ? saved.bots : [...saved.bots.filter((b) => b.channel !== place.channelId && b.channel !== place.from), row], leftOver = shop.filter((s) => !drops.includes(s.id));
  const sells = feature === 'economy' && on ? shopAfter(leftOver, config, old) : { shop: leftOver };
  const sooner = easierBy(feature, saved, is, { roles, channels }, sells, deploy ? { feature, channel: place.channelId, sure: !!panel } : undefined);
  const here = saved.bots.find((b) => b.channel === place.channelId), asIs = !loose && runsAsIs(feature, { old: here, row, was: shop, is: sells.shop, deploy, panel });
  const easier = together(sooner, !whole || loose || !on ? nothingComes() : comesOf(whole, { ...made(feature, whole.bots, row, deploy ? panel && { ...row, settings: panel.settings } : here?.on ? here : null), give: [...(asIs ? [] : give), ...sooner.coins, ...sooner.levels], take: [...take, ...(feature === 'autorole' ? [...before.give].filter((id) => !after.give.has(id)) : [])] }));
  const why = loose ? [] : HARMLESS[feature]({ was: saved.bots, is, row, old: place.row && { on: place.row.isEnabled, settings: old }, asIs, now: { server, roles, rows: said } });
  return {
    feature, channel: place.channelId, from: place.from || null, config, on, save: !loose, drops, removed, give, take,
    fresh: { give: give.filter((id) => !before.give.has(id)), take: take.filter((id) => !before.take.has(id)) },
    easier, staff: why.includes('staff') ? staffOf(config) : [], why, spot: spotOf(row) === place.channelId ? null : spotOf(row) ?? null, risky: [...(asIs ? [] : [give, take]), removed, ...Object.values(easier), why].some((all) => all.length > 0),
  };
}

/** The settings of the bot with these for tickets or rooms, before and after. A panel that stands goes on as it was put up; of others that may stand somewhere nothing is known, and they excuse nothing. */
function made(feature, bots, row, stood) {
  if (feature === 'ticket') { const only = (list) => ({ ...bots, posted: bots.posted.filter((p) => p.feature !== 'ticket'), rows: { ...bots.rows, ticket: list } }); return { was: only(stood ? [stood] : []), is: only([...(stood ? [stood] : []), row]) }; }
  if (feature === 'voice_gen') return { was: bots, is: { ...bots, rows: { ...bots.rows, voice_gen: [...bots.rows.voice_gen.filter((r) => r.channel !== row.channel), row] } } };
  return {};
}

/** The roles that come easier by coins and levels with these rows and this shop; the bot gives none that is gone. */
function easierBy(feature, saved, is, { roles, channels }, { shop, restocked }, posting) {
  if (!PLAYED.includes(feature)) return { coins: [], levels: [] };
  const played = (its, goods) => ({ level: [], attendance: [], economy: [], [feature]: its, shop: goods, posted: { [feature]: saved.posted ?? [] } }), there = (ids) => ids.filter((id) => !roles || Object.hasOwn(roles, id));
  const { coins, levels } = easierRoles(played(saved.bots, saved.shop ?? []), played(is, shop), { channels, posting, restocked });
  return { coins: there(coins), levels: there(levels) };
}

/**
 * What comes when the settings of a feature are taken away: the roles that people come to more easily by what counts in their place, and
 * where that is saved (`heir`; null: the bot's own numbers, undefined: nothing goes by it). `why`: as in changeOf.
 * @param {{ server?: string, feature: string, channel: string }} params @param {any} now @returns {{ easier: import('./bot-places.mjs').Comes, heir?: string | null, why: string[] }}
 */
export function offOf({ server, feature, channel }, { saved, channels, roles, rows, whole }) {
  const is = saved.bots.filter((b) => b.channel !== channel), paid = ['attendance', 'economy'].includes(feature);
  const sooner = easierBy(feature, saved, is, { roles, channels }, { shop: saved.shop ?? [] });
  return {
    easier: together(sooner, whole ? comesOf(whole, { give: [...sooner.coins, ...sooner.levels] }) : nothingComes()), ...(paid && { heir: speaking(is, channel)[0]?.channel ?? null }),
    why: ['autorole', 'log'].includes(feature) ? HARMLESS[feature]({ was: saved.bots, is, row: { channel, on: false, settings: {} }, now: { server, roles, rows } }) : [],
  };
}

/** How many things go with the settings of a feature that are taken away: what they had put beside them, or the settings alone. @param {{ feature: string, channel: string }} params @param {import('./ports.d.ts').Things['bots']} saved */
export function lostWith({ feature, channel }, saved) {
  if (feature === 'youtube') return Math.max(1, (saved.youtube ?? []).filter((y) => y.channel === channel).length);
  if (feature !== 'custom_commands') return 1;
  const others = saved.bots.filter((b) => b.on && b.channel !== channel).map((b) => JSON.stringify(b.settings)), old = saved.bots.find((b) => b.channel === channel)?.settings ?? {};
  return Math.max(1, commandWrites({}, old, others, (saved.commands ?? []).map(({ id, name }) => ({ id, name }))).remove.length);
}
