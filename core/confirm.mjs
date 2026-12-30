/**
 * What the owner of a server allows when he says yes to an AI: what a yes is bound to, and the words he reads before.
 * Every feature that is or can be risky has an entry in CONFIRMS (a test sees to it). An entry says
 *   reads    what of the server it is about, as [kind, id, asked] for ports.things.read, by name; `draft`: the draft of the call
 *   must     which of these have to be there; without them there is nothing to ask about. `thing`: the same for one inside of them
 *   touches  what of it must still be so when the yes is used. What is bound to nothing says why
 *   words    { title, undo, lines }: what happens, whether it comes back, and the details. Every value that was sent is among
 *            them as a part (`say.part`): what of it does not fit is named, never left out in silence (a test sends each one).
 *            What can undo or widen the rest comes first, for the last ones are the first to go
 *            A line of what no AI is told is `{ owner: … }`: he reads it, the AI does not
 *   inRun    the run itself uses the yes (`grant.use`), in one step with writing down its start
 * A plan is bound by its own fingerprints (`plan`), and what is not made yet says so (`notReady`).
 *
 * The first word is always ours. Whatever somebody else has written stands in 「」, made harmless by core/quote.mjs, and
 * never begins a line.
 */
import { changeOf, offOf } from './bot-change.mjs';
import { PANELS, WHY } from './bot-effects.mjs';
import { allThatComes, comesByRole, comesOf } from './bot-places.mjs';
import { WHOLE_SERVER } from './bot-settings.mjs';
import { canonicalText } from './canonical.mjs';
import { PERMISSIONS as CALLED, changeParts } from './change-words.mjs';
import { RISKY } from './danger.mjs';
import { deletesIn, needsYes } from './plan.mjs';
import { rolesHanded } from './own-ids.mjs';
import { isRefusal } from './errors.mjs';
import { quoted } from './quote.mjs';
import { onboardingAfter, reachOf, reachOfEach } from './reach.mjs';

const MINUTE = 60_000, HOUR = 60 * MINUTE;
/**
 * How often a yes may be asked for: of one server so many at the same time and in an hour, all connections together.
 * `each`: at most so many of them for one person who is not the owner himself, so that nobody shuts out the others.
 * A yes that waits ends after `lasts`, and one that was given has as long to be used; a no counts for `blocked`.
 */
export const ASKS = { waiting: 3, hour: 10, each: { waiting: 2, hour: 6 }, lasts: 10 * MINUTE, blocked: HOUR };
/** Title, lines and reason together, with line ends. A message of Discord takes 2,000 letters, and an address has to fit beside it. */
export const MOST_WORDS = 1800;

const BOTS = {
  stats_total: '서버 통계', stats_user: '사람 수', stats_bot: '봇 수', log: '서버 기록', voice_gen: '들어가면 생기는 음성 채널', level: '레벨', verify: '인증', attendance: '출석 체크', tts: '글 읽어 주기', music: '음악',
  filter: '메시지 거르기', autorole: '들어오면 역할 주기', ticket: '문의 티켓', reaction_role: '역할 고르기', economy: '코인과 상점', youtube: '유튜브 새 영상 알림', custom_commands: '직접 만드는 명령어',
};
const SECTIONS = {
  server_state: '저장한 설계', bot_configs: '봇 설정', bot_deployments: '올려 둔 봇 글', management: '보관함', custom_commands: '명령어', youtube_notifications: '유튜브 알림', levels: '레벨', economy: '코인과 상점', attendance: '출석', analytics: '활동 통계',
};
const WATCHES = { keyword: '정해 둔 말이 든 글', spam: '도배로 보이는 글', preset: '디스코드가 만들어 둔 목록의 말', mentions: '사람을 많이 부르는 글', profile: '프로필에 든 말' };
const permissionsIn = (list) => RISKY.filter((p) => list?.includes(p)).map((p) => CALLED[p]).join(', ');
const sorted = (list) => [...list].sort();
const own = (table, key) => (table && Object.hasOwn(table, key) ? table[key] : undefined);

const span = (seconds) => {
  const parts = [[86_400, '일'], [3600, '시간'], [60, '분'], [1, '초']].reduce(([left, out], [n, word]) => [left % n, left >= n ? [...out, `${Math.floor(left / n)}${word}`] : out], [seconds, []])[1];
  return parts.join(' ') || '0초';
};
/** `at`: an ISO time or milliseconds. */
const inKorea = (at) => { const ms = typeof at === 'number' ? at : Date.parse(at); return Number.isFinite(ms) ? `${new Date(ms + 9 * HOUR).toISOString().slice(0, 16).replace('T', ' ')} (한국 시각)` : '모름'; };

// ── what is there now, in a line ──
const person = (id, m, { name }) => (m ? `${name(m.name)}, 사용자 이름 ${name(m.username)}, 번호 ${id}` : `지금 서버에 없는 사람, 번호 ${id}`);
const roleLine = (id, now, { name }) => { const r = own(now.roles, id); return r ? name(r.name) : `없어진 역할(번호 ${id})`; };
const channelLine = (id, now, { name }) => { const c = own(now.channels, id); return c ? name(c.name) : `모르는 채널(번호 ${id})`; };
/** A role that looks after tickets opens channels that are not there yet. */
const TICKETS = '그 역할을 받으면 앞으로 열리는 문의 티켓을 모두 읽고 글을 지울 수 있습니다.';
/** The line for roles that a feature gives or takes, and the one for what is dangerous in them. */
function handing(give, take, now, say) {
  const names = (ids) => say.list(ids, (id) => roleLine(id, now, say)), danger = permissionsIn(give.flatMap((id) => own(now.roles, id)?.permissions ?? []));
  // What they open besides: a server without the rows of its channels is not looked at here.
  const reach = now.rows ? Object.values(reachOfEach(give, now.server, now)) : [], opens = [...new Set(reach.flatMap((r) => r.opens))].sort(), more = permissionsIn(reach.flatMap((r) => r.gains).filter((p) => !give.some((id) => own(now.roles, id)?.permissions.includes(p))));
  const freed = now.rows ? [...new Set(Object.values(reachOfEach(take, now.server, now, 'take')).flatMap((r) => r.opens))].sort() : [];
  return [give.length && say.part('사람들에게 주는 역할', () => names(give)), danger && `그 역할에 든 위험한 권한: ${danger}`, more && `그 역할로 채널에서 생기는 위험한 권한: ${more}`,
    opens.length > 0 && say.part('그 역할로 새로 보이거나 들어갈 수 있게 되는 닫힌 채널', () => `${say.list(opens, (id) => say.name(own(now.rows.channels, id)?.name))}. 지난 대화도 보입니다.`), reach.some((r) => !r.known) && '그 역할로 닫힌 채널이 새로 보이게 되는지 모두 확인하지는 못했습니다.', reach.some((r) => r.tickets) && TICKETS, take.length && say.part('사람들에게서 빼는 역할', () => names(take)),
    freed.length > 0 && say.part('그 역할이 빠지면 새로 보이거나 들어갈 수 있게 되는 닫힌 채널', () => `${say.list(freed, (id) => say.name(own(now.rows.channels, id)?.name))}. 지난 대화도 보입니다.`)];
}
const rolesNow = (ids, now) => Object.fromEntries(sorted(new Set(ids)).map((id) => { const r = own(now.roles, id); return [id, r ? { permissions: sorted(r.permissions), managed: r.managed } : null]; }));

