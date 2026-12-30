/**
 * What somebody else has written (a name out of Discord, the reason an AI gives), made fit to stand inside a sentence of
 * ours, in a message of Discord as well as on a web page. It comes back between 「 and 」 and cannot get out of them, call
 * anybody, link anywhere, begin a line, or hide something. Signs that Discord reads as markup are replaced by ones that
 * look alike and mean nothing, not escaped: a page would show the backslashes.
 */
import { withoutAddresses } from './hide.mjs';

const letters = new Intl.Segmenter('ko', { granularity: 'grapheme' });
const RIGHT_TO_LEFT = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC\u{10800}-\u{10FFF}\u{1E800}-\u{1EFFF}]/u;
/** Line ends, controls and every kind of space, also the blank of Braille. */
const SPACES = /[\p{Cc}\p{Z}\u2800]+/gu;
/** What cannot be seen, except what holds one emoji together. */
const UNSEEN = /(?!(?<=\p{ExtPict})\uFE0F|(?<=[\p{ExtPict}\p{EMod}\uFE0F])\u200D(?=\p{ExtPict}))[\p{Cf}\p{DI}\p{Co}\p{Cs}]/gu;
/** Marks that stand on nothing, that go round the letter, and the fourth of a pile. */
const MARKS = /(?<=^| )\p{M}+|\p{Me}|(?<=\p{M}{3})(?!\uFE0F)\p{M}/gu;
/** Corners like ours, and those of drawn boxes that look as if they closed one. */
const CORNERS = /[「」『』｢｣﹁﹂﹃﹄⌈⌉⌊⌋⌌⌍⌎⌏⌐⌙⌜⌝⌞⌟⎡⎤⎣⎦⎾⎿⏋⏌⸢⸣⸤⸥¬]/g, CLOSING = /[┐┑┒┓┘┙┚┛╗╛╜╝╮╯]/g;
const ALIKE = { '@': '＠', '*': '＊', _: '＿', '~': '～', '`': '｀', '|': '｜', '\\': '＼', '<': '＜', '>': '＞', '[': '［', ']': '］', ':': '：', '/': '／' };

/**
 * @param {unknown} text @param {number} [most]  letters inside of the quotation, the "…" of a cut not counted
 * @param {(text: string) => string} [hide]  takes out what nobody may read, like the secret of a connection: before the signs are changed, for afterwards nobody would know it again
 */
export function quoted(text, most = 40, hide = withoutAddresses) {
  // Nothing behind this can be shown any more, and a text may have millions of letters.
  // A line end in the middle of an address is a space from here on, so what is hidden goes first, and once more when signs nobody sees are gone.
  let s = hide(String(text ?? '').slice(0, Math.max(8000, Math.min(most, 1_000_000)))).normalize('NFC').replace(SPACES, ' ').replace(UNSEEN, '').trim().replace(MARKS, '').replace(/ +/g, ' ').trim();
  s = hide(s).replace(CORNERS, "'").replace(CLOSING, '+').replace(/[@*_~`|\\<>[\]:/]/g, (c) => ALIKE[c]).replace(/(?<=[\p{L}\p{N}])\.(?=[\p{L}\p{N}])/gu, '․');
  let cut = '';
  for (const { segment } of letters.segment(s)) { if (cut.length + segment.length > most) { cut += '…'; break; } cut += segment; }
  // Our own pair of marks keeps a text from right to left from turning round what stands beside it.
  return `「${RIGHT_TO_LEFT.test(cut) ? `\u2068${cut}\u2069` : cut || '이름 없음'}」`;
}
