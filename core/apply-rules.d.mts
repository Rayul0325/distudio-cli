import type { Channel, PermissionsContext, Role } from "./types.d.ts";
import type { Risk } from "./danger.mjs";
import { type Design, type DesignDiff, type ItemDiff } from "./editor-model.mjs";
/**
 * What of a design will not be applied, and why, said before anything is sent. The server decides by the same
 * functions (utils/standing.mjs, server-utils/routes/guilds-sync.mjs); this only spares people the surprise.
 */
export interface Refusal {
    /** Picks the words: editor:apply.why.<code>, as in the result. */
    code: string;
    /** Nothing of this item is applied; otherwise only a part is left out. */
    whole: boolean;
    /** Permissions that are left out. */
    lacks?: string[];
}
export interface Refusals {
    channels: Map<string, Refusal>;
    roles: Map<string, Refusal>;
    channelOrder: Refusal | null;
    roleOrder: Refusal | null;
}
export declare const NOTHING_REFUSED: Refusals;
export declare function refusedChanges(diff: DesignDiff, base: Design, now: Design, may: PermissionsContext | null): Refusals;
/** Is nothing of this item applied? A channel whose bot is new or changed still gets that. */
export declare function isLeftOut(d: ItemDiff<Channel, string> | ItemDiff<Role, string>, own: Refusal | undefined, order: Refusal | null): boolean;
/** What an apply does to people who are there now, without what will be refused anyway. */
export declare function risksAhead(base: Design, now: Design, deleteToo: boolean, may: PermissionsContext | null): Risk[];