/** What the words of a choice mean, where the word itself says nothing to a person. */
const CHOICES = {
  contains: '들어 있으면', starts: '그렇게 시작하면', ends: '그렇게 끝나면', block: '지우기', warn: '알리기', primary: '파랑', secondary: '회색', success: '초록', danger: '빨강', multiple_choice: '펼쳐진 목록', dropdown: '접힌 목록', default: '기본 채널만', advanced: '질문까지',
  profanity: '욕설', sexual: '성적인 말', slurs: '비하하는 말', community: '커뮤니티', gaming: '게임', tech: '기술', study: '공부', art: '예술', other: '그 밖',
};
/** These narrow or lift what the others do, so they are read first. */
const FIRST = ['targetChannels', 'adminRoles', 'verificationLevel', 'explicitContentFilter'];
const labelOf = (key, d) => (d.about ?? key).split('. ')[0];
/** A value as it is described, whatever is in it. */
function valueOf(d, v, now, say) {
  const read = (x, y) => valueOf(x, y, now, say), named = (fields, of) => Object.entries(fields).filter(([k]) => of[k] !== undefined).map(([k, x]) => `${labelOf(k, x)} ${read(x, of[k])}`).join(', ') || '값 없음';
  if (v === null) return '없앰';
  if (d.kind === 'flag') return v ? '켬' : '끔';
  if (d.kind === 'one') return own(CHOICES, v) ?? String(v);
  if (d.kind === 'int' || d.kind === 'number') return String(v);
  if (d.kind === 'id') return own(now.channels, v) ? say.name(now.channels[v].name) : own(now.roles, v) ? say.name(now.roles[v].name) : `번호 ${v}`;
  if (d.kind === 'text') return d.pattern?.startsWith('^data:') ? say.blind(`새 그림(${/^data:image\/(\w+)/.exec(v)?.[1].toUpperCase()}, ${Math.ceil((v.length * 3) / 4096)}KB)`) : v === '' ? '빈 글' : say.q(v);
  if (d.kind === 'list') return v.length ? say.list(v, (x) => (['object', 'either'].includes(d.of.kind) ? `(${read(d.of, x)})` : read(d.of, x))) : '비움';
  if (d.kind === 'object') return named(d.fields, v);
  if (d.kind === 'either') return [String(v[d.by]), named(d.of[v[d.by]], v)].join(', ');
  return say.blind('내용');
}
/** The values of a call by how they are described: a part for each, that begins with the first words of the description. */
const valueParts = (fields, sent, now, say, before = '') => Object.entries(fields).filter(([k]) => sent[k] !== undefined).sort(([a], [b]) => FIRST.includes(b) - FIRST.includes(a)).map(([k, d]) => {
  const [, ...rest] = (d.about ?? k).split('. ');
  return say.part(before + labelOf(k, d), () => `${valueOf(d, sent[k], now, say)}${d.kind === 'int' && rest.length ? ` (${rest.join('. ').replaceAll('~', '–')})` : ''}`);
});

// ── the entries ──
const at = (p) => ({ member: ['member', p.member, true] });
const memberNow = (now) => ({ there: !!now.member, ...(now.member && { roles: sorted(now.member.roles), bot: now.member.bot, owner: now.member.owner }) });
const memberLine = (p, now, say) => `멤버: ${person(p.member, now.member, say)}`;
/** One thing with a name that goes, and all that is known of it: whoever changes it meanwhile makes it another one. */
const remove = (kind, key, title, undo, lines) => ({ reads: (p) => ({ it: [kind, p[key]] }), must: ['it'], touches: ({ it: { channelName: _, ...it } }) => it, words: (p, now, say) => ({ title, undo, lines: lines(now.it, say, p) }) });

