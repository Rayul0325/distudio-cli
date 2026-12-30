/** What the program itself says no with, beside what core says. Never with what was typed in it: that may be a secret. */
import { PLACES } from '../core/access.mjs';
import { refusal } from '../core/errors.mjs';

const say = (code, why, message, next, more) => refusal(code, { message, next, details: { why, ...more } });
const problem = (path, message, next) => refusal('E_BAD_PARAMS', { ...(next && { next }), details: { problems: [{ path, message }] } });
const AGAIN = '인터넷 연결을 확인하고 잠시 뒤에 다시 하세요.', NO_VAULT = '이 컴퓨터의 암호 보관함을 쓸 수 없으면 환경 변수 DISTUDIO_KEY에 연결 키를 넣으세요.';

export const SAY = {
  problem,
  // ── the connection ──
  noKey: () => say('E_NOT_CONNECTED', 'no_key', '아직 DIStudio에 연결하지 않았습니다.', '사람이 명령줄에서 distudio connect를 실행해 연결 키를 넣어야 합니다. 연결 키는 적힌 주소에서 만듭니다.', { address: PLACES.connections() }),
  notAKey: (/** @type {string} */ where) => say('E_NOT_CONNECTED', 'not_a_key', `${where} 연결 키의 모양이 아닙니다.`, '적힌 주소에서 연결 키를 만들어 그대로 넣으세요. dsk_로 시작합니다.', { address: PLACES.connections() }),
  keyForAnother: (/** @type {string} */ site, /** @type {string} */ asked) => say('E_NOT_CONNECTED', 'key_for_another', `환경 변수 DISTUDIO_KEY에 든 연결 키는 ${new URL(site).host}의 것이라 ${new URL(asked).host}에는 보내지 않았습니다.`, '환경 변수 DISTUDIO_SITE를 지우거나, 그 주소의 키라면 DISTUDIO_KEY에 dsk_…@https://주소 로 주소까지 적으세요.'),
  keyStays: () => say('E_FAILED', 'key_stays', '연결을 적어 두지 못했고, 보관함에 넣은 연결 키도 도로 빼지 못했습니다.', 'distudio disconnect를 실행해 키를 빼세요.'),
  typedNoKey: () => problem('연결 키', '연결 키의 모양이 아닙니다. dsk_로 시작하는 글 전체를 그대로 넣으세요. 아무것도 저장하지 않았습니다.'),
  keyInEnvironment: () => problem('DISTUDIO_KEY', '이 환경 변수가 있으면 보관함을 보지 않고 그 키만 씁니다. 보관함을 쓰려면 먼저 이 환경 변수를 지우세요.'),
  badSite: () => problem('site', '붙을 주소가 맞지 않습니다. https://로 시작하는 주소만 됩니다. 내 컴퓨터(localhost)는 http://도 됩니다. 뒤에 길은 적지 않습니다.'),
  keyInArguments: () => refusal('E_BAD_PARAMS', { message: '연결 키를 명령에 적으면 안 됩니다. 이 컴퓨터의 다른 프로그램과 명령 기록에 보입니다. 아무 일도 하지 않았습니다.', next: '방금 적은 키는 이미 보였을 수 있으니 DIStudio에서 없애고 새로 만드세요. 키는 distudio connect를 실행한 뒤 물을 때 넣습니다.', details: { why: 'key_in_arguments', address: PLACES.connections() } }),
  keyInValues: () => refusal('E_BAD_PARAMS', { message: '보내는 값에 연결 키가 들어 있어서 보내지 않았습니다.', next: '연결 키를 빼고 다시 부르세요.', details: { why: 'key_in_values' } }),
  onlyAPerson: () => refusal('E_BAD_PARAMS', { message: '연결 키는 사람이 직접 넣습니다. 여기에는 키를 칠 수 있는 화면이 없습니다.', next: '터미널에서 distudio connect를 실행하세요. 다른 프로그램이 표준 입력으로 넣어 줄 때는 --stdin을 붙입니다.', details: { why: 'no_terminal' } }),
  notFromTerminal: () => refusal('E_BAD_PARAMS', { message: '--stdin은 다른 프로그램이 키를 넣어 줄 때만 씁니다. 화면에 치면 글자가 보입니다.', next: '--stdin 없이 distudio connect를 실행하세요.', details: { why: 'terminal' } }),
  stopped: () => refusal('E_FAILED', { message: '그만두었습니다. 아무것도 바뀌지 않았습니다.', next: '다시 하려면 distudio connect를 실행하세요.' }),
  // ── the way to distudio.xyz ──
  notReached: (/** @type {string} */ host) => say('E_NOT_CONNECTED', 'not_reached', `${host}에 닿지 못했습니다. 아무것도 보내지 않았습니다.`, AGAIN),
  notTrusted: (/** @type {string} */ host) => say('E_NOT_CONNECTED', 'not_trusted', `${host}의 인증서를 믿을 수 없어서 연결 키를 보내지 않았습니다.`, '다른 네트워크에서 다시 해 보세요. 회사나 학교의 네트워크가 가운데서 읽고 있을 수 있습니다.'),
  noAnswer: (/** @type {string} */ host) => say('E_NOT_CONNECTED', 'no_answer', `${host}의 답을 끝까지 받지 못했습니다.`, AGAIN),
  strange: (/** @type {string} */ host, /** @type {number} */ status) => say('E_NOT_CONNECTED', 'strange_answer', `${host}의 답이 DIStudio의 답 모양이 아닙니다.`, '잠시 뒤에 다시 하세요. 계속 그러면 붙은 주소가 맞는지 확인하세요.', { status }),
  moved: (/** @type {string} */ host, /** @type {number} */ status) => say('E_NOT_CONNECTED', 'moved', `${host}이 다른 주소로 보내려 해서 따라가지 않았습니다. 연결 키는 정해진 주소에만 보냅니다.`, '붙은 주소가 맞는지 확인하세요.', { status }),
  // ── the vault ──
  noVault: () => say('E_FAILED', 'no_vault', '이 컴퓨터에는 쓸 수 있는 암호 보관함이 없습니다. 아무것도 저장하지 않았습니다.', NO_VAULT),
  vaultShut: (/** @type {string} */ what) => say('E_FAILED', 'vault_shut', `${what} 열리지 않습니다. ssh처럼 화면 없이 들어온 자리에서는 쓸 수 없습니다.`, `이 컴퓨터에 직접 로그인한 자리에서 하세요. ${NO_VAULT}`),
  // ── the work folder ──
  folderBusy: () => say('E_BUSY', 'folder', '다른 distudio 프로그램이 작업 폴더를 쓰고 있습니다. 아무것도 바뀌지 않았습니다.', '잠시 뒤에 다시 하세요.'),
  folder: (/** @type {string} */ why, /** @type {string} */ path, /** @type {string} */ message, next = '적힌 곳을 확인하세요.') => say('E_FAILED', why, message, next, { path }),
  // ── the local API ──
  servedAlready: () => say('E_BUSY', 'served', '이 작업 폴더의 로컬 API는 이미 열려 있습니다.', '열려 있는 것을 쓰거나, 먼저 끝내세요.'),
  manyCalls: () => say('E_BUSY', 'many', '한꺼번에 너무 많이 불렀습니다. 이 부름은 하지 않았습니다.', '앞의 것이 끝난 뒤에 다시 하세요.'),
};
