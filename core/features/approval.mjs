import { group } from './declare.mjs';
import { id, limit, list, obj, one, opt, own, said, server, some, text, when, who } from './shapes.mjs';

const approval = own('확인 번호'), STATES = ['waiting', 'approved', 'used', 'refused', 'expired'];
/**
 * For persons, in the web or by a button in Discord. An AI learns of an answer by calling the same thing again. Only the
 * owner of the server sees and answers; what is behind it is handed in as `own` (server-utils/ai/own.mjs).
 */
export default group('approval', '확인', [
  {
    name: 'approval.list', about: '기다리는 확인. AI는 같은 부름을 다시 해서 안다', kind: 'person', alone: false, errors: ['E_NOT_FOUND'], params: { server: opt({ ...server, about: '이 서버의 것만. 빼면 내가 주인인 서버 모두' }), approval: opt({ ...approval, about: '이 확인 하나만. 기다리지 않는 것도 하루 동안 보인다' }), limit: limit(100, 50) },
    run: (params, { own: people, who: { userId } }) => people.approvals(userId, params),
    gives: some('approvals', obj({ approval, server: id('서버 번호'), feature: text(60, '부탁한 기능'), title: text(400, '무엇이 일어나는지'), lines: list(said(1800), 60, '자세한 것. 이름은 「」 안에 있다'), quoted: list(said(1800), 5, 'AI가 적은 말'), full: opt(list(said(300_000), 10_000, '줄이지 않은 모든 줄. 이 확인 하나만 물었을 때 있다')), by: who('부탁한 사람'), state: one(STATES, '상태'), at: when('부탁한 때'), expiresAt: when('끝나는 때') }), 100, '새것부터'),
  },
  { name: 'approval.give', about: '사람이 확인하기. 웹이나 디스코드 단추에서만', kind: 'person', alone: false, params: { approval, answer: one(['approve', 'refuse'], '허락할지 거절할지') }, errors: ['E_NOT_FOUND', 'E_CONFLICT'], run: (params, { own: people, who: { userId } }) => people.press(userId, params), gives: { approval, state: one(STATES, '이제의 상태') } },
]);
