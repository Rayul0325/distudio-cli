import type { Channel } from "./types.d.ts";
export interface Around {
    pre: string;
    suf: string;
}
export interface Tree {
    top: string;
    mid: string;
    bot: string;
}
export declare const AROUND_STYLES: readonly Around[];
export declare const TREE_STYLES: readonly Tree[];
/** Symbols the owner typed before. They are kept outside; without them only the ready-made ones are taken off. */
export interface Marks {
    pre: string[];
    suf: string[];
}
/** A channel that is itself only a line has no name to dress or undress. */
export declare const isLine: (name: string) => boolean;
/** The name without its decoration, however many times it was put on. */
export declare function plainName(name: string, extra?: Marks): string;
/** New names by channel id, only for those that change. */
export type Names = Map<string, string>;
export declare function aroundNames(channels: Channel[], ids: Set<string>, style: Around, extra?: Marks): Names;
export declare function treeNames(channels: Channel[], ids: Set<string>, tree: Tree, extra?: Marks): Names;
export declare function plainNames(channels: Channel[], pick: (c: Channel) => boolean, extra?: Marks): Names;
export declare const rename: (channels: Channel[], names: Names) => Channel[];
export declare const SEPARATOR_MAX = 40;
/** A channel that is only a line: everybody sees it, nobody writes in it. */
export declare function separatorChannel(symbol: string, times: number, channels: Channel[], now?: number): Channel;
