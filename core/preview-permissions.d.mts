import type { Channel, Role } from "./types.d.ts";
/**
 * May somebody with this one role do that in this channel? As Discord decides it: what @everyone and the role may do
 * on the server, then the channel's row for @everyone, then its row for the role. Without a role it is the owner.
 */
export declare function mayInChannel(channel: Channel | undefined, role: Role | null, roles: Role[], perm: string): boolean;
