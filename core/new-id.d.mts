/** The server only makes what carries one of its prefixes for "new": c- for channels, role- for roles (server-utils/shared/utils.mjs). */
export declare function newId(prefix?: 'c' | 'r', now?: number): string;