const ofBot = (p) => (p.bot ? p.bot.feature : p.feature);
/** What the call would do (core/bot-change.mjs), or null for one that could not be done: `ready` has ended that before anybody is asked. */
const changeBy = (p, now, deploy) => { try { return changeOf(p, now, { deploy }); } catch (e) { if (isRefusal(e)) return null; throw e; } };
/** Switching on or posting hands out what is saved as well, so that counts with what was sent. */
function handedBy(p, now) {
  const rows = now.saved?.bots ?? [], there = rows.filter((b) => p.channel === undefined || b.channel === p.channel), saved = there.length ? there : rows.filter((b) => b.channel === WHOLE_SERVER), all = [p.bot, ...saved.map((b) => b.settings), ...(ofBot(p) === 'economy' ? now.saved?.shop ?? [] : [])].map(rolesHanded);
  return { give: sorted(new Set(all.flatMap((h) => [...h.give]))), take: sorted(new Set(all.flatMap((h) => [...h.take]))) };
}
/** Roles that nobody is handed, and that people come to all the same. */
const earned = ({ easier: { coins, levels, buttons = [] }, staff = [] }, now, say) => [['코인으로 더 쉽게 살 수 있게 되는 역할', coins], ['레벨이 올라 더 쉽게 받게 되는 역할', levels], ['단추를 눌러 받을 수 있게 되는 역할', buttons], ['모든 티켓을 읽고 글을 지울 수 있는 담당 역할', staff]].map(([label, ids]) => ids.length > 0 && say.part(label, () => say.list(ids, (id) => roleLine(id, now, say))));
/** Roles that people come to by what they do, or that read what others write: also these have to stay what the owner was told. */
const reached = (change) => (change ? [...allThatComes(change.easier), ...change.staff] : []);
/** The roles that a newcomer comes to by those that an answer gives him from now on. @param {any} p @param {any} now */
export const comesByAnswer = (p, now) => { const had = onboardingAfter({}, now.onboarding).gives; return now.whole ? comesOf(now.whole, { give: onboardingAfter(p.onboarding, now.onboarding).gives.filter((id) => !had.includes(id)) }) : { coins: [], levels: [], buttons: [] }; };
/** What a role may do, and what it opens for whoever gets it. */
const bound = (ids, now, server, taken = []) => ({ roles: rolesNow([...ids, ...taken], now), ...(now.rows && { opens: reachOfEach(ids, server, now), ...(taken.length && { frees: reachOfEach(taken, server, now, 'take') }) }) });
/** Of these the rows of the channels are read: they hand out roles, or their channel may be read by more people than what is written into it. */
const LOOKS_IN = ['verify', 'autorole', 'reaction_role', 'level', 'attendance', 'economy', 'ticket', 'log'];
const bot = (title, undo, deploy = false) => ({
  reads: (p) => ({ saved: ['bots', ofBot(p)], whole: ['whole'], roles: ['roles'], channels: ['channels'], ...(LOOKS_IN.includes(ofBot(p)) && { rows: ['rows'], staff: ['staff'] }), ...(deploy && PANELS.includes(ofBot(p)) && { panel: ['panel', { feature: ofBot(p), channel: p.channel }] }) }),
  // How many are left in the shop is not in `saved`: that changes with everybody who buys.
  touches: (now, p) => { const { give, take } = handedBy(p, now), change = changeBy(p, now, deploy); return { saved: now.saved, easier: change?.easier ?? null, ...bound([...give, ...reached(change)], now, p.server, take), ...(change?.why.includes('log') && { readers: own(now.rows?.channels, change.spot ?? change.channel)?.rows ?? null }), ...(p.channel && { channel: own(now.channels, p.channel)?.type ?? null }) }; },
  words: (p, now, say, feature) => {
    const { feature: name, ...sent } = p.bot, change = changeBy(p, now, deploy), { give, take } = change ?? handedBy(p, now), lost = (change?.removed ?? []).filter((n) => !p.remove?.includes(n));
    return {
      title: title(BOTS[name] ?? name), undo,
      lines: [
        p.channel && `채널: ${channelLine(p.channel, now, say)}`, change?.spot && `저장한 설정에 적혀 있어서 실제로 움직이는 채널: ${channelLine(change.spot, now, say)}`, p.on !== undefined && `이 기능을 ${p.on ? '켭니다' : '끕니다'}.`, ...(change?.why ?? []).map((w) => own(WHY, w)), ...handing(give, take, { ...now, server: p.server }, say),
        ...(change ? earned(change, now, say) : []),
        ...say.rows([
          lost.length > 0 && say.part('함께 사라지는 것', () => say.list(lost, say.name)), p.remove && say.part('목록에서 지우는 것', () => say.list(p.remove, say.q)), ...valueParts(own(feature.params.fields.bot.of, name) ?? {}, sent, now, say),
        ]),
      ],
    };
  },
});

