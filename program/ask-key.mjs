/** A key from a person: what is typed is not shown. */
import { SAY } from './say.mjs';

/** @param {any} input  a terminal @param {NodeJS.WritableStream} output  not standard output: that is for answers @returns {Promise<string>} */
export async function askHidden(input, output, question) {
  output.write(question); input.setRawMode(true); input.setEncoding('utf8'); input.resume();
  let text = '';
  try {
    return await new Promise((yes, no) => {
      const ended = () => no(SAY.stopped());
      input.on('data', (typed) => {
        // Arrows, and what some terminals put around something that is pasted.
        for (const c of typed.replace(/\u001b(\[[0-9;?]*[ -/]*[@-~]|O.|.)?/g, '')) {
          if (c === '\r' || c === '\n') { input.off('end', ended); return yes(text.trim()); }
          if (c === '\u0003' || c === '\u0004') return ended();
          if (c === '\u007f' || c === '\b') text = text.slice(0, -1); else if (c === '\u0015') text = ''; else if (c >= ' ' && text.length < 1000) text += c;
        }
      });
      input.on('end', ended); input.on('error', ended);
    });
  } finally { input.removeAllListeners('data'); input.setRawMode(false); input.pause(); output.write('\n'); }
}

/** An answer from a person that may be seen. @param {any} input  a terminal @param {NodeJS.WritableStream} output @returns {Promise<string>} */
export async function askShown(input, output, question) {
  output.write(question); input.setEncoding('utf8'); input.resume(); let text = '';
  try { return await new Promise((yes) => { const over = () => yes(text.split(/[\r\n]/)[0].trim().normalize('NFC')); input.on('data', (typed) => { if ((text += typed).length > 1000 || /[\r\n]/.test(text)) over(); }); input.on('end', over); input.on('error', over); }); } finally { input.removeAllListeners('data'); input.pause(); }
}
