import { CHANNEL_FIELDS, ROLE_FIELDS } from "./design-rules.mjs";
import { type Risk } from "./danger.mjs";
import type { Channel, PermissionOverwrite, PermissionsContext, Role } from "./types.d.ts";
import type { NewId } from "./ports.d.ts";
/**
 * What the editor does to a design, without any screen: move, delete, archive, compare, bring together with a
 * server that changed meanwhile, and make the order for Discord. Every function returns new lists and never
 * changes the ones it was given, so an undo step can simply keep the old ones.
 */
export interface Design {
    channels: Channel[];
    roles: Role[];
}
/** Where an archived channel came from, kept on the channel itself so that undo, drafts and snapshots carry it. */
export interface Archived {
    parentId?: string;
    parentName?: string;
    /** The one above it, or null at the top: that is where it goes back to. */
    afterId?: string | null;
    permissionOverwrites?: PermissionOverwrite[];
    /** The permissions of its category, for the case that the category goes too. */
    parentOverwrites?: PermissionOverwrite[];
    botFeatures?: Channel["botFeatures"];
}
export type EditorChannel = Channel & {
    archived?: Archived;
};
export declare const EVERYONE = "everyone";
/** Discord's own limits. */
export declare const LIMITS: {
    readonly channels: 500;
    readonly categories: 50;
    readonly perCategory: 50;
};
export declare const sameOverwrites: (a?: PermissionOverwrite[], b?: PermissionOverwrite[]) => boolean;
export declare const isPrivate: (c: Pick<Channel, "permissionOverwrites">) => boolean;
/** The "private channel" switch written the way Discord knows it: @everyone may not see the channel. */
export declare function withPrivacy(list: PermissionOverwrite[] | undefined, on: boolean): PermissionOverwrite[];
/**
 * The one order everything uses, the one Discord shows: channels without a category, then each category followed
 * by its channels, text above voice. Positions are numbered through it, a channel whose category is gone stands
 * outside, and the marks "private" and "same permissions as the category" say what the permissions say.
 */
export declare function arrange(all: Channel[]): Channel[];
export type Where = "before" | "after" | "inside";
/** Drops one or more channels, or one category, before, after or into something. The same list when nothing moves. */
export declare function moveChannels(list: Channel[], ids: string[], targetId: string, where: Where): Channel[];
/** One step up or down for the keyboard and the menu; from the edge of a category into the next one. */
export declare function stepChannel(list: Channel[], id: string, step: -1 | 1, closed?: (id: string) => boolean): Channel[];
/** Changes several channels at once, one after the other; the order and the marks are not worked out again (`arrange`). */
export declare function changeChannels(list: Channel[], ids: string[], updatesOf: (before: Channel) => Partial<Channel>): Channel[];
export declare function updateChannel(list: Channel[], id: string, updates: Partial<Channel>): Channel[];
/** Channels of a deleted category stay and stand outside, as in Discord. */
export declare const removeChannels: (list: Channel[], ids: string[]) => Channel[];
/**
 * Moves channels into the archive, hidden from everyone, and remembers what they were. A category itself goes. Discord
 * allows 50 channels in a category: `left` are those that found no room and are taken out of the design instead.
 */
export declare function archiveChannels(list: Channel[], ids: string[], areaId: string): {
    channels: Channel[];
    left: string[];
};
/** Back to where they were. A category that is gone is made again; without a memory the channel stays hidden. */
export declare function restoreChannels(list: Channel[], ids: string[], fallbackCategory: string, makeId?: NewId): {
    channels: Channel[];
    unknown: number;
    full: number;
};
/** Why there is no room for one more, or null. */
export declare function noRoom(list: Channel[], type: string, parentId?: string | null, more?: number): keyof typeof LIMITS | null;
/**
 * Everything that comes from outside goes through here before it is a design: what our server read from Discord, drafts
 * and saved states (also those of older versions), templates, products, files. @everyone comes under many names, the id
 * of the server above all; here it is always "everyone". A row left under another name would be a row for nobody, and
 * the private channel it closes would stand open. No id is there twice, and what is not what it should be is left out.
 */
export declare function cleanDesign(raw: unknown, guildId?: string): Design;
export declare const fromServer: (channels: Channel[], roles: Role[], guildId: string) => Design;
/**
 * A saved state in the place of the present design, `server` being what stands in Discord. The role of a bot comes and goes with its bot: one that has left
 * cannot be made again (it would become a plain role of that name), one that came since stays.
 */
export declare function openSaved(now: Design, given: Design, areaId: string | null, made?: Record<string, string>, server?: Design): Design;
/**
 * Another design in the place of this one (a template, a saved state of another server). What only this server can
 * have stays: @everyone with its permissions, for they reach everybody in every channel, the roles of bots, and the
 * archive, where the old channels go when there is one. A channel that is also in the new design is not an old one.
 * The archive holds 50; `left` could not go there and is simply gone from the design.
 */
export declare function replaceDesign(now: Design, next: Design, areaId: string | null, fixed?: ReadonlySet<string>): Design & {
    left: number;
};
/** New ids for everything, so that a design can stand beside the one it came from. */
export declare function withNewIds(design: Design, makeId?: NewId): Design;
/** @everyone: "everyone" in drafts, "r-everyone" in new templates, the server's own id in a real one. The name is taken by Discord. */
export declare const isEveryone: (role: Pick<Role, "id" | "name">) => boolean;
/** Highest first, @everyone last. */
export declare const rolesInOrder: (roles: Role[]) => Role[];
/** Numbers that say the same as the order of the list, @everyone 0. */
export declare const renumberRoles: (ordered: Role[]) => Role[];
export type Lock = "managed" | "aboveMe" | "aboveBot" | "iMayNot" | "botMayNot";
/**
 * Which roles of a list (highest first) cannot be edited, and why. The rule is the server's (core/standing.mjs), but
 * places are read from the list and not from the position numbers: those move as soon as a role is added in the
 * editor, and the server's answer does not.
 */
