import type { Channel, Role, ServerTemplate } from "./types.d.ts";
import type { Risk } from "./danger.mjs";
import { type Design } from "./editor-model.mjs";
/** A template from storage, the hub or an old draft, with everything unusable left out; null when nothing is left. */
export declare function readTemplate(data: unknown): ServerTemplate | null;
/**
 * Something a template would like to be different about what is here already. It is never done by itself: people hold
 * this role, and this channel has a history. Each is a line of its own that is off until somebody turns it on.
 */
export interface Wish {
    key: string;
    what: "role" | "channel";
    id: string;
    name: string;
    about: "permissions" | "look" | "settings";
    /** Which fields differ, for the words. */
    fields: string[];
    /** For a role: what it would be able to do, and no longer be able to do. */
    gains: string[];
    loses: string[];
    /** Who hold it now, or would see it. */
    people: number | null;
    /** Set when people who are there get more by it. */
    risk: Risk | null;
    patch: Partial<Role> | Partial<Channel>;
}
export interface Fit {
    channels: Channel[];
    roles: Role[];
    kept: number;
    added: number;
    gone: number;
    rolesGone: number;
    /** Channels in which a row named nobody we know; what it forbade is forbidden to everyone. */
    closed: number;
    wishes: Wish[];
}
/**
 * The design after a template is put in place of the present one.
 * - A channel or role that is already here (the same one, or one of the same kind and name) stays exactly what it is,
 *   with its messages, its people, its permissions, colour and topic. Only the place of a channel among the others is
 *   the template's. What the template would like to be different about it is a wish.
 * - @everyone, the roles of bots, and what is too high to be touched (`fixed`) stay as they are, without a wish.
 */
export declare function fitTemplate(template: ServerTemplate, current: {
    channels: Channel[];
    roles: Role[];
}, stamp?: number | string, fixed?: ReadonlySet<string>): Fit;
/** Does what was turned on, and nothing else of what a template would like. */
export declare function takeWishes(design: Design, wishes: Wish[], keys: ReadonlySet<string>): Design;
/**
 * A template in the place of the design, wherever it comes from: a preset, the hub, the marketplace, one's own, a state
 * of the example server. There is no other way for one into a design. `wishes` are what it was not allowed to do.
 */
export declare function putTemplate(now: Design, template: Design, areaId: string | null, fixed?: ReadonlySet<string>, stamp?: number | string): Design & {
    left: number;
    closed: number;
    wishes: Wish[];
};
