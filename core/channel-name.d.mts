import type { ChannelType } from "./types.d.ts";
export declare const MAX_NAME = 100;
/**
 * A channel name as Discord will store it. Only text-like channels are changed: no capitals, no spaces and
 * none of the ASCII signs it drops. Emoji and every script stay (they used to be deleted here as "not allowed",
 * so touching the name of "🎉ㆍ공지" or "お知らせ" ruined it).
 */
export declare function discordChannelName(raw: string, type: ChannelType, space?: string): string;
/** At most 100 characters, without leaving half an emoji at the end. */
export declare function cut(name: string, max?: number): string;
/** Without DIStudio's own category for removed channels: the server finds it by its name, so it is never renamed, replaced or offered as a target. */
export declare function withoutManagement<T extends {
    id: string;
    name: string;
    type: string;
    parentId?: string | null;
}>(channels: T[]): T[];