/** @type {Record<string, any>} */
export const CONFIRMS = {
  'apply.run': { plan: true },
  /** The yes is used by the run, together with writing down that it has begun; there it is held against the same `bound` once more. */
  'apply.undo': { inRun: true, reads: (p) => ({ undo: ['undo', p.apply] }), must: ['undo'], touches: (now) => now.undo.bound, words: (_p, { undo }, say) => undoWords(undo, say) },

  'member.kick': {
    reads: at, must: ['member'], touches: memberNow,
    words: (p, now, say) => ({ title: '멤버 1명을 서버에서 추방합니다.', undo: '되돌릴 수 없습니다. 다시 들어오려면 초대를 받아야 하고, 가졌던 역할은 돌아오지 않습니다.', lines: [memberLine(p, now, say)] }),
  },
  'member.ban': {
    reads: at, touches: memberNow, // somebody who is not there can be banned as well
    words: (p, now, say) => ({
      title: '멤버 1명을 차단합니다. 차단을 풀 때까지 다시 들어올 수 없습니다.', undo: `차단은 나중에 풀 수 있지만 가졌던 역할은 돌아오지 않습니다.${p.deleteSeconds ? ' 지운 글도 돌아오지 않습니다.' : ''}`,
      lines: [memberLine(p, now, say), p.deleteSeconds > 0 && `이 사람이 지난 ${span(p.deleteSeconds)} 동안 쓴 글도 모두 지웁니다.`],
    }),
  },
  'member.unban': {
    reads: (p) => ({ ban: ['ban', p.member] }), touches: () => ({}), // whether he is banned no AI is told, also not by a question that ends or gets another number
    words: (p, now, { name }) => ({
      title: '차단 1건을 풉니다. 이 사람은 초대를 받으면 다시 들어올 수 있습니다.', undo: '나중에 다시 차단할 수 있습니다.',
      lines: [`사용자 번호: ${p.member}`, { owner: now.ban ? `사용자 이름: ${name(now.ban.username)}` : '이 사람은 지금 차단되어 있지 않습니다. 허락해도 바뀌는 것이 없습니다.' }, now.ban?.reason && { owner: `차단할 때 적은 까닭: ${name(now.ban.reason)}` }],
    }),
  },
  'member.timeout': {
    reads: at, must: ['member'], touches: (now) => ({ ...memberNow(now), until: now.member.timeoutUntil }),
    words: (p, now, say) => ({ title: `멤버 1명이 ${span(p.seconds)} 동안 말하지 못하게 막습니다.`, undo: '언제든 다시 풀 수 있습니다.', lines: [memberLine(p, now, say)] }),
  },
  'member.role': {
    reads: (p) => ({ ...at(p), roles: ['roles'], rows: ['rows'], staff: ['staff'], whole: ['whole'] }), must: ['member'], touches: (now, p) => { const comes = comesByRole(p, now); return { ...memberNow(now), role: rolesNow([p.role, ...allThatComes(comes)], now), reach: reachOf(p, now), comes }; },
    words: (p, now, say) => {
      const give = p.do === 'give', danger = permissionsIn(own(now.roles, p.role)?.permissions), reach = reachOf(p, now), more = permissionsIn(reach.gains.filter((x) => !give || !own(now.roles, p.role)?.permissions.includes(x)));
      return { title: give ? '멤버 1명에게 역할을 줍니다.' : '멤버 1명에게서 역할을 뺍니다.', undo: give ? '역할은 나중에 다시 뺄 수 있습니다. 그 사이에 이 사람이 한 일은 되돌아오지 않습니다.' : '역할은 나중에 다시 줄 수 있습니다.', lines: [
        memberLine(p, now, say), `역할: ${roleLine(p.role, now, say)}, 번호 ${p.role}`, danger && `이 역할에 든 위험한 권한: ${danger}`,
        more && `${give ? '이 역할로' : '이 역할이 빠지면'} 채널에서 생기는 위험한 권한: ${more}`, reach.opens.length > 0 && `이 사람에게 새로 보이는 닫힌 채널: ${say.list(reach.opens, (id) => { const c = own(now.rows.channels, id); return c ? say.q(c.name) : `번호 ${id}`; })}. 지난 대화도 보입니다.`,
        reach.tickets && TICKETS, ...earned({ easier: comesByRole(p, now) }, now, say), !reach.known && '닫힌 채널이 이 사람에게 새로 보이게 되는지는 확인하지 못했습니다.',
      ] };
    },
  },

  'bot.set': bot((name) => `봇 기능 「${name}」의 설정을 바꿉니다.`, '설정은 다시 바꿀 수 있습니다. 목록에서 지운 것과, 그 사이에 사람들에게 준 역할은 저절로 되돌아오지 않습니다.'),
  'bot.deploy': bot((name) => `봇 기능 「${name}」의 글을 채널에 올립니다.`, '올린 글은 지울 수 있습니다. 그 사이에 사람들에게 준 역할은 저절로 빠지지 않습니다.', true),
  'bot.off': {
    reads: (p) => ({ saved: ['bots', p.feature], whole: ['whole'], channels: ['channels'], roles: ['roles'], ...(LOOKS_IN.includes(p.feature) && { rows: ['rows'] }) }), thing: (now, p) => now.saved.bots.some((b) => b.channel === p.channel),
    // What takes their place is saved beside them.
    touches: (now, p) => { const off = offOf(p, now); return { ...now.saved, ...(off.heir === undefined && { bots: now.saved.bots.filter((b) => b.channel === p.channel) }), easier: off.easier, ...bound(allThatComes(off.easier), now, p.server) }; },
    words: (p, now, say) => {
      const off = offOf(p, now);
      return {
        title: `봇 기능 「${BOTS[p.feature]}」의 설정 1개를 지웁니다.`, undo: '되돌릴 수 없습니다. 다시 쓰려면 처음부터 새로 정해야 합니다.',
        lines: [`채널: ${channelLine(p.channel, now, say)}`, off.heir !== undefined && `이 채널에 올린 단추는 앞으로 ${off.heir === null ? '봇의 기본 설정' : `${channelLine(off.heir, now, say)}에 저장한 설정`}을 따릅니다.`, ...off.why.map((w) => own(WHY, w)), ...earned(off, now, say)],
      };
    },
  },

  'settings.set': {
    reads: () => ({ settings: ['settings'], channels: ['channels'] }), must: ['settings'],
    touches: (now, p) => Object.fromEntries(Object.keys(p).filter((k) => k !== 'server').map((k) => [k, own(now.settings, k) ?? null])),
    words: (p, now, say, feature) => {
      const { server: _, ...sent } = p, { server: _s, ...fields } = feature.params.fields, pictures = ['icon', 'banner', 'splash', 'discoverySplash'].some((k) => sent[k] !== undefined);
      return { title: `서버 설정 ${Object.keys(sent).length}가지를 바꿉니다.`, undo: `나중에 다시 바꿀 수 있습니다.${pictures ? ' 지금 그림은 보관하지 않으니 되돌리려면 따로 가지고 있어야 합니다.' : ''}`, lines: say.rows(valueParts(fields, sent, now, say)) };
    },
  },

  'automod.set': {
    reads: (p) => ({ ...(p.rule && { rule: ['rule', p.rule] }), channels: ['channels'], roles: ['roles'] }), must: ['rule'], touches: (now) => ({ rule: now.rule ?? null }),
    words: (p, now, say) => {
      const t = p.trigger, does = { block: (a) => (a.message === undefined ? '글을 막음' : `글을 막고 ${say.q(a.message)} 하고 알려 줌`), alert: (a) => `${channelLine(a.channel, now, say)} 채널에 알림`, timeout: (a) => `${span(a.seconds)} 동안 말하지 못하게 함`, quarantine: () => '다른 사람과 어울리지 못하게 함' };
      return {
        title: p.rule ? '자동 관리 규칙 1개를 고칩니다. 디스코드가 모든 멤버의 글에 바로 씁니다.' : '자동 관리 규칙 1개를 만듭니다. 디스코드가 모든 멤버의 글에 바로 씁니다.', undo: '규칙은 나중에 고치거나 지울 수 있습니다. 그 사이에 막힌 글은 되돌아오지 않습니다.',
        lines: [
          now.rule && `고칠 규칙: ${say.name(now.rule.name)}`, p.on !== undefined && `이 규칙을 ${p.on ? '켭니다' : '끕니다'}.`,
          ...say.rows([
            t?.allow && say.part('막지 않는 말', () => say.list(t.allow, say.q) || '비움'),
            p.exemptRoles && say.part('건드리지 않는 역할', () => say.list(p.exemptRoles, (id) => roleLine(id, now, say)) || '비움'), p.exemptChannels && say.part('건드리지 않는 채널', () => say.list(p.exemptChannels, (id) => channelLine(id, now, say)) || '비움'),
            t && say.part('보는 것', () => WATCHES[t.type]), t?.presets && say.part('거를 목록', () => t.presets.map((x) => CHOICES[x]).join(', ')),
            t?.limit !== undefined && say.part('글 하나에 부를 수 있는 수', () => String(t.limit)), t?.raid !== undefined && say.part('몰려와 부르는 것 막기', () => (t.raid ? '켬' : '끔')),
            p.actions && say.part('하는 일', () => p.actions.map((a) => does[a.type](a)).join(', ')), t?.words && say.part('거를 말', () => say.list(t.words, say.q) || '비움'), t?.regex && say.part('거를 모양', () => say.list(t.regex, say.q) || '비움'),
            p.name !== undefined && say.part('이름', () => say.q(p.name)),
          ]),
        ],
      };
    },
  },
  'automod.remove': remove('rule', 'rule', '자동 관리 규칙 1개를 지웁니다. 이 규칙이 막던 글은 이제 막지 않습니다.', '되돌릴 수 없습니다. 다시 쓰려면 새로 만들어야 합니다.', (it, { name }) => [`규칙: ${name(it.name)}`, `지금 ${it.on ? '켜져' : '꺼져'} 있습니다.`]),

  'welcome.set': {
    // The welcome screen and the widget are not read again: they give nobody anything, and what was sent takes their place.
    reads: (p) => ({ ...(p.onboarding && { onboarding: ['onboarding'], rows: ['rows'], staff: ['staff'], whole: ['whole'] }), channels: ['channels'], roles: ['roles'] }),
    touches: (now, p) => { const comes = comesByAnswer(p, now); return { onboarding: now.onboarding ?? null, comes, ...bound([...onboardingAfter(p.onboarding, now.onboarding).gives, ...allThatComes(comes)], now, p.server) }; },
    words: (p, now, say, feature) => {
      const give = onboardingAfter(p.onboarding, now.onboarding).gives, { fields } = feature.params, of = (k, called) => (p[k] ? valueParts(fields[k].fields, p[k], now, say, `${called}, `) : []);
      return {
        title: '새로 들어온 사람이 보는 것을 바꿉니다.', undo: '나중에 다시 바꿀 수 있습니다. 그 사이에 사람들에게 준 역할은 저절로 빠지지 않습니다.',
        lines: [
          `바꾸는 곳: ${[p.screen && '환영 화면', p.onboarding && '온보딩', p.widget && '위젯'].filter(Boolean).join(', ') || '없음'}`, ...handing(give, [], { ...now, server: p.server }, say), ...earned({ easier: comesByAnswer(p, now) }, now, say), p.widget?.on && '위젯을 켜면 누구나 서버 이름과 접속 중인 멤버를 웹에서 볼 수 있게 됩니다.',
          ...say.rows([...of('widget', '위젯'), ...of('onboarding', '온보딩'), ...of('screen', '환영 화면')]),
        ],
      };
    },
  },

  'invite.remove': remove('invite', 'code', '초대 1개를 지웁니다. 이 주소로는 더 들어올 수 없습니다.', '되돌릴 수 없습니다. 같은 주소는 다시 만들 수 없습니다.', (it, { name, q, part }, p) => [part('초대 코드', () => q(p.code)), it.channelName && `들어오면 보이는 채널: ${name(it.channelName)}`, it.by && `만든 사람: ${name(it.by)}`]),
  'webhook.create': {
    reads: () => ({ channels: ['channels'] }), touches: (now, p) => ({ channel: own(now.channels, p.channel)?.type ?? null }), thing: (now, p) => own(now.channels, p.channel),
    words: (p, now, say) => ({ title: '웹후크 1개를 만듭니다. 그 주소를 아는 사람은 누구나 채널에 글을 올릴 수 있습니다.', undo: '웹후크는 나중에 지울 수 있습니다.', lines: [`글이 올라갈 채널: ${channelLine(p.channel, now, say)}`, say.part('이름', () => say.q(p.name))] }),
  },
  'webhook.remove': remove('webhook', 'webhook', '웹후크 1개를 지웁니다. 이것으로 글을 올리던 곳은 더 올리지 못합니다.', '되돌릴 수 없습니다. 새로 만들면 주소가 달라집니다.', (it, { name }) => [`웹후크: ${name(it.name)}`, it.channelName && `글을 올리던 채널: ${name(it.channelName)}`]),
  'event.remove': remove('event', 'event', '이벤트 1개를 지웁니다.', '되돌릴 수 없습니다. 관심 있다고 한 사람들의 목록도 사라집니다.', (it, { name }) => [`이벤트: ${name(it.name)}`, `시작: ${inKorea(it.startsAt)}`]),
  'emoji.remove': remove('emoji', 'emoji', '이모지 1개를 지웁니다. 이 이모지를 쓴 글에서도 그림이 보이지 않게 됩니다.', '되돌릴 수 없습니다. 같은 그림을 다시 넣어도 다른 이모지입니다.', (it, { name }) => [`이모지: ${name(it.name)}`]),

  'backup.import': {
    // Bound to the file, and to what the roles are that it brings people to. What it replaces changes with every message somebody writes: no yes would ever be usable.
    reads: (p) => ({ brings: ['brings', p], roles: ['roles'], rows: ['rows'], staff: ['staff'] }), touches: (now, p) => { const b = now.brings; return bound([...b.give, ...allThatComes(b), ...b.staff], now, p.server, b.take); },
    words: (p, now, say) => {
      const { brings } = now;
      const rowsIn = (v) => (Array.isArray(v) ? v.length : v && typeof v === 'object' ? Object.values(v).reduce((n, x) => n + (Array.isArray(x) ? x.length : 0), 0) : 0);
      const parts = (p.sections ?? Object.keys(SECTIONS).filter((s) => own(p.file, s) !== undefined)).map((s) => `${SECTIONS[s]} ${rowsIn(own(p.file, s))}줄`);
      return {
        title: p.dryRun ? '백업 파일을 넣으면 무엇이 바뀌는지 보기만 합니다.' : p.mode === 'replace' ? '백업 파일로 지금 자료를 지우고 갈아 끼웁니다.' : '백업 파일의 자료를 지금 자료에 더합니다.',
        undo: p.dryRun ? '아무것도 바꾸지 않습니다.' : p.mode === 'replace' ? '되돌릴 수 없습니다. 지워진 지금 자료는 돌아오지 않습니다.' : '되돌릴 수 없습니다. 더한 것만 골라 뺄 수 없습니다.', lines: [
          `넣는 자료: ${parts.join(', ') || '파일에 아는 것이 없음'}`, brings.on.length > 0 && say.part('켜지는 봇 기능', () => brings.on.map((f) => own(BOTS, f)).filter(Boolean).join(', ') || '아는 것이 없음'),
          ...brings.why.map((w) => own(WHY, w)), ...handing(brings.give, brings.take, { ...now, server: p.server }, say), ...earned({ easier: brings, staff: brings.staff }, now, say), say.part('파일의 내용', () => say.blind('줄의 수만 보입니다')),
        ],
      };
    },
  },
  'backup.snapshot': {
    reads: () => ({ snapshots: ['snapshots'] }), touches: (now) => ({ snapshots: now.snapshots.map((s) => s.id) }),
    words: (_p, { snapshots: all }) => ({
      title: '지금 봇 설정과 활동 자료의 사본을 1개 만듭니다.', undo: '서버는 그대로입니다. 사본은 5개까지라, 넘으면 가장 오래된 것이 지워지고 돌아오지 않습니다.',
      lines: [{ owner: all.length >= 5 ? `지워지는 사본: ${inKorea(all.at(-1).createdAt)}에 만든 것` : '지금은 지워지는 사본이 없습니다.' }],
    }),
  },
  'template.publish': {
    draft: true, reads: () => ({}), touches: (now) => ({ version: now.draft.version }),
    words: (p, { draft }, say) => ({
      title: '이 설계를 템플릿으로 모두에게 공개합니다.', undo: '나중에 내릴 수 있지만 그 사이에 가져간 사람의 것은 남습니다.',
      lines: [`채널 ${draft.design.channels.length}개와 역할 ${draft.design.roles.length}개의 이름과 권한이 보입니다.`, `초안: ${say.name(draft.name)}, 판 ${p.version ?? draft.version}`,
        ...say.rows([say.part('제목', () => say.q(p.title)), say.part('갈래', () => CHOICES[p.category]), p.tags.length > 0 && say.part('꼬리표', () => say.list(p.tags, say.q)), p.description && say.part('설명', () => say.q(p.description))])],
    }),
  },
  'hub.visibility': {
    reads: () => ({ hub: ['hub'] }), touches: (now) => ({ hub: now.hub }),
    words: (p, _now, say) => ({
      title: p.public ? '이 서버를 DIStudio의 공개 목록에 올립니다. 누구나 서버를 찾아볼 수 있습니다.' : '이 서버를 DIStudio의 공개 목록에서 내립니다.', undo: '언제든 다시 바꿀 수 있습니다.',
      lines: say.rows([p.category && say.part('갈래', () => CHOICES[p.category]), p.tags && say.part('꼬리표', () => say.list(p.tags, say.q) || '없음'), p.description !== undefined && say.part('소개', () => (p.description === '' ? '지움' : say.q(p.description)))]),
    }),
  },
};

