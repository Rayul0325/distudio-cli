/**
 * What a tool call names, and what is wrong with it before anybody is asked to allow it. Whether the things it names
 * are in the server is found out outside.
 */

/** What kind of thing the value under this key names, or null when it names nothing in Discord. */
function kindOf(key, parent) {
  if (/youtube/i.test(key) || /youtube/i.test(parent)) return null;
  if (/(parent|category)_?ids?$/i.test(key)) return 'category';
  if (/channel(_?ids?|s)$/i.test(key)) return 'channel';
  if (/role(_?ids?|s)$/i.test(key)) return 'role';
  if (/(member|user)_?ids?$/i.test(key)) return 'member';
  if (key !== 'id') return null;
  return /channels$/i.test(parent) ? 'channel' : /roles$/i.test(parent) ? 'role' : 'any';
}

/** Where a thing of each kind is looked for. */
export const WHERE = { category: ['channels'], channel: ['channels'], role: ['roles'], member: ['members'], any: ['channels', 'roles', 'members'] };

/** Everything in a call that names something in Discord. @param {any} args @returns {[keyof typeof WHERE, string][]} */
export function idsNamed(args) {
  const asked = [];
  const look = (value, key, parent) => {
    if (Array.isArray(value)) value.forEach((v) => look(v, key, parent));
    else if (value && typeof value === 'object') Object.entries(value).forEach(([k, v]) => look(v, k, key));
    else if (typeof value === 'string' || typeof value === 'number') {
      const kind = kindOf(key, parent), id = String(value);
      // "_global" is the name of rows an earlier version saved without a channel; bot-settings.mjs looks after them.
      if (kind && id !== '' && id !== '_global') asked.push([kind, id]);
    }
  };
  look(args, '', '');
  return asked;
}

/** Is what was found under the id what the call takes it for? @param {string} kind @param {{ type?: number } | null | undefined} found */
export const isThat = (kind, found) => !!found && !(kind === 'category' && found.type !== undefined && found.type !== 4);

/** What is missing or misshapen in a call, in words for the model, or null. @param {{ properties?: Record<string, any>, required?: string[] } | null | undefined} parameters @param {any} args @returns {string | null} */
export function callGaps(parameters, args) {
  const { properties = {}, required = [] } = parameters ?? {};
  const without = required.filter((k) => args?.[k] === undefined || args[k] === null || args[k] === '');
  if (without.length) return `꼭 필요한 값이 없습니다: ${without.join(', ')}. 모르면 사용자에게 물어보세요.`;
  const noList = Object.keys(args ?? {}).filter((k) => properties[k]?.type === 'array' && args[k] != null && !Array.isArray(args[k]));
  if (noList.length) return `목록으로 적어야 합니다: ${noList.join(', ')}.`;
  return null;
}

/** @param {string} server its name @param {string[]} lost */
export const notHereWords = (server, lost) => `이 서버(${server})에 없는 채널·카테고리·역할·멤버입니다: ${lost.join(', ')}. 목록을 다시 조회해 이 서버의 ID를 쓰세요. 다른 서버의 것이면 switch_server로 먼저 옮겨 가세요.`;
