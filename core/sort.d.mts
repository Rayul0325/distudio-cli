import type { SortLocale } from './ports.d.ts';
/** Hands in the language for calls that name none. It is asked each time; without one it is Korean. */
export declare function sortIn(ask: () => SortLocale): void;
/** Compare two strings using the user's current locale. */
export declare function compareByName(a: string, b: string, locale?: string): number;
export declare function channelTypeGroup(type: string): number;
/**
 * Sort channels within one category (or orphan group) the way Discord client does.
 * Mutates input order? No — returns a new array.
 */
export declare function sortChannelsLikeDiscord<T extends {
    type: string;
    position?: number;
    id: string;
    name?: string;
}>(channels: T[], locale?: string): T[];
/**
 * Sort categories by position. Categories don't follow the type-group rule.
 */
export declare function sortCategoriesByPosition<T extends {
    position?: number;
    id: string;
    name?: string;
}>(categories: T[], locale?: string): T[];
/**
 * Validate a proposed (type, position) move would not violate Discord's
 * type-group rule inside a category. Returns true if voice would end up above
 * non-voice (a violation).
 */
export declare function wouldViolateTypeGroup(draggedType: string, targetType: string, dropPosition: 'before' | 'after' | 'inside'): boolean;
