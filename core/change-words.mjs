/**
 * What an order for Discord does to each channel and role, in words for the owner of the server: which one, and of every
 * field that is sent what it was and what it becomes. Used for a plan and for an undo (core/confirm.mjs). Nothing that is
 * sent is left out (a test sends every field); what does not fit is counted by `say`, and the page in the web has it all.
 */
import { CHANNEL_FIELDS, ROLE_FIELDS } from './design-rules.mjs';
import { isLocalChannelId } from './discord-values.mjs';

/** Discord's permissions as the editor calls them (permGroups in i18n/locales/ko/editor.json); the one for calling everybody without the sign that does it. @type {Record<string, string>} */
export const PERMISSIONS = {
  CREATE_INSTANT_INVITE: '초대 코드 만들기', KICK_MEMBERS: '멤버 추방하기', BAN_MEMBERS: '멤버 차단하기', ADMINISTRATOR: '관리자', MANAGE_CHANNELS: '채널 관리하기', MANAGE_GUILD: '서버 관리하기', ADD_REACTIONS: '반응 추가하기',
  VIEW_AUDIT_LOG: '감사 로그 보기', PRIORITY_SPEAKER: '우선 발언권', STREAM: '동영상(Go Live)', VIEW_CHANNEL: '채널 보기', SEND_MESSAGES: '메시지 보내기', SEND_TTS_MESSAGES: 'TTS 메시지 보내기',
  MANAGE_MESSAGES: '메시지 관리', EMBED_LINKS: '링크 첨부', ATTACH_FILES: '파일 첨부', READ_MESSAGE_HISTORY: '메시지 기록 보기', MENTION_EVERYONE: '모든 사람 부르기', USE_EXTERNAL_EMOJIS: '외부 이모티콘 사용',
  VIEW_GUILD_INSIGHTS: '서버 인사이트 보기', CONNECT: '연결하기', SPEAK: '말하기', MUTE_MEMBERS: '멤버 마이크 끄기', DEAFEN_MEMBERS: '멤버 헤드폰 끄기', MOVE_MEMBERS: '멤버 이동시키기', USE_VAD: '음성 감지 사용',
  CHANGE_NICKNAME: '별명 변경하기', MANAGE_NICKNAMES: '별명 관리하기', MANAGE_ROLES: '역할 관리하기', MANAGE_WEBHOOKS: '웹후크 관리하기', USE_APPLICATION_COMMANDS: '앱 명령어 사용', REQUEST_TO_SPEAK: '발언권 요청하기',
  MANAGE_EVENTS: '이벤트 관리하기', MANAGE_THREADS: '스레드 관리', CREATE_PUBLIC_THREADS: '공개 스레드 만들기', CREATE_PRIVATE_THREADS: '비공개 스레드 만들기', USE_EXTERNAL_STICKERS: '외부 스티커 사용',
  SEND_MESSAGES_IN_THREADS: '스레드에서 메시지 보내기', USE_EMBEDDED_ACTIVITIES: '활동(Activities) 사용', MODERATE_MEMBERS: '멤버 타임아웃', VIEW_CREATOR_MONETIZATION_ANALYTICS: '수익화 분석 보기',
  USE_SOUNDBOARD: '사운드보드 사용', USE_EXTERNAL_SOUNDS: '외부 사운드 사용', SEND_VOICE_MESSAGES: '음성 메시지 보내기', MANAGE_GUILD_EXPRESSIONS: '표현 관리하기', CREATE_GUILD_EXPRESSIONS: '표현 생성하기',
  CREATE_EVENTS: '이벤트 만들기', SET_VOICE_CHANNEL_STATUS: '음성 채널 상태 설정', SEND_POLLS: '투표 생성하기', USE_EXTERNAL_APPS: '외부 앱 사용', PIN_MESSAGES: '메시지 고정하기', BYPASS_SLOWMODE: '슬로우모드 우회',
};
const KINDS = { text: '글', announcement: '공지', forum: '포럼', media: '미디어', voice: '음성', stage: '스테이지', category: '카테고리' };
const own = (table, key) => (Object.hasOwn(table, key) ? table[key] : undefined);
const called = (p) => own(PERMISSIONS, p) ?? `모르는 권한(${String(p).replace(/[^A-Za-z0-9]+/g, ' ').slice(0, 60)})`;
const span = (s) => { const [n, word] = s % 86_400 === 0 ? [86_400, '일'] : s % 3600 === 0 ? [3600, '시간'] : s % 60 === 0 ? [60, '분'] : [1, '초']; return `${s / n}${word}`; };
const onOff = (v) => (v ? '켬' : '끔'), wait = (v) => (v ? span(v) : '없음'), emoji = (e, say) => (e?.emoji_name ? say.q(e.emoji_name) : e?.emoji_id ? `이모지(번호 ${say.q(e.emoji_id)})` : '없음');
/** Field → what it is called and how a value is said. @type {Record<string, [string, (v: any, say: any) => string]>} */
const CHANNEL = {
  name: ['이름', (v, say) => say.q(v)], type: ['종류', (v) => own(KINDS, v) ?? '모르는 종류'], topic: ['주제', (v, say) => (v ? say.q(v) : '없음')], nsfw: ['연령 제한', onOff], rateLimitPerUser: ['슬로우 모드', wait],
  bitrate: ['음질', (v) => `${(v ?? 64_000) / 1000}kbps`], userLimit: ['들어올 수 있는 사람', (v) => (v ? `${v}명` : '제한 없음')], rtcRegion: ['음성 서버 지역', (v, say) => (v ? say.q(v) : '자동')], videoQualityMode: ['영상 화질', (v) => (v === 'full' ? '720p' : '자동')],
  defaultAutoArchiveDuration: ['조용한 글을 접어 두기까지', (v) => (v ? span(v * 60) : '정하지 않음')], defaultThreadRateLimitPerUser: ['새 글의 댓글 슬로우 모드', wait], defaultSortOrder: ['글 순서', (v) => (v === 1 ? '새로 쓴 글' : v === 0 ? '최근에 움직인 글' : '정하지 않음')],
  defaultForumLayout: ['글 보는 모양', (v) => (v === 1 ? '목록' : v === 2 ? '갤러리' : '정하지 않음')], defaultReactionEmoji: ['글마다 보일 반응 이모지', emoji],
  availableTags: ['태그', (v, say) => (v?.length ? say.list(v, (t) => `${say.q(t.name)}${t.emoji_name || t.emoji_id ? ` ${emoji(t, say)}` : ''}${t.moderated ? '(관리자만 붙임)' : ''}`) : '없음')],
};
const colour = (v, say) => (v ? say.q(v) : '없음');
const ROLE = {
  name: CHANNEL.name, color: ['색', colour], secondaryColor: ['두 번째 색', colour], tertiaryColor: ['세 번째 색', colour], hoist: ['멤버 목록에서 따로 보여 주기', onOff], mentionable: ['누구나 이 역할 부르기', onOff], unicodeEmoji: ['아이콘', (v, say) => (v ? say.q(v) : '없음')],
};
/** What somebody else has written: read before what is ordinary. */
const TEXTS = ['name', 'topic', 'availableTags'];

