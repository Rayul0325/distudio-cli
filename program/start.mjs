/** The program as a process of its own. */
import { plainError } from '../core/errors.mjs';
import { main } from './command-line.mjs';
import { jsonOf } from './out.mjs';

/** @param {Pick<Parameters<typeof main>[0], 'vault' | 'alone'>} [more]  only for tests */
export async function start(more = {}) {
  // Whatever is made from here on is for this person only.
  if (process.platform !== 'win32') process.umask(0o077);
  // Programs that are started from here do not need to know the key or the token.
  const env = { ...process.env }; delete process.env.DISTUDIO_KEY; delete process.env.DISTUDIO_BOT_TOKEN;
  // What breaks where nobody waits for it: said without a word of it, for the words could hold the key.
  process.on('uncaughtException', () => { process.stderr.write(`${jsonOf({ ...plainError(null), details: { why: 'inside' } })}\n`, () => process.exit(1)); });
  // Standard error is for our errors, as JSON: what Node has to warn of is not said there.
  process.removeAllListeners('warning');
  for (const stream of [process.stdout, process.stderr]) stream.on('error', () => {}); // whoever read has gone

  const stops = [], until = (stop) => { if (!stops.length) for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { for (const f of stops) f(); }); stops.push(stop); };
  process.exitCode = await main({ args: process.argv.slice(2), env, io: process, until, ...more });
}
