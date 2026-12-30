/**
 * What an apply changed, as one entry for the log channel: who, what was made, changed, archived and deleted, and what
 * could not be done. In Korean, as everything the bot writes. The words are those of the editor's own window.
 */
const FIELDS = {
  name: '이름', topic: '주제', parent: '카테고리', permissionOverwrites: '권한', nsfw: '연령 제한', rateLimitPerUser: '슬로우 모드', bitrate: '음질', userLimit: '인원',
  rtcRegion: '지역', videoQualityMode: '화질', availableTags: '태그', defaultReactionEmoji: '기본 반응',
};
/** Discord's own reasons, by its number. Its words are English and say nothing to most people. */
const WHY = {
  50013: '봇에게 권한이 없음', 50001: '봇이 볼 수 없는 채널', 50035: '디스코드가 받지 않는 이름이나 값', 50074: '커뮤니티 서버에 꼭 있어야 하는 채널',
  30005: '역할이 250개로 꽉 참', 30013: '채널이 500개로 꽉 참', 10003: '그 사이 지워진 채널', 10011: '그 사이 지워진 역할', noParent: '들어갈 카테고리가 없음',
};
const BROKEN = '디스코드와 연결이 끊김';

/** Why something was not done. Only a refusal is called one: a line that broke says nothing about what Discord thinks. */
export function whyNot(error) {
  const code = error?.reasonCode ?? error?.code, status = Number(error?.status ?? error?.httpStatus ?? error?.response?.status) || 0;
  if (WHY[code]) return WHY[code];
  if (status === 429) return '디스코드가 잠시 기다리라고 함';
  if (status >= 500) return '디스코드가 답하지 못함';
  if (status >= 400 || (Number.isInteger(code) && code >= 10000)) return '디스코드가 거절함';
  if (error?.name === 'AbortError' || /^(E[A-Z]{4,}|UND_ERR_\w+)$/.test(String(code)) || /socket hang up|fetch failed|network|timed? ?out|other side closed/i.test(error?.message ?? '')) return BROKEN;
  return '하지 못함';
}
export const isBroken = (why) => why === BROKEN;

const RIGHT_TO_LEFT = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC\u{10800}-\u{10FFF}\u{1E800}-\u{1EFFF}]/u;
const letters = new Intl.Segmenter('ko', { granularity: 'grapheme' });
/**
 * A name is somebody's text: it must not call anybody, link anywhere, or reach out of its brackets. Marks that turn the
 * writing round or cannot be seen are left out (the one that joins emoji stays); a name written from right to left is
 * kept to itself by a pair of marks of ours. It is cut between letters as people see them.
 */
