/**
 * The features that read what DIStudio keeps: what the bot counted, its settings, and what people have made
 * public. The rows come from the functions that the addresses of the web answer with (`ports.reads`); here they are
 * put into the words of the declarations, and nothing goes out that is not named there.
 */
import { FIELDS, showBot } from './bot-settings.mjs';
import { plainDesign } from './design-views.mjs';
import { sound } from './design-actions.mjs';
import { cleanDesign, fromTemplate } from './editor-model.mjs';
import { AT, countsView } from './discord-says.mjs';
import { isId } from './discord-values.mjs';
import { plainly, withoutAddresses } from './hide.mjs';
import { idOf, moment, mustBeHere, notHere, orNull, person, reached, sought, time, upTo, whole, words } from './reads.mjs';

const sum = (v) => (Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : 0);
const own = (v) => /^[A-Za-z0-9_-]{1,80}$/.test(String(v));

// ── the bot ──
const PLACE = /^([0-9]{15,20}|_global)$/, BOTS = [...Object.keys(FIELDS), 'music'];
export async function botList({ server, feature, channel }, handed) {
  const [{ configs, shop, commands, youtube }, names] = await Promise.all([handed.ports.reads.bots(server), reached(handed, () => handed.ports.things.read(server, 'channels'))]), about = (f) => feature === undefined || feature === f;
  // Rows of features the bot no longer has, or of channels that were only ever drawn, do nothing.
  const all = configs.filter((c) => BOTS.includes(c.featureType) && PLACE.test(c.channelId)), here = channel === undefined ? all : all.filter((c) => c.channelId === channel);
  if (channel !== undefined && isId(channel) && !here.length) await mustBeHere(handed, server, 'channels', [channel], 'design.show');
  const bots = here.filter((c) => about(c.featureType)).map((c) => {
    const shown = showBot(c, ''), unused = shown.notUsedByTheBot?.slice(0, 200).map((k) => words(k, 100)).filter(Boolean);
    return {
      channel: c.channelId, channelName: Object.hasOwn(names, c.channelId) ? words(names[c.channelId].name, 100) : null, feature: c.featureType, on: c.isEnabled, settings: plainly(shown.config, 200_000) ?? {}, ...(unused?.length && { unused }), updatedAt: time(c.updatedAt),
    };
  });
  return {
    bots: bots.slice(0, 1000),
    ...(about('economy') && { shop: shop.slice(0, 200).map((s) => ({ id: String(s.id), name: words(s.item_name, 200), desc: words(withoutAddresses(s.item_desc ?? ''), 1000), price: whole(s.price), roleId: idOf(s.role_id), stock: Math.max(-1, sum(s.stock ?? -1)) })) }),
    ...(about('custom_commands') && { commands: commands.slice(0, 1000).map((c) => ({ id: String(c.id), name: words(c.name, 100), description: words(withoutAddresses(c.description ?? ''), 1000), response: words(withoutAddresses(c.response ?? ''), 4000), ephemeral: !!c.ephemeral })) }),
    ...(about('youtube') && { youtube: youtube.filter((y) => isId(y.channel_id)).slice(0, 1000).map((y) => ({ id: String(y.id), channel: y.channel_id, youtubeChannel: words(y.youtube_channel_id, 100), name: words(y.youtube_channel_name, 200) })) }),
    more: bots.length > 1000 || (about('economy') && shop.length > 200) || (about('custom_commands') && commands.length > 1000) || (about('youtube') && youtube.length > 1000),
  };
}

