import { EVERYONE } from "./editor-model.mjs";

/**
 * May somebody with this one role do that in this channel? As Discord decides it: what @everyone and the role may do
 * on the server, then the channel's row for @everyone, then its row for the role. Without a role it is the owner.
 */
export function mayInChannel(channel, role, roles, perm) {
  if (!role) return true;
  const everyone = roles.find((r) => r.id === EVERYONE || r.name === "@everyone");
  const general = new Set([...(everyone?.permissions ?? []), ...(role.permissions ?? [])]);
  if (general.has("ADMINISTRATOR")) return true;
  if (!channel) return general.has(perm);
  const check = (p) => {
    let yes = general.has(p);
    const isEveryone = role.id === everyone?.id;
    for (const id of isEveryone ? [EVERYONE] : [EVERYONE, role.id]) {
      const row = channel.permissionOverwrites?.find((o) => o.id === id || (id === EVERYONE && o.id === everyone?.id));
      // A template may leave out the half of a row in which there is nothing.
      if (row?.deny?.includes(p)) yes = false;
      if (row?.allow?.includes(p)) yes = true;
    }
    return yes;
  };
  // Who cannot see a channel can do nothing in it.
  return check("VIEW_CHANNEL") && check(perm);
}