/** @param {any[]} was @param {any[]} now  rows of a channel @param {(row: any) => string} who */
function rowsChanged(was, now, who, say) {
  const key = (o) => `${o.type} ${o.id}`, before = new Map(was.map((o) => [key(o), o])), after = new Map(now.map((o) => [key(o), o])), says = (o, p) => (o?.allow?.includes(p) ? '허용' : o?.deny?.includes(p) ? '막음' : '안 정함');
  return [...new Set([...before.keys(), ...after.keys()])].flatMap((k) => {
    const a = before.get(k), b = after.get(k), of = [...new Set([a, b].flatMap((o) => [...o?.allow ?? [], ...o?.deny ?? []]))].filter((p) => says(a, p) !== says(b, p));
    return of.length ? [() => `${who(b ?? a)}: ${say.list(of, (p) => `${called(p)} ${a ? `${says(a, p)} → ` : ''}${says(b, p)}`)}`] : [];
  });
}

/**
 * One maker of a part (`say.part` in core/confirm.mjs) for every channel and role that is made or changed, new names and texts first.
 * @param {{ channels: any[], roles: any[] }} sends  an order as syncOrder makes it: of what is there already `was` says what changes
 * @param {{ channels: any[], roles: any[] }} here  the server as it is, for the names @param {any} say @param {{ made?: string }} [words]
 * @returns {(() => any)[]}
 */
