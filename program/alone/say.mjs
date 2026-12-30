/** What is said with a bot of one's own. The rules are core's; where its words speak of a sign-in or of a page in the web, these take their place. */
import { refusal } from '../../core/errors.mjs';

/** What cannot be prevented, word for word as the specification has it. */
export const NOTICE = '같은 컴퓨터에서 명령줄까지 쓰는 AI는 토큰을 꺼내거나 폴더를 고쳐 이 확인을 비켜 갈 수 있습니다.';

const say = (code, why, message, next, more) => refusal(code, { message, next, details: { why, ...more } });
const allow = (server, rest) => `사람이 터미널에서 distudio allow --server ${server} ${rest}`;
const TYPED = '토큰은 디스코드 개발자 포털의 내 앱 → Bot에서 만듭니다.';

export const SAY = {
  // ── the token ──
  noBot: () => say('E_NOT_CONNECTED', 'no_bot', '내 봇을 아직 연결하지 않았습니다.', '사람이 터미널에서 distudio connect --bot을 실행해 봇 토큰을 넣어야 합니다.'),
  notAToken: (/** @type {string} */ where) => say('E_NOT_CONNECTED', 'not_a_token', `${where} 봇 토큰의 모양이 아닙니다.`, `${TYPED} 그대로 다시 넣으세요.`),
  badToken: () => say('E_NOT_CONNECTED', 'bad_token', '디스코드가 이 봇 토큰을 받지 않습니다. 더 묻지 않았습니다.', `토큰을 새로 만들었거나 없앴으면, 사람이 터미널에서 distudio connect --bot을 실행해 새 토큰을 넣어야 합니다.`),
  typedNoToken: () => refusal('E_BAD_PARAMS', { message: '봇 토큰의 모양이 아닙니다. 아무것도 저장하지 않았습니다.', next: TYPED, details: { why: 'not_a_token' } }),
  notABot: () => refusal('E_BAD_PARAMS', { message: '이 토큰은 봇의 것이 아닙니다. 아무것도 저장하지 않았습니다.', next: TYPED, details: { why: 'not_a_bot' } }),
  onlyAPerson: () => refusal('E_BAD_PARAMS', { message: '봇 토큰은 사람이 직접 넣습니다. 여기에는 토큰을 칠 수 있는 화면이 없습니다.', next: '터미널에서 distudio connect --bot을 실행하세요. 화면이 없는 컴퓨터에서는 환경 변수 DISTUDIO_BOT_TOKEN에 넣습니다.', details: { why: 'no_terminal' } }),
  tokenInEnvironment: () => refusal('E_BAD_PARAMS', { message: '환경 변수 DISTUDIO_BOT_TOKEN이 있으면 보관함을 보지 않고 그 토큰만 씁니다.', next: '보관함을 쓰려면 먼저 이 환경 변수를 지우세요.', details: { why: 'token_in_environment' } }),
  tokenInArguments: () => refusal('E_BAD_PARAMS', { message: '봇 토큰을 명령에 적으면 안 됩니다. 이 컴퓨터의 다른 프로그램과 명령 기록에 보입니다. 아무 일도 하지 않았습니다.', next: '방금 적은 토큰은 이미 보였을 수 있으니 디스코드 개발자 포털에서 새로 만드세요. 토큰은 distudio connect --bot을 실행한 뒤 물을 때 넣습니다.', details: { why: 'token_in_arguments' } }),
  tokenInValues: () => refusal('E_BAD_PARAMS', { message: '보내는 값에 봇 토큰이 들어 있어서 하지 않았습니다.', next: '토큰을 빼고 다시 부르세요.', details: { why: 'token_in_values' } }),
  tokenStays: () => say('E_FAILED', 'token_stays', '봇을 적어 두지 못했고, 보관함에 넣은 봇 토큰도 도로 빼지 못했습니다.', 'distudio disconnect --bot을 실행해 토큰을 빼세요.'),
  noVault: () => say('E_FAILED', 'no_vault', '이 컴퓨터에는 쓸 수 있는 암호 보관함이 없습니다. 아무것도 저장하지 않았습니다.', '환경 변수 DISTUDIO_BOT_TOKEN에 봇 토큰을 넣으세요.'),

  // ── the way to Discord ──
  notReached: () => say('E_NOT_CONNECTED', 'not_begun', '디스코드에 닿지 못했습니다. 이 요청은 보내지 않았습니다.', '인터넷 연결을 확인하고 잠시 뒤에 다시 하세요.'),
  noMembers: () => say('E_NOT_CONNECTED', 'members_intent', '이 봇은 멤버를 모두 물어볼 수 없습니다.', '디스코드 개발자 포털의 내 앱 → Bot에서 「Server Members Intent」를 켠 뒤에 다시 하세요.'),
  manyMembers: () => say('E_LIMIT', 'many_members', '멤버가 너무 많아서 모두 읽지 않았습니다.', 'member.get으로 한 사람씩 읽으세요.'),
  givenUp: () => say('E_FAILED', 'not_begun', '부른 쪽이 그만두어서 하지 않았습니다. 아무것도 바뀌지 않았습니다.', '필요하면 다시 부르세요.'),

  // ── what a person has switched on ──
  noServers: () => say('E_OFF', 'not_chosen', '내 봇으로 쓸 서버를 아직 정하지 않았습니다.', `${allow('서버번호', '--level read')} 처럼 켜야 합니다. 서버 번호는 distudio status에 나옵니다.`),
  notThere: () => say('E_NOT_CONNECTED', 'bot_not_in_server', '내 봇이 이 서버에 없습니다.', '봇을 서버에 넣은 뒤에 다시 하세요. 넣는 주소는 server.invite_link가 줍니다.'),
  person: () => refusal('E_BAD_PARAMS', { message: '단계를 올리는 일은 사람이 터미널에서 직접 합니다.', next: '터미널에서 같은 명령을 실행하세요. 내리거나 끄는 것은 어디서나 됩니다.', details: { why: 'no_terminal' } }),
  /** Also without a bot by now. */
  stillOwn: (/** @type {string} */ server) => say('E_OFF', 'server_off', '내 봇으로 쓰던 서버인데 지금은 꺼져 있습니다. distudio.xyz로도 보내지 않았습니다.', `사람이 터미널에서 ${allow(server, '--level read')} 처럼 다시 켜거나, ${allow(server, '--site')} 로 distudio.xyz에 맡겨야 합니다.`),
  handsOver: () => refusal('E_BAD_PARAMS', { message: '서버를 어디에서 쓸지는 사람이 터미널에서 직접 정합니다.', next: '터미널에서 같은 명령을 실행하세요.', details: { why: 'no_terminal' } }),
  notMeant: () => refusal('E_FAILED', { message: '그만두었습니다. 아무것도 바뀌지 않았습니다.', next: '켜려면 다시 실행하고 「예」라고 치세요.', details: { why: 'stopped' } }),

  // ── the owner's yes ──
  /** `told`: has a message gone out just now? */
  askOwner: (/** @type {Record<string, unknown>} */ details, /** @type {boolean} */ told) => refusal('E_CONFIRM_REQUIRED', {
    message: `서버 주인의 확인이 필요합니다. 아직 아무것도 바뀌지 않았습니다. ${told ? '봇이 서버 주인에게 디스코드 메시지로 물었습니다.' : '서버 주인에게 보낸 메시지의 답을 기다리고 있습니다.'}`,
    next: '서버 주인이 그 메시지에 ✅를 누른 뒤 같은 값으로 다시 부르세요. 저절로 시작되지 않습니다.', details,
  }),
  notHeard: () => say('E_NOT_CONNECTED', 'discord_unknown', '서버 주인의 답을 디스코드에서 확인하지 못해서 하지 않았습니다. 아무것도 바뀌지 않았습니다.', '잠시 뒤에 같은 값으로 다시 부르세요.'),
  notTold: (/** @type {boolean} */ closed) => say('E_BLOCKED', closed ? 'dm_closed' : 'dm_failed', `서버 주인에게 디스코드 메시지로 묻지 못해서 하지 않았습니다. 아무것도 바뀌지 않았습니다.${closed ? ' 주인이 이 봇의 메시지를 막아 두었습니다.' : ''}`,
    closed ? '서버 주인이 디스코드의 서버 메뉴 → 개인정보 보호 설정에서 이 서버의 다이렉트 메시지를 허용해야 합니다.' : '잠시 뒤에 다시 하세요.'),
};