// ── numbers ──
const counted = (list, max = 366) => list.slice(-max).map(({ date, count }) => ({ date, count: whole(count) }));
const byHour = (list) => list.map(({ hour, count }) => ({ hour, count }));
const inMinutes = (list) => list.slice(-366).map(({ date, minutes }) => ({ date, minutes: whole(minutes) }));
const perChannel = (list, key) => list.filter((c) => isId(c.channel_id)).slice(0, 1000).map((c) => ({ channel: c.channel_id, [key]: whole(c[key]) }));
const ranked = (list, name, value, more = () => ({})) => list.filter((r) => isId(r.user_id)).map((r) => ({ id: r.user_id, name: words(r[name], 100), value: whole(r[value]), ...more(r) }));
const online = ({ online: on, idle, dnd, offline, total }) => ({ total: whole(total), online: whole(on), idle: whole(idle), dnd: whole(dnd), offline: whole(offline) });
/** What the web says of each kind, in the words of core/features/stats.mjs. */
const STATS = {
  activity: (s) => ({
    start: s.period.start, end: s.period.end, firstDay: s.firstDay,
    messages: { total: s.messages.total, byDay: counted(s.messages.byDay), byChannel: perChannel(s.messages.byChannel, 'count'), byHour: byHour(s.messages.byHour) },
    voice: { totalMinutes: whole(s.voice.totalMinutes), byDay: inMinutes(s.voice.byDay), byChannel: perChannel(s.voice.byChannel, 'minutes') },
    members: { joins: s.members.joins, leaves: s.members.leaves, active: s.members.activeUsers, byDay: s.members.byDay.map(({ date, joins, leaves }) => ({ date, joins: whole(joins), leaves: whole(leaves) })) },
    before: { messages: s.previous.messages.total, minutes: whole(s.previous.voice.totalMinutes), joins: s.previous.members.joins, leaves: s.previous.members.leaves, complete: s.previous.complete },
  }),
  economy: (s) => ({
    totalCoins: sum(s.totalCoins), transactions: s.totalTransactions, top: ranked(s.topEarners, 'username', 'total_earned', (r) => ({ coins: sum(r.coins) })), shop: s.shopStats.slice(0, 200).map((i) => ({ name: words(i.name, 200), price: whole(i.price), sold: i.purchases })),
    transactionsByDay: counted(s.dailyTransactions), attendanceByDay: counted(s.dailyAttendance.filter((d) => /^\d{4}-\d\d-\d\d$/.test(d.date))), checkins: s.attendanceStats.totalCheckins, attendees: s.attendanceStats.uniqueUsers, averageStreak: s.attendanceStats.averageStreak,
    types: s.transactionTypes.slice(0, 100).map((t) => ({ type: words(t.type, 60) || '-', count: t.count, amount: sum(t.total_amount) })),
  }),
  levels: (s) => ({
    people: s.totalUsers, xp: whole(s.totalXP), average: s.averageLevel, byLevel: s.levelDistribution.slice(0, 1000).map((l) => ({ level: whole(l.level), count: l.count })), top: ranked(s.topUsers, 'username', 'xp', (r) => ({ level: whole(r.level) })), byDay: counted(s.dailyXP),
  }),
  rankings: (s) => ({ messages: ranked(s.messages, 'display_name', 'value'), voice: ranked(s.voice, 'display_name', 'value'), xp: ranked(s.level, 'display_name', 'value', (r) => ({ level: whole(r.level) })) }),
  presence: (s) => ({ ...online(s), at: moment(s.timestamp) }),
  presence_history: (s) => ({ history: s.slice(-9000).map((h) => ({ date: h.date, ...(h.hour !== undefined && { hour: h.hour }), ...online(h) })) }),
  realtime: (s) => ({ minutes: s.minutes, hours: s.hours, at: moment(s.timestamp) }),
  channels: (s) => ({ channels: Object.fromEntries(Object.entries(s).filter(([id]) => isId(id)).slice(0, 1000).map(([id, c]) => [id, { at: time(c.lastActivity) }])) }),
  hours: (s) => ({ byHour: byHour(s.hourly), byWeekday: s.daily.map(({ day, count }) => ({ day, count })), heatmap: s.heatmap.map(({ day, hour, value }) => ({ day, hour, count: value })) }),
  roles: (s) => ({ roles: s.roles.map((r) => ({ role: r.roleId, name: words(r.name, 100), messages: r.messages, people: r.members })), byDay: counted(s.dailyTrend) }),
  channel: (s) => {
    const wrote = s.wrote >= FEW, stayed = s.stayed >= FEW;
    return {
      channel: s.channelId, messages: s.messages.total, minutes: whole(s.voice.totalMinutes), people: s.activeUsers, ...(wrote && { byDay: counted(s.messages.byDay), byHour: byHour(s.messages.byHour) }), ...(stayed && { voiceByDay: inMinutes(s.voice.byDay) }),
      ...(!(wrote && stayed) && { withheld: `이 기간에 이 채널에 ${[!wrote && '글을 쓴', !stayed && '음성으로 들어온'].filter(Boolean).join(' 사람과 ')} 사람이 ${FEW}명보다 적어서 날마다·시간마다의 수는 뺐습니다. 한 사람이 언제 무엇을 했는지 드러날 수 있기 때문입니다.` }),
    };
  },
};
/** Of fewer people than this nobody is told on which days or at what hours: it may be one person's. */
const FEW = 5;
const ASKS_DISCORD = ['presence', 'roles'];
export async function statsGet({ server, stats: { what, ...asked } }, handed) {
  const { reads } = handed.ports;
  if (what === 'server') {
    const s = await reached(handed, async () => { const a = await reads.ask(AT.serverCounted(server)); if (!a.ok) throw new Error(`Discord said ${a.status}`); return countsView(a.body, server); });
    return { stats: { what, name: words(s.name, 100), icon: s.icon, members: whole(s.memberCount), online: whole(s.onlineCount), boostLevel: whole(s.boostLevel), boosts: whole(s.boostCount) } };
  }
  const got = ASKS_DISCORD.includes(what) ? await reached(handed, () => reads.stats[what](server, asked)) : await reads.stats[what](server, asked);
  if (what === 'channel' && !got.messages.total && !got.activeUsers) await mustBeHere(handed, server, 'channels', [asked.channel], 'design.show');
  return { stats: { what, ...STATS[what](got) } };
}

