// Locale-aware sorting helpers — mirror Discord client behavior.
//
// Discord uses Intl.Collator(currentLocale) for member/emoji/sticker lists
// so Korean users see 가-나-다 first, Japanese users see 50音 order, etc.
// We must match that or the same server looks differently ordered to users
// in different language modes.

let language = () => undefined;
/** Hands in the language for calls that name none. It is asked each time; without one it is Korean. */
export function sortIn(ask) {
  language = ask;
}

/** Collator cache by locale — Intl.Collator instantiation is non-trivial. */
const collatorCache = new Map();

function getCollator(locale) {
  const lng = locale || language() || 'ko';
  const cached = collatorCache.get(lng);
  if (cached) return cached;
  // numeric: '2' < '10', sensitivity: 'base' = ignore case+accent
  const c = new Intl.Collator(lng, { numeric: true, sensitivity: 'base', caseFirst: 'lower' });
  collatorCache.set(lng, c);
  return c;
}

/** Compare two strings using the user's current locale. */
export function compareByName(a, b, locale) {
  return getCollator(locale).compare(a || '', b || '');
}

/**
 * Discord's channel-list ordering rule (client-side enforced):
 *   1. Categories form an outer container
 *   2. Inside a category, channels group by type:
 *      [text, announcement, forum, media] → [voice, stage] (voice always last)
 *   3. Within the same group, sort by `position` (sparse OK), tiebreak by id
 *
 * If a user sets position [voice=0, text=1] Discord client rearranges to
 * [text, voice] at render time. Persisting voice-above-text confuses the user
 * because the server they apply to looks rearranged.
 */
const CHANNEL_TYPE_GROUP = {
  text: 0,
  announcement: 0,
  forum: 0,
  media: 0,
  voice: 1,
  stage: 1,
  category: -1, // categories handled separately
};

export function channelTypeGroup(type) {
  return CHANNEL_TYPE_GROUP[type] ?? 0;
}

/**
 * Sort channels within one category (or orphan group) the way Discord client does.
 * Mutates input order? No — returns a new array.
 */
export function sortChannelsLikeDiscord(
  channels,
  locale,
) {
  const collator = getCollator(locale);
  return [...channels].sort((a, b) => {
    const ga = channelTypeGroup(a.type);
    const gb = channelTypeGroup(b.type);
    if (ga !== gb) return ga - gb;
    const pa = a.position ?? 0;
    const pb = b.position ?? 0;
    if (pa !== pb) return pa - pb;
    // tiebreak: locale-aware name, then id
    const byName = collator.compare(a.name || '', b.name || '');
    if (byName !== 0) return byName;
    return a.id.localeCompare(b.id); // boundary: the language of the machine, as ever
  });
}

/**
 * Sort categories by position. Categories don't follow the type-group rule.
 */
export function sortCategoriesByPosition(
  categories,
  locale,
) {
  const collator = getCollator(locale);
  return [...categories].sort((a, b) => {
    const pa = a.position ?? 0;
    const pb = b.position ?? 0;
    if (pa !== pb) return pa - pb;
    const byName = collator.compare(a.name || '', b.name || '');
    if (byName !== 0) return byName;
    return a.id.localeCompare(b.id); // boundary: the language of the machine, as ever
  });
}

/**
 * Validate a proposed (type, position) move would not violate Discord's
 * type-group rule inside a category. Returns true if voice would end up above
 * non-voice (a violation).
 */
export function wouldViolateTypeGroup(
  draggedType,
  targetType,
  dropPosition,
) {
  if (dropPosition === 'inside') return false; // dropping into a category
  const dg = channelTypeGroup(draggedType);
  const tg = channelTypeGroup(targetType);
  if (dg === tg) return false;
  // dragging a voice/stage channel before a text/forum/announcement/media → violation
  if (dg > tg && dropPosition === 'before') return true;
  // dragging a text-group channel after a voice channel → violation
  if (dg < tg && dropPosition === 'after') return true;
  return false;
}
