/** One message on each line, of a stream that anybody may have opened: nothing is held that grows without end. */
const NEWLINE = 10, RETURN = 13;

/**
 * @param {import('node:stream').Readable} input
 * @param {{ most: number, room?: { held: number, most: number }, whole?: number, line: (bytes: Buffer) => void, long: (byItself: boolean) => void, late?: () => void }} how
 *   `most`: bytes of a line; `room`: what all streams together may hold; `whole`: milliseconds for a line once it has begun.
 *   After `long` the rest of that line is let go by; it is told whether the line was too long by itself, or only there is no room now.
 * @returns {() => void}  stops reading, and lets go of what is held
 */
export function readLines(input, { most, room = { held: 0, most: Infinity }, whole, line, long, late }) {
  let parts = [], size = 0, skip = false, clock, over = false;
  const drop = () => { room.held -= size; parts = []; size = 0; clearTimeout(clock); clock = undefined; };
  const take = (bytes) => {
    let from = 0;
    while (!over && from < bytes.length) {
      const at = bytes.indexOf(NEWLINE, from), part = bytes.subarray(from, at < 0 ? bytes.length : at); from = at < 0 ? bytes.length : at + 1;
      if (!skip && part.length) {
        if (size + part.length > most || room.held + part.length > room.most) { const byItself = size + part.length > most; drop(); skip = true; long(byItself); } else { parts.push(part); size += part.length; room.held += part.length; }
      }
      if (at >= 0) {
        const all = Buffer.concat(parts); drop();
        const text = all.at(-1) === RETURN ? all.subarray(0, -1) : all;
        if (!skip && text.length) line(text);
        skip = false;
      } else if (whole && !clock && !over) clock = setTimeout(() => late?.(), whole);
    }
  };
  input.on('data', take);
  return () => { over = true; input.off('data', take); drop(); };
}
