/**
 * What changes a server is judged by what is there, so of all programs that use this work folder one at a time changes a
 * server, from the judging to the end of the run (server-utils/ai/turns.mjs has it so for one process). An apply keeps the
 * turn to its end. It is a lock of the system, which goes with whoever held it.
 */

/** Who waits longer than this is told to come again, and has used up nothing. */
const PATIENCE = 4_000;

/** @param {{ folder: any, patience?: number }} from */
export function turnsOf({ folder, patience = PATIENCE }) {
  const nameOf = (server) => `server-${server}`, orNull = (e) => { if (e?.code === 'E_BUSY') return null; throw e; };
  return {
    /** @param {string} server @returns {Promise<(() => void) | null>}  null: somebody has it, and did not let go of it in time */
    take: (server) => folder.take(nameOf(server), patience).catch(orNull), tryTake: (server) => folder.take(nameOf(server), 0).catch(orNull),
    /** The turn of one call. */
    one() {
      let at = null;
      return {
        /** @param {string} server @param {() => void} free */ has(server, free) { at = { server, free }; }, held: (server) => at?.server === server,
        /** Somebody else sees to its end from now on. @param {string} server @returns {() => void} */
        handOver(server) { if (at?.server !== server) throw new Error('alone: no turn to hand over'); const { free } = at; at = { server: null, free: () => {} }; return free; },
        leave() { at?.free(); at = null; },
      };
    },
  };
}