export function changeParts(sends, here, say, { made = '만드는' } = {}) {
  const channels = new Map([...here.channels, ...sends.channels.filter((c) => isLocalChannelId(c.id))].map((c) => [c.id, c])), roles = new Map([...here.roles, ...sends.roles.filter((r) => r.id.startsWith('role-'))].map((r) => [r.id, r]));
  const inside = (id) => (id ? (channels.has(id) ? say.name(channels.get(id).name) : `카테고리(번호 ${say.q(id)})`) : '카테고리 밖'), who = (o) => (o.type === 'member' ? `사용자 한 명(번호 ${say.q(o.id)})` : o.id === 'everyone' ? '모든 멤버' : roles.has(o.id) ? `역할 ${say.name(roles.get(o.id).name)}` : `역할(번호 ${say.q(o.id)})`);
  /** Where a thing stands from the top, among those it stands with. */
  const placeOf = (list, x, group, down) => { const g = group(x); return list.filter((y) => group(y) === g).sort((a, b) => (down ? b.position - a.position : a.position - b.position)).findIndex((y) => y.id === x.id) + 1; };
  const group = (c) => (c.type === 'category' ? 'category' : `${c.parentId ?? ''}/${['voice', 'stage'].includes(c.type)}`);
  const parts = (x, isRole) => {
    const isNew = isRole ? x.id.startsWith('role-') : isLocalChannelId(x.id), was = x.was ?? {}, table = isRole ? ROLE : CHANNEL, all = Object.keys(isRole ? ROLE_FIELDS : CHANNEL_FIELDS), old = (isRole ? roles : channels).get(x.id);
    // Of a new one only what somebody has set: the rest is as Discord makes it.
    const fields = isNew ? all.filter((f) => x[f] !== undefined && !(isRole ? ROLE_FIELDS : CHANNEL_FIELDS)[f](undefined, x[f]) && !(Array.isArray(x[f]) && !x[f].length)) : all.filter((f) => Object.hasOwn(was, f)), leaves = !isNew && Object.hasOwn(was, 'parentId');
    if (!isNew && !fields.length && !leaves && !x.moved) return null;
    const what = isRole ? '역할' : x.type === 'category' ? '카테고리' : '채널', label = `${isNew ? made : fields.length ? '바꾸는' : '옮기는'} ${what}`;
    const make = () => {
      const out = [isRole && x.id === 'everyone' ? '모든 멤버' : say.name(isNew ? x.name : was.name ?? old?.name ?? x.name)], add = (f, text) => out.push(`${table[f][0]} ${text}`);
      for (const f of [...fields].sort((a, b) => Number(TEXTS.includes(b)) - Number(TEXTS.includes(a)))) {
        if (f === 'permissions') {
          const a = new Set(isNew ? [] : was.permissions ?? []), b = new Set(x.permissions ?? []), on = [...b].filter((p) => !a.has(p)), off = [...a].filter((p) => !b.has(p));
          if (on.length) out.push(`켜는 권한 ${say.list(on, called)}`); if (off.length) out.push(`끄는 권한 ${say.list(off, called)}`);
        } else if (f === 'permissionOverwrites') { const rows = rowsChanged(isNew ? [] : was[f] ?? [], x[f] ?? [], who, say); if (rows.length) out.push(`권한 ${say.list(rows, (row) => `(${row()})`)}`); } else if (isNew) { if (f !== 'name') add(f, table[f][1](x[f], say)); } else add(f, `${table[f][1](was[f], say)} → ${table[f][1](x[f], say)}${f === 'type' ? ' (적용해도 바뀌지 않습니다)' : ''}`);
      }
      if (isNew && !isRole && what === '채널') out.push(`들어가는 곳 ${inside(x.parentId)}`); if (leaves) out.push(`카테고리 ${inside(was.parentId)} → ${inside(x.parentId)}`);
      if (x.moved) out.push(isRole ? `위에서 ${placeOf(sends.roles, x, () => 0, true)}번째 자리` : `그 안에서 위에서 ${placeOf(sends.channels, x, group, false)}번째 자리`);
      return out.join(', ');
    };
    return { rank: fields.some((f) => TEXTS.includes(f)) ? 0 : fields.length ? 1 : 2, make: () => say.part(label, make) };
  };
  return [...sends.channels.map((c) => parts(c, false)), ...sends.roles.map((r) => parts(r, true))].filter(Boolean).sort((a, b) => a.rank - b.rank).map((x) => x.make);
}
