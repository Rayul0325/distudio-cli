import { isArchiveName } from "./archive-name.mjs";

export const MAX_NAME = 100;
const ONE_WORD = ["text", "announcement", "forum", "media"];

/**
 * A channel name as Discord will store it. Only text-like channels are changed: no capitals, no spaces and
 * none of the ASCII signs it drops. Emoji and every script stay (they used to be deleted here as "not allowed",
 * so touching the name of "🎉ㆍ공지" or "お知らせ" ruined it).
 */
export function discordChannelName(raw, type, space = "-") {
  if (!ONE_WORD.includes(type)) return cut(raw.trim());
  return cut(raw.trim().toLowerCase().replace(/\s+/g, space).replace(/[!-,./:-@[-^`{-~]/g, ""));
}

/** At most 100 characters, without leaving half an emoji at the end. */
export function cut(name, max = MAX_NAME) {
  if (name.length <= max) return name;
  let out = "";
  for (const c of name) {
    if (out.length + c.length > max) break;
    out += c;
  }
  return out;
}

/** Without DIStudio's own category for removed channels: the server finds it by its name, so it is never renamed, replaced or offered as a target. */
export function withoutManagement(channels) {
  const ids = new Set(channels.filter((c) => c.type === "category" && isArchiveName(c.name)).map((c) => c.id));
  return ids.size === 0 ? channels : channels.filter((c) => !ids.has(c.id) && !(c.parentId && ids.has(c.parentId)));
}
