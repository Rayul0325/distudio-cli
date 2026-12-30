/** Examples of a call, for the docs and the help of the command line. */
const EXAMPLE_ID = '123456789012345678';
/** A value that fits, for the examples: the one written down, or only what is needed. */
export function exampleOf(d) {
  if (d.example !== undefined) return d.example;
  if (d.default !== undefined) return d.default;
  const fields = (f) => Object.fromEntries(Object.entries(f).filter(([, x]) => !x.optional && x.default === undefined).map(([k, x]) => [k, exampleOf(x)]));
  switch (d.kind) {
    case 'text': return '글'.padEnd(d.min ?? 1, '글');
    case 'id': return EXAMPLE_ID;
    case 'int': case 'number': return Math.max(d.min, Math.min(d.max, 1));
    case 'flag': return true;
    case 'one': return d.of[0];
    case 'list': return d.min ? [exampleOf(d.of)] : [];
    case 'object': return fields(d.fields);
    case 'either': { const [word, f] = Object.entries(d.of)[0]; return { [d.by]: word, ...fields(f) }; }
    default: return {};
  }
}
/** Does it stand on a command line as it is, in every shell? */
export const plain = (v) => /^[\w.:@+-]+$/.test(typeof v === 'string' ? v : JSON.stringify(v));
const quoted = (v) => { const s = typeof v === 'string' ? v : JSON.stringify(v); return plain(s) ? s : `'${s.replaceAll("'", "'\\''")}'`; };
/** As a shell of Unix wants it. @param {{ name: string }} feature @param {Record<string, any>} params */
export const commandLine = (feature, params) => ['distudio', ...feature.name.split('.'), ...Object.entries(params).map(([k, v]) => `--${k} ${quoted(v)}`)].join(' ');