// ── a plan ──
/** What the bot does because the channels are others, with the reason of the settings themselves (WHY in core/bot-effects.mjs). */
const BY_BOT = {
  level: '글을 쓰는 사람이 레벨이 올라 이 역할을 더 쉽게 받게 됩니다.', coins: '코인으로 이 역할을 더 쉽게 살 수 있게 됩니다.', button: '단추를 눌러 이 역할을 받을 수 있는 사람이 늘어납니다.',
  filter: `이 채널에 쓰이는 필터가 바뀝니다. ${WHY.filter}`, log: `봇의 기록을 적는 채널을 볼 수 있는 사람이 늘어납니다. ${WHY.log}`, logLess: `봇이 기록을 적던 채널이 없어집니다. ${WHY.logLess}`, room: `들어온 사람에게 새 방을 만들어 주는 채널입니다. 방이 생기는 곳이나 들어올 수 있는 사람이 바뀝니다. ${WHY.room}`,
};
/** As the editor words it (useRiskWords), with the name first. */
function riskLine(r, say) {
  if (r.bot) return `${r.kind === 'role' ? '역할' : '채널'} ${say.name(r.name)}: ${BY_BOT[r.bot]}${r.where ? ` 채널 ${say.name(r.where)}에서 그렇게 됩니다.` : ''}`;
  const perms = r.gains.map((p) => CALLED[p] ?? p).join(', '), it = `${r.kind === 'role' ? '역할' : '채널'} ${say.name(r.name)}: `;
  if (r.kind === 'role') return `${it}${perms} 권한이 생깁니다. ${r.everyone ? '서버의 모든 멤버에게 생깁니다.' : r.people === null ? '이 역할을 가진 사람 모두에게 생깁니다.' : `지금 ${r.people}명이 가지고 있습니다.`}`;
  if (r.join) return `${it}지금은 아무나 들어올 수 없는 음성 채널에 모두가 들어올 수 있게 됩니다.`;
  if (perms) return `${it}이 채널에서 모두에게 ${perms} 권한이 생깁니다.`;
  if (r.everyone) return `${it}모두에게 보이게 됩니다. 지난 대화도 보입니다.`;
  const n = r.people === null ? '' : ` 지금 ${r.people}명입니다.`;
  return r.roles.length ? `${it}역할 ${say.list(r.roles, say.name, 4)}에게 보이게 됩니다.${n} 지난 대화도 보입니다.` : `${it}지금 볼 수 없는 사람들에게 보이게 됩니다.${n} 지난 대화도 보입니다.`;
}
/** The worst first: what does not fit is only counted, and nobody may hide the one that matters behind many small ones. */
const worst = (r) => (r.gains.includes('ADMINISTRATOR') ? 0 : r.gains.length || (r.bot && r.kind === 'role') ? 2 : 4) + (r.everyone ? 0 : 1);
/** Whom a channel that is there already newly lets in by a row of his own: counted as `opensForOne` in core/plan.mjs counts, with who and where. */
function letIn({ sends, userId }, say) {
  const says = (rows, id) => { const r = rows.find((o) => o.id === id); return r?.allow?.includes('VIEW_CHANNEL') ? 1 : r?.deny?.includes('VIEW_CHANNEL') ? -1 : 0; };
  return sends.channels.flatMap((c) => {
    const now = c.permissionOverwrites, was = c.was?.permissionOverwrites; if (!Array.isArray(now) || !Array.isArray(was)) return [];
    const ids = [...new Set([...now, ...was].filter((o) => o.type !== 'role' && o.type !== 0 && o.id !== 'everyone').map((o) => o.id))].filter((id) => says(now, id) > says(was, id));
    return ids.map((id) => `채널 ${say.name(c.name)}: ${id === userId ? '부탁한 사람 한 명' : `사용자 한 명(번호 ${id})`}에게 새로 보이게 됩니다.`);
  });
}
/** An undo: `goes` and `used` are names, what stands out is said first. */
function undoWords({ startedAt, by, web, sends, design, risks, goes, again, used, back, untouched, lost }, say) {
  const n = goes.channels.length + goes.roles.length + again.channels.length + again.roles.length + back, some = (what, list) => list.length > 0 && say.part(`${what} ${list.length}개`, () => say.list(list, say.name));
  return {
    title: `전에 적용한 것을 되돌려서 채널과 역할 ${n}개를 바꿉니다.`, undo: '되돌린 것은 다시 되돌릴 수 없습니다. 그 뒤에 다른 사람이 고친 것은 건드리지 않습니다.',
    lines: [
      `적용한 때: ${inKorea(startedAt)}`, `적용한 사람: ${by === null ? '모름' : say.name(by)}, ${web ? '웹에서 적용한 것' : 'AI로 적용한 것'}`, `하는 일: ${[['지우기', goes], ['다시 만들기', again]].map(([word, t]) => [word, t.channels.length + t.roles.length]).concat([['전처럼 되돌리기', back]]).filter(([, k]) => k).map(([word, k]) => `${word} ${k}개`).join(', ') || '없음'}`,
      some('글이 있거나 비었는지 알 수 없는데 사라지는 채널', used.channels), some('가진 사람이나 쓰는 곳이 있거나, 있는지 알 수 없는데 사라지는 역할', used.roles),
      ...say.few([...risks].sort((x, y) => worst(x) - worst(y)).map((r) => riskLine(r, say)), '위험한 것'), ...say.few(letIn({ sends, userId: null }, say), '한 사람에게 열리는 채널'),
      some('지우는 채널', goes.channels), some('지우는 역할', goes.roles), goes.channels.length + goes.roles.length > 0 && '지우는 것은 그때 새로 만든 것입니다. 지운 채널의 글과 지운 역할을 가진 사람은 되돌아오지 않습니다.',
      ...say.few(changeParts(sends, design, say, { made: '다시 만드는' }), '되돌리는 것', say.some), ...new Set(lost.map((l) => l.why)), untouched > 0 && `다른 사람이 고쳐서 그대로 두는 것: ${untouched}개`,
    ],
  };
}
const DOES = { add: '만들기', change: '바꾸기', move: '옮기기', archive: '보관하기', delete: '지우기' };
function planWords({ sends, kept, userId }, { design, changedLately }, say) {
  const n = Object.keys(DOES).reduce((sum, k) => sum + kept.counts[k], 0), names = new Map([...design.channels, ...design.roles].map((x) => [x.id, x.name])), gone = (what, ids) => ids.length > 0 && say.part(`지우는 ${what} ${ids.length}개`, () => say.list(ids, (id) => (names.has(id) ? say.name(names.get(id)) : `번호 ${id}`)));
  const why = needsYes({ sends, kept }, changedLately).filter((r) => !['deletes', 'risks', 'opensForOne'].includes(r.code)).map((r) => r.why);
  return {
    title: `서버에 설계를 적용해서 채널과 역할 ${n}개를 바꿉니다.`,
    undo: deletesIn({ sends }) ? '지우는 것은 되돌릴 수 없습니다. 나머지는 적용한 뒤에 되돌릴 수 있습니다.' : '적용한 뒤에 되돌릴 수 있습니다. 그 사이에 사람들이 보거나 한 일은 되돌아오지 않습니다.',
    lines: [
      `하는 일: ${Object.entries(DOES).filter(([k]) => kept.counts[k]).map(([k, word]) => `${word} ${kept.counts[k]}개`).join(', ') || '없음'}`, gone('채널', sends.deleteChannelIds), gone('역할', sends.deleteRoleIds),
      ...say.few([...kept.risks].sort((a, b) => worst(a) - worst(b)).map((r) => riskLine(r, say)), '위험한 것'), ...say.few(letIn({ sends, userId }, say), '한 사람에게 열리는 채널'), ...say.few(changeParts(sends, design, say), '바뀌는 것', say.some), ...why, ...new Set(kept.final.map((f) => f.why)),
      kept.newPeople === null ? '새로 무언가를 보게 되는 사람이 몇 명인지는 알 수 없습니다.' : kept.newPeople > 0 && `새로 무언가를 보게 되는 사람: ${kept.newPeople}명`,
    ],
  };
}

