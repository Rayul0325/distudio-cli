/** What is said around the features that change a server at once: why the bot cannot, what stands in Discord's record, and what became of a backup. */
import { refusal } from './errors.mjs';
import { quoted } from './quote.mjs';
import { REFUSALS } from './refusals.mjs';

/** The guard speaks to the person ("my highest role"); this is the same about the bot, by the names of REFUSALS. */
const OF_BOT = {
  targetIsOwner: '서버 주인에게는 할 수 없습니다.', targetIsYou: 'DIStudio 봇 자신에게는 할 수 없습니다.', targetNotBelow: 'DIStudio 봇의 가장 높은 역할보다 아래에 있는 멤버에게만 할 수 있습니다.',
  roleNotBelow: 'DIStudio 봇의 가장 높은 역할보다 아래에 있는 역할만 다룰 수 있습니다.', roleManaged: REFUSALS.roleManaged[1], notInServer: 'DIStudio 봇이 이 서버에 없습니다.',
  // Not of the guard: asked before the owner is, because Discord would refuse it.
  cannotSee: 'DIStudio 봇이 이 일이 다루는 것을 볼 수 없습니다.', administrator: '디스코드에서 「관리자」 권한이 있는 멤버는 잠시 막을 수 없습니다.', cannotWrite: 'DIStudio 봇이 그 채널에 글을 쓸 수 없습니다. 채널 보기와 메시지 보내기 권한이 있어야 합니다.', cannotRename: 'DIStudio 봇이 그 채널의 이름을 바꿀 수 없습니다. 채널 보기와 채널 관리하기 권한이 있어야 합니다.',
};
const keyByCode = new Map(Object.entries(REFUSALS).map(([key, [code]]) => [code, key]));
/** @param {string} why  a key of OF_BOT, or the code that the guard gave */
export function botCannot(why) {
  const key = keyByCode.get(why) ?? why, lacks = REFUSALS[key]?.[1].match(/「.+?」/)?.[0];
  return refusal('E_FORBIDDEN', {
    message: OF_BOT[key] ?? (lacks ? `DIStudio 봇에게 디스코드의 ${lacks} 권한이 없습니다.` : 'DIStudio 봇이 할 수 없는 일입니다.'),
    next: '서버에서 DIStudio 봇에게 그 권한을 주거나 봇의 역할을 위로 올린 뒤에 다시 하세요.', details: { why: 'bot_may_not', who: 'bot', rule: key },
  });
}

/** The longest reason that Discord's record takes. */
const MOST_REASON = 512;
/** Ours first: who asked and by what way. What the AI says of it stands behind that, marked as its words. @param {{ id: string, name: string, username: string }} person @param {string} [words] @param {(text: string) => string} [hide] */
export function recordOf({ id, name, username }, words, hide) {
  const ours = `DIStudio의 AI 연결로 ${quoted(name, 40, hide)}(사용자 이름 ${quoted(username, 40, hide)}, 번호 ${id})이 부탁함`, marked = '. AI가 적은 까닭: ';
  return `${ours}${words ? marked + quoted(words, MOST_REASON - ours.length - marked.length - 5, hide) : ''}`.slice(0, MOST_REASON);
}

export const SAYS = {
  botChanged: () => refusal('E_STALE', { message: '그 사이에 봇 설정이 바뀌었습니다. 아무것도 바꾸지 않았습니다.', next: '지금 설정을 다시 읽고, 그래도 해야 하면 다시 부르세요.', details: { why: 'changed' } }),
  deploying: () => refusal('E_BUSY', { message: '이 채널에 같은 기능을 올리는 중입니다.' }),
  notKept: () => refusal('E_FAILED', { message: '저장하지 못했습니다. 아무것도 바뀌지 않았습니다.', next: '잠시 뒤에 다시 하세요.', details: { why: 'not_kept' } }),
  notRestored: () => refusal('E_FAILED', { message: '복원하지 못했습니다. 바뀐 것은 없습니다.', next: '파일의 내용이 맞는지 확인하세요.', details: { why: 'not_restored' } }),
  notBegun: () => refusal('E_NOT_CONNECTED', { message: '디스코드가 답하지 않아서 시작하지 못했습니다. 아무것도 바뀌지 않았습니다.', next: '잠시 뒤에 다시 하세요.', details: { why: 'not_begun' } }),
  waited: () => refusal('E_BUSY', { message: '이 서버를 바꾸는 다른 일이 아직 끝나지 않아서 시작하지 않았습니다. 아무것도 바뀌지 않았습니다.', next: '조금 뒤에 같은 값으로 다시 부르세요.', details: { why: 'another_runs' } }),
  applying: () => refusal('E_BUSY', { message: '이 서버에 설계를 적용하고 있어서 시작하지 않았습니다. 아무것도 바뀌지 않았습니다.', next: 'apply.status로 끝났는지 본 뒤에 같은 값으로 다시 부르세요.', details: { why: 'apply_runs' } }),
  channelGone: () => refusal('E_NOT_FOUND', { message: '디스코드에 이 채널이 없습니다.', next: 'design.show에서 채널 번호를 확인하세요.' }),
  tooLarge: () => badFile('파일이 너무 큽니다. 10MB까지 복원할 수 있습니다.'),
  notReadable: () => badFile('파일을 읽을 수 없습니다. 내용이 깨진 것 같습니다.'),
  newer: () => badFile('더 새로운 DIStudio에서 만든 파일이라 읽을 수 없습니다.'),
};
const badFile = (message) => refusal('E_BAD_PARAMS', { details: { problems: [{ path: 'file', message }] } });