// ── what people have made public ──
const tags = (v) => (Array.isArray(v) ? v : []).slice(0, 50).map((t) => words(t, 100));
const templateOf = (t) => ({
  template: t.id, title: words(t.title, 200), description: words(t.description, 2000), author: person(t.author.id, t.author.name), category: t.category, tags: tags(t.tags), staffPick: t.isStaffPick, likes: whole(t.stats.likes), downloads: whole(t.stats.downloads), views: whole(t.stats.views),
  createdAt: moment(t.createdAt), channels: t.data?.channels?.length ?? 0, roles: t.data?.roles?.length ?? 0,
});
export async function templateSearch({ search, category, sort, limit }, handed) {
  const found = await handed.ports.reads.templates.find({ search: sought(search)?.trim(), category, sort, limit: limit + 1 });
  return upTo('templates', found.filter((t) => own(t.id)).map(templateOf), limit);
}
/** The design in a template, as `design.template` would put it into an empty one: what strangers have stored, as far as it can be a design. The numbers in it are only its own. */
function designIn(data) {
  let n = 0;
  const { closed: _closed, ...raw } = fromTemplate(data ?? {}, (kind) => `${kind === 'r' ? 'role' : kind}-t${(n += 1)}`), { channels, roles } = plainDesign(/** @type {any} */ (sound(cleanDesign(raw))));
  return {
    channels: channels.map(({ isSynced: _s, ...c }) => ({ ...c, position: whole(c.position) })),
    roles: roles.map(({ people: _p, managed: _m, iconUrl: _i, ...r }) => ({ ...r, permissions: r.permissions ?? [], position: whole(r.position) })),
  };
}
const written = (c) => ({ author: person(c.author.id, c.author.name), content: words(c.content, 2000), at: moment(c.createdAt) });
export async function templateGet({ template }, handed) {
  const t = await handed.ports.reads.templates.get(template, handed.who.userId);
  if (!t) throw notHere('그런 템플릿이', 'template.search');
  return { ...templateOf(t), design: designIn(t.data), ...upTo('comments', t.comments.flatMap((c) => [c, ...c.replies]).map(written), 100) };
}

const publicOf = (s) => ({ id: s.id, name: words(s.name, 100), description: orNull(s.description, 1000), icon: s.icon, category: s.category, tags: tags(s.tags), members: whole(s.memberCount), online: whole(s.onlineCount), likes: whole(s.likes) });
export async function hubSearch({ id, search, category, limit }, handed) {
  const { hub } = handed.ports.reads;
  if (id !== undefined) {
    const one = await reached(handed, () => hub.one(id));
    if (!one) throw notHere('그런 공개 서버가', 'hub.search');
    return { servers: [publicOf(one)], more: false };
  }
  const text = sought(search)?.trim();
  return upTo('servers', (await reached(handed, () => hub.find({ search: text, category }))).map(publicOf), limit);
}

const productOf = (p) => ({
  product: p.id, title: words(p.title, 200), description: words(p.description, 10_000), category: words(p.category, 60) || '-', tags: tags(p.tags), price: whole(p.price), seller: person(p.sellerId, p.sellerName),
  rating: p.ratingCount > 0 ? Math.min(5, Math.max(0, p.ratingSum / p.ratingCount)) : null, ratings: whole(p.ratingCount), sales: whole(p.sales), likes: whole(p.likes), createdAt: moment(p.createdAt),
});
export async function marketSearch({ product, page, limit, language, ...asked }, handed) {
  const { market } = handed.ports.reads;
  if (product !== undefined) {
    const one = await market.one(product, handed.who.userId, language);
    if (!one) throw notHere('그런 상품이', 'market.search');
    const reviews = one.reviews.map((r) => ({ author: person(r.userId, r.userName), rating: Number.isInteger(r.rating) && r.rating >= 1 && r.rating <= 5 ? r.rating : null, content: words(r.comment, 4000), at: moment(r.createdAt) }));
    return { total: 1, products: [productOf(one.product)], ...upTo('reviews', reviews, 100) };
  }
  const { total, products } = await market.find({ ...asked, search: sought(asked.search), language, limit, offset: (page - 1) * limit });
  return { total, products: products.filter((p) => own(p.id)).map(productOf), more: total > page * limit };
}

const KINDS = ['notice', 'update', 'guide'];
const postOf = (p, comments) => ({
  post: p.id, title: words(p.title, 500), author: person(p.authorId, p.author), content: words(p.content || p.excerpt, 50_000), at: moment(p.createdAt), category: KINDS.includes(p.category) ? p.category : 'guide', official: p.isOfficial, pinned: p.isPinned,
  views: whole(p.views), likes: whole(p.likes), comments: whole(comments),
});
export async function communityRead({ post: id, search, category, limit, offset }, handed) {
  const { posts } = handed.ports.reads;
  if (id !== undefined) {
    const one = await posts.one(id, handed.who.userId);
    if (!one) throw notHere('그런 글이', 'community.read');
    return { posts: [postOf(one.post, one.comments.length)], ...upTo('comments', one.comments.map((c) => ({ author: person(c.authorId, c.author), content: words(c.content, 50_000), at: moment(c.createdAt), official: c.isAdmin })), 500) };
  }
  return upTo('posts', (await posts.find({ search: sought(search), category, limit: limit + 1, offset })).filter((p) => own(p.id)).map((p) => postOf(p, p.commentCount)), limit);
}