// ── what is used from outside ──
/** What was asked for: the feature and every value as it was read. The same call has the same text, any other has another. @param {string} feature @param {any} params */
export const sendsText = (feature, params) => canonicalText({ feature, params });
/** What must still be so when the yes is used. @param {string} feature @param {any} params @param {any} now  what `reads` names, as it is */
export const touchesText = (feature, params, now) => canonicalText(CONFIRMS[feature].touches(now, params));
const ofMember = (p) => ({ member: p.member }), only = (key) => (p) => ({ [key]: p[key] ?? null }), whole = () => ({}), botOf = (p) => ({ bot: ofBot(p) });
/**
 * Which thing or person of the server a call is about. After a no nothing is asked of it again for a while: another number
 * of seconds, another text or another reason is no other request. Every feature that asks the owner stands here (a test
 * sees to it), but for a plan, which is what it sends.
 * @type {Record<string, (params: any) => any>}
 */
export const ABOUT = {
  'apply.undo': only('apply'),
  'member.kick': ofMember, 'member.ban': ofMember, 'member.unban': ofMember, 'member.timeout': ofMember, 'member.role': (p) => ({ member: p.member, role: p.role, do: p.do }),
  'bot.set': botOf, 'bot.deploy': botOf, 'bot.off': botOf, 'settings.set': whole, 'welcome.set': whole, 'automod.set': only('rule'), 'automod.remove': only('rule'),
  'invite.remove': only('code'), 'webhook.create': only('channel'), 'webhook.remove': only('webhook'), 'event.remove': only('event'), 'emoji.remove': only('emoji'),
  'backup.import': whole, 'backup.snapshot': whole, 'template.publish': only('draft'), 'hub.visibility': only('public'),
};
/** What a no counts for. @param {string} feature @param {any} params */
export const actText = (feature, params) => { const { reason: _, ...values } = params; return canonicalText({ feature, about: own(ABOUT, feature)?.(params) ?? values }); };
/** What the call is about and is not there, or undefined. @param {string} feature @param {any} params @param {any} now */
export function missing(feature, params, now) {
  const { must = [], reads, thing } = CONFIRMS[feature], asked = reads(params);
  return must.find((k) => Object.hasOwn(asked, k) && !now[k]) ?? (thing && !thing(now, params) ? 'it' : undefined);
}

