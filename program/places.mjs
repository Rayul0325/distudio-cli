/**
 * Where a call goes when there are two places: distudio.xyz (remote.mjs) and one's own bot (alone/place.mjs). A server
 * belongs to one of them: the bot has those that a person has switched on for it, and all the others are asked of the
 * site. One that was the bot's once stays so, also while it is off or the bot is gone: what is refused there must not go
 * to the site instead, until a person hands it over (`distudio allow --server … --site`). Without all that everything
 * goes to the site, as ever.
 */
import { FEATURE_NEEDS } from '../core/features/needs.mjs';
import { holdsToken } from './alone/own-bot.mjs';
import { SAY } from './alone/say.mjs';

const without = (answer, kept) => (!Object.keys(kept).length ? answer : { ...answer, servers: answer.servers.filter((s) => !Object.hasOwn(kept, s.id)) });
/** Both answers of server.list as one. What is not known on one side is said; only when both say no is it a no. `kept`: those of one's own bot */
function together(mine, sites, kept) {
  if (mine.reason && sites.reason) throw mine.reason;
  const none = { servers: [], more: false, unknown: 1 }, a = mine.value ?? none, b = without(sites.value ?? none, kept), all = [...a.servers, ...b.servers];
  return { servers: all.slice(0, 200), more: a.more || b.more || all.length > 200, unknown: a.unknown + b.unknown };
}

/**
 * @param {{ site: import('./way.mjs').Place, own: ReturnType<typeof import('./alone/place.mjs').ownBotPlace>, connection: { where: () => Promise<{ by: string | null }> }, ownBot: ReturnType<typeof import('./alone/own-bot.mjs').ownBotOf> }} from
 * @returns {import('./way.mjs').Place & { alone: () => Promise<boolean> }}
 */
export function placesOf({ site, own, connection, ownBot }) {
  /** Only with a bot of one's own, and without the site? */
  const alone = async () => !!(await ownBot.where()) && !(await connection.where()).by;
  return {
    alone,
    async run(feature, params, about) {
      // A token of a bot is for Discord alone: wherever this goes, it does not go along.
      if (holdsToken(JSON.stringify([params, about.meta]))) throw SAY.tokenInValues();
      const { each, open } = FEATURE_NEEDS[feature.name] ?? {}, bot = await ownBot.where(), kept = open ? {} : await ownBot.servers(bot?.id ?? null), its = !each && Object.hasOwn(kept, String(params.server));
      if (!bot) { if (its) throw SAY.stillOwn(params.server); const answer = await site.run(feature, params, about); return each ? without(answer, kept) : answer; }
      if (!(await connection.where()).by) return own.run(feature, params, about);
      if (each) { const [a, b] = await Promise.allSettled([own.run(feature, params, about), site.run(feature, params, about)]); return together(/** @type {any} */ (a), /** @type {any} */ (b), kept); }
      return its ? own.run(feature, params, about) : site.run(feature, params, about);
    },
  };
}
