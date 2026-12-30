/**
 * JSON for somebody who reads it as text: a terminal, or an AI. JSON lets signs through that a terminal obeys (0x9b begins
 * a command as ESC [ does), that turn the order of the letters around, or that nobody sees, and in those whole sentences
 * can be hidden from the person and told to the AI. Written as \u… they are seen, and it is the same JSON.
 */
const ODD = /[\u007f-\u009f\u2028\u2029\p{Cf}\p{Default_Ignorable_Code_Point}\p{Co}\p{Cs}]/gu;
/** Where they hold one emoji together they stay: families, keycaps, and the three flags that are written with tags. */
const HOLDS = /(?<=\p{ExtPict})\ufe0f|(?<=[\p{ExtPict}\p{EMod}\ufe0f])\u200d(?=\p{ExtPict})|(?<=[0-9#*])\ufe0f(?=\u20e3)|(?<=\u{1f3f4})\u{e0067}\u{e0062}(?:\u{e0065}\u{e006e}\u{e0067}|\u{e0073}\u{e0063}\u{e0074}|\u{e0077}\u{e006c}\u{e0073})\u{e007f}/uy;
const written = (sign) => { let out = ''; for (let i = 0; i < sign.length; i += 1) out += `\\u${sign.charCodeAt(i).toString(16).padStart(4, '0')}`; return out; };

/** @param {unknown} value @param {number} [indent] @returns {string} */
export function jsonOf(value, indent) {
  const text = JSON.stringify(value, null, indent); let kept = 0;
  return text.replace(ODD, (sign, at) => {
    if (at < kept) return sign;
    HOLDS.lastIndex = at; const held = HOLDS.exec(text);
    if (held) kept = at + held[0].length;
    return held ? sign : written(sign);
  });
}