export declare function roleLocks(ordered: Role[], may: PermissionsContext | null): Map<string, Lock>;
/** Why a permission cannot be given: I do not have it, or the bot does not. */
export declare const cannotGive: (permission: string, may: PermissionsContext | null) => "me" | "bot" | null;
export type ChannelField = keyof typeof CHANNEL_FIELDS | "parentId" | "order" | "botFeatures";
export type RoleField = keyof typeof ROLE_FIELDS | "order";
/** `kept`: taken out of the design, but only into DIStudio's own category; nothing about the channel itself was changed. */
export interface ItemDiff<T, F> {
    kind: "added" | "removed" | "changed";
    before?: T;
    after?: T;
    fields: F[];
    kept?: boolean;
}
export interface DesignDiff {
    channels: ItemDiff<Channel, ChannelField>[];
    roles: ItemDiff<Role, RoleField>[];
    /** Everything together: this is the number on the screen. */
    count: number;
}
export declare function diffDesign(base: Design, given: Design, touched?: ReadonlySet<string>): DesignDiff;
/** Highest first, without @everyone. */
export declare const roleOrder: (roles: Role[]) => string[];
/** What this would delete and make again under the same name: the messages of a channel, or who has a role, would be gone. */
export declare const lostByRemaking: (diff: DesignDiff) => string[];
/**
 * Channels that would go while one like them comes, in the same category with the same settings: perhaps only the name
 * was changed in Discord since a state was saved. Nobody can know, so it is asked.
 */
export declare function perhapsRenamed(diff: DesignDiff): {
    gone: string;
    fresh: string;
}[];
/** What an apply would do to people who are there now (utils/danger.mjs), as far as the editor can count: role by role. */
export declare function risksOfApply(base: Design, now: Design, deleteToo: boolean): Risk[];
/**
 * `mine` was made from `base`, and the server is now `theirs`. Field by field: what I changed stays mine, everything
 * else is the server's. What was made there meanwhile appears here, what was deleted there is gone here too.
 */
export declare function rebase(base: Design, mine: Design, theirs: Design, moved?: {
    channels: Set<string>;
    roles: Set<string>;
}): Design;
type Sent<T> = Partial<T> & {
    was?: Partial<T>;
    moved?: true;
};
export interface SyncOrder {
    channels: Sent<Channel>[];
    roles: Sent<Role>[];
    relative: true;
    /** Every id the editor had read. When there are others now, somebody was faster, and nothing is made. */
    seen: string[];
    skipUnchanged: boolean;
    deleteChannelIds: string[];
    deleteRoleIds: string[];
}
/**
 * What the server is asked to do. Whatever Discord does not know yet gets an id the server recognises as new, whatever
 * it was called here (a copy, a template, a separator). In "changed" mode an existing channel carries only what
 * changed. `was` says what the editor had read there: the server writes a thing only while it is still so, and `moved`
 * marks what has to change its place, so that nobody's work of the last moment is written over.
 */
export declare function syncOrder(base: Design, given: Design, mode: "changed" | "all", deleteToo: boolean, makeId?: NewId): {
    order: SyncOrder;
    sentAs: Map<string, string>;
};
/** The same design with the ids Discord gave to what was made. */
export declare function withIds(design: Design, made: Record<string, string>): Design;
/**
 * Nobody said what was made (the connection was lost, or a saved state is older): what is new on the server and looks
 * like mine is mine. Of several with one name the one in the same category with the same permissions is meant, then the
 * one with the same permissions: a private channel must not be taken for an open one of the same name. A topic tells
 * them apart where a move in Discord has given both the permissions of their new category.
 */
export declare function guessMade(base: Design, now: Design, theirs: Design): Record<string, string>;
/** What an apply left undone. `order`, `roleOrder`: the places, which belong to no single channel or role. */
export interface Undone {
    failed: Set<string>;
    made: Record<string, string>;
    order: boolean;
    roleOrder: boolean;
}
/**
 * After applying: the server as it is now, and only what did not get through still stands here as something to apply:
 * failed changes, failed deletions, places that were not taken. It is laid over what is there now, field by field, so
 * that what somebody else changed meanwhile in the same channel stays.
 */
export declare function afterApply(was: Design, now: Design, fresh: Design, { failed, made, order, roleOrder }: Undone): Design;
/**
 * The rows of a template, for the roles it will have here. A row for a role nobody knows must not simply be dropped: if it
 * closed the channel, the channel would stand open. What it forbade is then forbidden to everyone, and `closed` says so.
 * Rows for single people belong to the server the template came from.
 */
export declare function rowsOf(list: any[], roleHere: (name: string) => string | undefined): {
    rows: PermissionOverwrite[];
    closed: boolean;
};
/** The names under which @everyone goes in a template; `guildId` is the server it came from. */
export declare const everyoneNames: (data: any) => Set<string>;
/** What a template from the marketplace or an old file holds: ids may be missing, and names stand in for them. */
export declare function fromTemplate(raw: any, makeId?: NewId): Design & {
    closed: number;
};
export {};
