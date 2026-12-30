import { acting, doing, handsFor, sureOf } from '../acting.mjs';
import { refusal } from '../errors.mjs';
import { No, makeEmoji, makeEmojis, makeSounds, makeStickers, removeEmoji } from '../manage.mjs';
import { quoted } from '../quote.mjs';
import { emojiList } from '../reads.mjs';
import { group } from './declare.mjs';
import { DONE, all, either, flag, id, link, list, number, obj, one, opt, orNull, said, server, some, text } from './shapes.mjs';

const emoji = id('이모지 번호');
const file = (about) => link(about, { example: 'https://example.com/file.png' });
const ITEMS = {
  emoji: { name: text(32, '이름. 영문, 숫자, 밑줄', { min: 2, pattern: '^[A-Za-z0-9_]+$', like: '2~32자의 영문, 숫자, 밑줄', example: 'hello' }), file: text(400_000, '그림의 https 주소, 또는 data:image/…;base64 글. 256KB까지', { pattern: '^(https://|data:image/(png|jpeg|gif|webp);base64,)', like: 'https:// 주소, 또는 data:image/…;base64,… 글', example: 'https://example.com/file.png' }) },
  sticker: { name: text(30, '이름', { min: 2, example: '안녕' }), description: opt(text(100, '설명')), tags: opt(list(text(50), 20, '찾을 때 쓰는 말')), file: file('그림의 https 주소') },
  sound: { name: text(32, '이름', { min: 2, example: '딩동' }), volume: number(0, 1, '소리 크기', { default: 1 }), emoji: opt(text(100, '함께 보일 이모지')), file: file('소리의 https 주소') },
};
const MOST_PICTURE = 256 * 1024; // Discord's own limit for an emoji
const isWhole = (file) => { const data = file.slice(file.indexOf(',') + 1), size = data.length / 4 * 3 - (/=*$/.exec(data)[0].length); return /^[A-Za-z0-9+/]+={0,2}$/.test(data) && data.length % 4 === 0 && size > 0 && size <= MOST_PICTURE; };
const isData = (item) => item.kind === 'emoji' && item.file.startsWith('data:');
const MAKE = { emoji: makeEmojis, sticker: makeStickers, sound: makeSounds };
/** Why one was not put in, in our words; what Discord says of it stands behind. */
const refused = (error) => error.isRateLimit || (error.response?.status >= 400 && error.response.status < 500), notFetched = (error) => /^파일을 가져오지/.test(error.message);
/** Is it sure that Discord has not taken it? */
const notIn = (error) => error instanceof No || refused(error) || notFetched(error);
function whyNot(error, handed) {
  if (error instanceof No) return error.body.error;
  const said = error.response?.data?.message;
  if (refused(error)) return `디스코드가 받지 않았습니다${typeof said === 'string' ? `: ${quoted(said, 200)}` : '.'}`;
  if (notFetched(error)) return error.message;
  handed.report?.(error, { feature: 'emoji.add' });
  return '디스코드가 답하지 않아서 들어갔는지 알 수 없습니다. emoji.list로 먼저 확인하세요.';
}
/** One after the other; what fails is named and does not stop the rest, as in the web. */
const add = doing(async ({ server: at, items }, handed) => {
  const broken = items.findIndex((x) => isData(x) && !isWhole(x.file));
  if (broken >= 0) throw refusal('E_BAD_PARAMS', { details: { problems: [{ path: `items[${broken}].file`, message: '그림을 읽을 수 없거나 256KB보다 큽니다.' }] } });
  const hands = await handsFor({ server: at }, handed), steps = [];
  for (const item of items) {
    if (isData(item)) { const go = await makeEmoji(hands, { name: item.name, image: () => item.file }); steps.push([item, async () => ({ name: item.name, made: await go() })]); } else {
      const { file: url, ...rest } = item, go = await MAKE[item.kind](hands, [{ ...rest, url }]);
      steps.push([item, async () => (await go()).each[0]]);
    }
  }
  return async () => {
    const added = [], failed = []; let used = 0, shut = false;
    for (const [{ kind, name }, go] of steps) {
      // The next one would be refused as well, and too many of these shut the bot out everywhere.
      if (shut) { failed.push({ kind, name, why: '앞의 것에서 디스코드가 더 받지 않아서 시작하지 않았습니다.' }); continue; }
      let one; try { one = await go(); if (one.made !== undefined) sureOf({ id: one.made?.id ?? one.made?.sound_id }); } catch (e) { one = { why: e }; }
      const why = one.why ?? (one.error && new No(400, { error: one.error }));
      if (!why) added.push({ kind, id: one.made.id ?? one.made.sound_id, name: String(one.made.name ?? name).slice(0, 100) }); else failed.push({ kind, name, why: whyNot(why, handed) });
      if (!why || !notIn(why)) used += 1;
      shut = !!why && (why.isRateLimit || [401, 403].includes(why.response?.status));
    }
    handed.grant?.settle?.({ change: used });
    return { added, failed };
  };
}, (made) => made);

export default group('emoji', '이모지', [
  { name: 'emoji.list', about: '이모지 목록', run: emojiList, kind: 'read', alone: true, params: { server }, gives: some('emojis', obj({ emoji, name: said(100, '이름'), url: link('그림'), animated: flag('움직이는지'), available: flag('지금 쓸 수 있는지'), creator: orNull(id('올린 사람. 모르면 null')) }), 1000, '이모지'), web: ['GET /api/guilds/:guildId/emojis'] },
  {
    name: 'emoji.add', about: '이모지·스티커·소리 넣기', kind: 'write', alone: true, params: { server, items: list(either('kind', ITEMS), 50, '넣을 것', { min: 1 }) },
    gives: { added: all(obj({ kind: one(Object.keys(ITEMS), '종류'), id: orNull(id('번호. 모르면 null')), name: said(100, '이름') }), 50, '넣은 것'), failed: all(obj({ kind: one(Object.keys(ITEMS), '종류'), name: said(100, '이름'), why: text(400, '까닭') }), 50, '넣지 못한 것') }, ...add,
    web: ['POST /api/guilds/:guildId/emojis', 'POST /api/guilds/:guildId/emojis/batch', 'POST /api/guilds/:guildId/stickers/batch', 'POST /api/guilds/:guildId/soundboard/batch'],
  },
  { name: 'emoji.remove', about: '이모지 지우기', kind: 'risky', alone: true, params: { server, emoji }, errors: ['E_NOT_FOUND'], gives: DONE, web: ['DELETE /api/guilds/:guildId/emojis/:emojiId'], ...acting(removeEmoji) },
]);