const LEVEL = '이 서버에 정해 둔 단계';
/** By `details.why` of core/access.mjs: what a person has to do here. @type {Record<string, (server: string, no: any) => { message?: string, next: string }>} */
const HERE = {
  server_off: (s) => ({ message: '이 서버는 내 봇으로 쓰지 않게 꺼져 있습니다.', next: `${allow(s, '--level read')} 처럼 켜야 합니다. distudio.xyz에서 쓰려면 사람이 터미널에서 ${allow(s, '--site')} 를 실행합니다.` }),
  owner_changed: (s) => ({ message: '서버 주인이 바뀌어서 이 서버가 꺼졌습니다.', next: `${allow(s, '--level read')} 처럼 다시 켜야 합니다.` }),
  bot_came_back: (s) => ({ message: '봇이 서버에 새로 들어와서 이 서버가 꺼진 채 시작합니다.', next: `${allow(s, '--level read')} 처럼 다시 켜야 합니다.` }),
  bot_not_in_server: () => { const { message, next } = SAY.notThere(); return { message, next }; },
  level_server: (s, no) => ({ message: no.message.replace('서버 주인이 정한 단계', LEVEL), next: `${allow(s, `--level ${no.details.need}`)} 로 단계를 올려야 합니다.` }),
};
/** A no of core/access.mjs in the words for here: the same code and the same `why`. @param {import('../../core/errors.mjs').Refusal} no @param {string} server */
export function here(no, server) {
  const { address: _, ...details } = /** @type {any} */ (no.details ?? {}), its = Object.hasOwn(HERE, details.why ?? '') ? HERE[details.why](server, no) : null;
  return refusal(no.code, { message: its?.message ?? no.message, next: its?.next ?? no.next, details });
}
const OURS = [['DIStudio 봇', '내 봇'], ['DIStudio 역할', '내 봇의 역할'], ['사람이 DIStudio 웹에서 직접 하세요.', '사람이 디스코드에서 직접 하세요.'], ['적용하는 동안 DIStudio가 다시 켜져서', '적용하는 동안 프로그램이 끝나서']];
/** The bot is not DIStudio's here. @param {string} text */
export const ofOwnBot = (text) => OURS.reduce((t, [a, b]) => t.replaceAll(a, b), text);
/** Our own words inside of an answer, by the names they stand under. What somebody else has written is left as it is. @param {any} value @param {string} [name] */
export function wordsHere(value, name = '') {
  if (typeof value === 'string') return ['why', 'note', 'notes', 'stage'].includes(name) ? ofOwnBot(value) : value;
  if (Array.isArray(value)) return value.map((v) => wordsHere(v, name));
  return value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, wordsHere(v, k)])) : value;
}