/** Instead of words that were deleted with the account of somebody in them. */
export const NO_WORDS = '이 확인의 내용은 지워졌습니다.';
const linesOf = (w) => [w.title, ...w.lines, ...w.quoted];
/** The words as one text, a line each. @param {Words} w */
export const textOf = (w) => linesOf(w).join('\n');
/** The page in the web shows more, but not without end either: a call may name a million things. */
const FULL = { names: 5000, letters: 200_000 };
/**
 * What the owner reads. Kept with the approval as it is: what he saw is what counts.
 * @typedef {{ title: string, lines: string[], quoted: string[], open: string[], full: string[] }} Words  `quoted`: what the AI says of it, last and
 *   marked as its words. `open`: the lines without those out of private things, for the AI. `full`: the lines with nothing cut short, for the page in the web
 * @param {{ feature: any, params: any, now: any, plan?: any, server: string, by: { name: string, username: string }, byOwner: boolean, connection: string, hide?: (text: string) => string, alone?: boolean }} about
 *   `now` as in `touchesText`; for a plan { design, changedLately }. `server`, `by`, `connection`: their names. `alone`: with a bot of one's own nobody is signed in and there is no page in the web; `connection` is what the program calls itself
 * @returns {Words}
 */
export function wordsFor({ feature, params, now, plan, server, by, byOwner, connection, hide, alone = false }) {
  /** `most` names in a list, `length` letters of a name, `rows` values. */
  const made = (most, length, rows, left = { names: 2000, letters: 100_000 }) => {
    const room = { ...left }; let cut = false, blind = false;
    const quote = (text) => {
      if ((room.names -= 1) < 0 || (room.letters -= Math.min(length, String(text ?? '').length)) < 0) { cut = true; return '「…」'; }
      return quoted(text, length, hide);
    };
    const say = {
      /** A name of something that is there. */
      name: quote,
      /** Words that were sent: that they are cut short is said. */
      q: (text) => { const s = quote(text); if (/…\u2069?」$/.test(s)) cut = true; return s; },
      list: (all, each, n = most) => {
        const out = []; for (const x of all) { if (out.length >= n || room.names < 0 || room.letters < 0) break; const text = each(x); out.push(text); room.names -= 1; room.letters -= text.length; }
        if (out.length < all.length) cut = true;
        return `${out.join(', ')}${all.length > out.length ? ` 외 ${all.length - out.length}개` : ''}`;
      },
      /** What cannot be shown in words at all. */
      blind: (text) => { blind = true; return text; },
      /** A line whose name is said when not all of it can be read. */
      part: (label, make) => { cut = false; blind = false; const text = `${label}: ${make()}`, part = { label, text, cut, blind }; cut = false; blind = false; return part; },
      rows: (parts) => parts.filter(Boolean).map((x, i) => (i < rows ? x : { ...x, text: null, cut: true })),
      /** Lines, or functions that make one. */
      few: (all, what, n = most) => { const out = all.slice(0, n).map((x) => (typeof x === 'function' ? x() : x)); return all.length > n ? [...out, { label: what, text: `${what}: ${all.length - n}가지 더 있습니다.`, cut: true }] : out; },
      /** So many of what is ordinary, beside what is not. */
      some: Math.ceil(most / 2),
    };
    const { title, undo, lines } = plan ? planWords(plan, now, say) : CONFIRMS[feature.name].words(params, now, say, feature);
    const reason = typeof params.reason === 'string' ? say.part('AI가 적은 까닭', () => { const s = quoted(params.reason, Math.max(40, length * 5), hide); cut = /…\u2069?」$/.test(s); return s; }) : null;
    const items = lines.filter(Boolean).map((l) => (typeof l === 'string' ? { text: l } : l.owner !== undefined ? { text: l.owner, secret: true } : l)), named = (all) => [...new Set(all.map((x) => x.label))].join(', ');
    const linesFor = (all) => {
      const short = [...all, ...(reason ? [reason] : [])].filter((x) => x.cut), dark = all.filter((x) => x.blind);
      return [
        undo, `서버: ${quote(server)}`, ...all.map((x) => x.text).filter(Boolean), short.length > 0 && `보이지 않는 것: ${named(short)}${left === FULL || alone ? '' : '. 웹의 확인 화면에서 볼 수 있습니다'}`, dark.length > 0 && `글로 보여 줄 수 없는 것: ${named(dark)}`,
        ...(alone ? [`부탁한 곳: 이 봇을 가진 사람의 컴퓨터에 있는 프로그램 ${quote(connection)}`] : [`부탁한 사람: ${quote(by.name)}, 사용자 이름 ${quote(by.username)}${byOwner ? ', 서버 주인' : ''}`, `쓰는 연결: ${quote(connection)}`]), `${ASKS.lasts / MINUTE}분 안에 답하지 않으면 아무 일도 하지 않고 끝납니다.`,
      ].filter(Boolean);
    };
    room.names = Math.max(room.names, 0) + 10; room.letters = Math.max(room.letters, 0) + 10 * Math.min(length, 1000); // for the names of the server and of whoever asks
    return { title, lines: linesFor(items), quoted: reason ? [reason.text] : [], open: linesFor(items.filter((x) => !x.secret)) };
  };
  // Shorter names first, then fewer of them, then fewer values.
  for (const [most, length, rows] of [[10, 40, 30], [10, 24, 30], [5, 24, 30], [5, 12, 30], [2, 12, 30], [2, 12, 10], [1, 8, 10], [1, 8, 4], [1, 8, 1]]) {
    const words = made(most, length, rows);
    if (textOf(words).length <= MOST_WORDS) { const { lines, quoted: said } = made(Infinity, FULL.letters, Infinity, FULL); return { ...words, full: [...lines, ...said] }; }
  }
  throw new Error(`core/confirm: the words of ${feature.name} do not fit`);
}
