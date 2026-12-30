import { cut, discordChannelName, MAX_NAME } from "./channel-name.mjs";
import { sortChannelsLikeDiscord } from "./sort.mjs";

/* i18n-data: every string below is a decorative symbol written into real channel names */
export const AROUND_STYLES = [
  { pre: "[ㆍ", suf: "ㆍ]" }, // i18n-data: decorative symbols written into real channel names
  { pre: "✨ㆍ", suf: "ㆍ✨" }, // i18n-data: decorative symbols written into real channel names
  { pre: "——ㆍ", suf: "ㆍ——" }, // i18n-data: decorative symbols written into real channel names
  { pre: "【ㆍ", suf: "ㆍ】" }, // i18n-data: decorative symbols written into real channel names
  { pre: "『ㆍ", suf: "ㆍ』" }, // i18n-data: decorative symbols written into real channel names
  { pre: "│ㆍ", suf: "" }, // i18n-data: decorative symbols written into real channel names
  { pre: "・", suf: "" },
  { pre: "・┈・﹕[ㆍ", suf: "ㆍ]﹕・┈・" }, // i18n-data: decorative symbols written into real channel names
];
export const TREE_STYLES = [
  { top: "┏ㆍ", mid: "┃ㆍ", bot: "┗ㆍ" }, // i18n-data: decorative symbols written into real channel names
  { top: "┏ㆍ", mid: "┣ㆍ", bot: "┗ㆍ" }, // i18n-data: decorative symbols written into real channel names
  { top: "╭ㆍ", mid: "├ㆍ", bot: "╰ㆍ" }, // i18n-data: decorative symbols written into real channel names
  { top: "╔ㆍ", mid: "╠ㆍ", bot: "╚ㆍ" }, // i18n-data: decorative symbols written into real channel names
  { top: "│ㆍ", mid: "│ㆍ", bot: "│ㆍ" }, // i18n-data: decorative symbols written into real channel names
  { top: "╻ㆍ", mid: "┆ㆍ", bot: "╹ㆍ" }, // i18n-data: decorative symbols written into real channel names
  { top: "↱ㆍ", mid: "│ㆍ", bot: "↳ㆍ" }, // i18n-data: decorative symbols written into real channel names
];

const NO_MARKS = { pre: [], suf: [] };

/** Lines drawn by hand or by another tool (├・, ┌, ╰─), with the dot or bar that follows them. Emoji and dots alone stay. */
const DRAWN = String.raw`[\u2500-\u257F↱↳↰↲]+[\sㆍ・·|｜-]*`; // i18n-data: decorative symbols found in real channel names
const DRAWN_START = new RegExp(`^${DRAWN}`, "u");
const DRAWN_END = /[\sㆍ・·|｜-]*[\u2500-\u257F]+$/u; // i18n-data: decorative symbols found in real channel names
/** A channel that is itself only a line has no name to dress or undress. */
export const isLine = (name) => !/[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(name.replaceAll("ㆍ", "")); // i18n-data: decorative dot, not UI text

/** All symbols that are known, the longest first; worked out once for each `extra` and not for each name. */
const known = new WeakMap();
function marksWith(extra) {
  const longestFirst = (a) => [...new Set(a.map((x) => x.trim()).filter(Boolean))].sort((x, y) => y.length - x.length);
  if (!known.has(extra)) known.set(extra, { pre: longestFirst([...AROUND_STYLES.map((s) => s.pre), ...TREE_STYLES.flatMap((s) => [s.top, s.mid, s.bot]), ...extra.pre]), suf: longestFirst([...AROUND_STYLES.map((s) => s.suf), ...extra.suf]) });
  return known.get(extra);
}

/** The name without its decoration, however many times it was put on. */
export function plainName(name, extra = NO_MARKS) {
  const { pre, suf } = marksWith(extra);
  let out = name.trim();
  if (isLine(out)) return out;
  for (let again = true; again; ) {
    again = false;
    const p = pre.find((x) => out.startsWith(x) && out.length > x.length);
    if (p) { out = out.slice(p.length).trimStart(); again = true; }
    const s = suf.find((x) => out.endsWith(x) && out.length > x.length);
    if (s) { out = out.slice(0, -s.length).trimEnd(); again = true; }
    const drawn = out.replace(DRAWN_START, "").replace(DRAWN_END, "");
    if (drawn !== out && !isLine(drawn)) { out = drawn; again = true; }
  }
  return out;
}

const dress = (c, pre, suf, extra) => {
  const inner = cut(plainName(c.name, extra), Math.max(1, MAX_NAME - pre.length - suf.length));
  return c.type === "category" || c.type === "voice" || c.type === "stage" ? `${pre}${inner}${suf}` : `${pre.replace(/\s/g, "")}${inner}${suf.replace(/\s/g, "")}`;
};

export function aroundNames(channels, ids, style, extra) {
  return changed(channels.filter((c) => c.type === "category" && ids.has(c.id)).map((c) => [c, dress(c, style.pre, style.suf, extra)]));
}

export function treeNames(channels, ids, tree, extra) {
  return changed([...ids].flatMap((id) => {
    const inside = sortChannelsLikeDiscord(channels.filter((c) => c.parentId === id && !isLine(c.name)));
    return inside.map((c, i) => [c, dress(c, i === inside.length - 1 ? tree.bot : i === 0 ? tree.top : tree.mid, "", extra)]);
  }));
}

export function plainNames(channels, pick, extra) {
  return changed(channels.filter(pick).map((c) => [c, plainName(c.name, extra)]));
}

const changed = (pairs) => new Map(pairs.filter(([c, name]) => name !== c.name).map(([c, name]) => [c.id, name]));

export const rename = (channels, names) =>
  channels.map((c) => (names.has(c.id) ? { ...c, name: names.get(c.id), originalName: undefined } : c));

export const SEPARATOR_MAX = 40;
/** A channel that is only a line: everybody sees it, nobody writes in it. */
export function separatorChannel(symbol, times, channels, now = Date.now()) {
  const name = discordChannelName(symbol.repeat(Math.min(SEPARATOR_MAX, Math.max(1, Math.floor(times) || 1))), "text");
  return {
    id: `c-${now}`, // it was "sep-", which the server does not know as a new channel: the line never reached Discord
    name,
    type: "text",
    position: Math.max(-1, ...channels.filter((c) => !c.parentId).map((c) => c.position)) + 1,
    permissionOverwrites: [{ id: "everyone", type: "role", allow: [], deny: ["SEND_MESSAGES", "CREATE_PUBLIC_THREADS", "CREATE_PRIVATE_THREADS", "SEND_MESSAGES_IN_THREADS"] }],
  };
}