export function plainName(name, length = 40) {
  const s = String(name ?? '').replace(/[\p{Cc}\u2028\u2029]+/gu, ' ').replace(/[\u061C\u180E\u200B\u200C\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, '')
    .replace(/(\p{M}{3})\p{M}+/gu, '$1').replace(/\s+/g, ' ').trim().replaceAll('「', '｢').replaceAll('」', '｣');
  let cut = '';
  for (const { segment } of letters.segment(s)) { if (cut.length + segment.length > length) { cut += '…'; break; } cut += segment; }
  const safe = cut.replace(/[\\*_~`|<>@[\]:]/g, '\\$&');
  return RIGHT_TO_LEFT.test(safe) ? `\u2068${safe}\u2069` : safe;
}

const KIND = { category: '카테고리', channel: '채널', role: '역할', everyone: '모든 멤버의 권한', channelOrder: '채널 순서', roleOrder: '역할 순서' };
const RANK = Object.keys(KIND);
const OPS = { made: '만듦', changed: '바꿈', archived: '보관', deleted: '지움' };

/** Collects while the apply runs; every method takes note of something that has really happened. */
export function createApplyRecord() {
  /** One thing is there once, however many steps it took. */
  const items = new Map(), ordered = new Set(), failures = [];
  const note = (op, kind, id, name, { was, fields = [] } = {}) => {
    const key = `${kind === 'role' ? 'role' : 'channel'}/${id}`, had = items.get(key);
    if (had?.op === 'made') return; // whatever comes after making it belongs to that
    items.set(key, { op: op === 'changed' && had ? had.op : op, kind, id, name, was: had?.was ?? was, fields: new Set([...(had?.fields ?? []), ...fields]) });
  };
  return {
    made: (kind, id, name) => note('made', kind, id, name),
    deleted: (kind, id, name) => note('deleted', kind, id, name),
    archived: (id, name, more) => note('archived', 'channel', id, name, more),
    /** `was`: its name before; `fields`: what was changed, by the names of discord.js. */
    changed: (kind, id, name, more) => note('changed', kind, id, name, more),
    everyone: () => note('changed', 'everyone', 'everyone', null),
    /** @param {'channel'|'role'} kind */
    ordered: (kind) => ordered.add(`${kind}Order`),
    /** @param {{ kind: string, id?: string, name?: string, why: string, fields?: string[] }} what */
    failed: (what) => failures.push(what),

    /**
     * The entry, or null when nothing was changed: the channel is a record of changes.
     * `names` false: somebody can read along who is no administrator, so only numbers are written, and who applied.
     * `nameOf`: what something is called in Discord now.
     * @param {{ who?: string | null, names: boolean, stopped?: boolean, nameOf?: (kind: string, id?: string) => string | undefined, now?: Date }} end
     */
    entry({ who, names, stopped = false, nameOf = () => undefined, now = new Date() }) {
      const all = [...items.values()].map((x, i) => ({ ...x, i })).sort((a, b) => RANK.indexOf(a.kind) - RANK.indexOf(b.kind) || a.i - b.i);
      if (!all.length && !ordered.size) return null;
      const order = [...ordered].sort((a, b) => RANK.indexOf(a) - RANK.indexOf(b));
      return {
        title: stopped ? '서버에 적용하다 중간에 멈춤' : '서버에 적용함',
        description: names ? withNames() : inNumbers(), color: stopped || failures.length ? 0xfaa81a : 0x949ba4, timestamp: now.toISOString(),
      };

      function inNumbers() {
        const lines = Object.entries(OPS).flatMap(([op, word]) => {
          const mine = all.filter((x) => x.op === op), counts = RANK.map((k) => [k, mine.filter((x) => x.kind === k).length]).filter(([, n]) => n);
          return counts.length ? [`${counts.map(([k, n]) => (k === 'everyone' ? KIND[k] : `${KIND[k]} ${n}개`)).join(', ')} ${word}`] : [];
        });
        return [...(who ? [`**적용한 사람** ${plainName(who)}`, ''] : []), ...lines, ...order.map((k) => `${KIND[k]} 바꿈`), ...(failures.length ? [`${failures.length}개는 하지 못함`] : []), '', '채널과 역할의 이름은 관리자만 이 채널을 볼 수 있을 때 적습니다.'].join('\n');
      }

      /** Shorter names first, then fewer of them, until it fits: the end, what was not done, is never cut off. */
      function withNames() {
        for (const many of [10, 5, 2]) for (const length of [40, 24, 12]) { const s = written(many, length); if (s.length <= 3800) return s; }
        return written(1, 8);
      }
      function written(many, length) {
        const called = (kind, name) => (['channel', 'category', 'role'].includes(kind) ? `${KIND[kind]} 「${plainName(name || '이름 모름', length)}」` : KIND[kind]);
        const what = (fields) => { const w = [...new Set([...(fields ?? [])].map((f) => FIELDS[f] ?? '설정'))]; return w.length ? ` (${w.join(', ')})` : ''; };
        const one = (x) => {
          const name = (x.op !== 'deleted' && nameOf(x.kind, x.id)) || x.name;
          const renamed = x.op === 'changed' && x.was && x.was !== name ? `${KIND[x.kind]} 「${plainName(x.was, length)}」 → 「${plainName(name, length)}」` : called(x.kind, name);
          return `${renamed}${x.op === 'changed' ? what(x.fields) : ''}`;
        };
        const line = (label, list, between) => (list.length ? `**${label} ${list.length}개**\n${list.slice(0, many).join(between)}${list.length > many ? `${between === '\n' ? '\n' : ' '}외 ${list.length - many}개` : ''}` : null);
        return [
          who ? `**적용한 사람** ${plainName(who, length)}` : null,
          ...Object.entries(OPS).map(([op, word]) => line(word, all.filter((x) => x.op === op).map(one), ', ')),
          order.length ? `**순서 바꿈**\n${order.map((k) => KIND[k].split(' ')[0]).join(', ')}` : null,
          line('하지 못함', failures.map((f) => `${called(f.kind, nameOf(f.kind, f.id) || f.name)}${what(f.fields)}: ${f.why}`), '\n'),
        ].filter(Boolean).join('\n\n');
      }
    },
  };
}
