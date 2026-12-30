import { group } from './declare.mjs';
import { count, either, id, limit, list, obj, one, opt, orNull, own, said, server, some, text, when, who } from './shapes.mjs';

const LEVELS = ['off', 'read', 'draft', 'apply', 'risky'], level = one(LEVELS, '할 수 있는 단계. 낮은 것부터');
const servers = (about) => list(id(), 100, about, { min: 1, unique: true }), connection = own('연결 번호');
/** For persons, in the web only: an AI can neither give itself a key nor open a server. What they do is handed in as `own` (server-utils/ai/own.mjs). */
export default group('agent', 'AI 연결', [
  {
    name: 'agent.key', about: '연결 키 만들기·없애기', kind: 'person', alone: false, errors: ['E_NOT_FOUND', 'E_CONFLICT'],
    run: ({ key }, { own: people, who: { userId } }) => people.key(userId, key),
    params: {
      key: either('do', {
        list: {}, make: { name: text(60, '알아볼 이름', { example: '내 노트북' }), servers: servers('쓸 서버'), level },
        change: { connection, servers: servers('쓸 서버'), level }, remove: { connection },
      }, '보기, 만들기, 고치기, 없애기'),
    },
    gives: {
      secret: opt(text(100, '연결 키. 지금 한 번만 보인다')),
      door: obj({ state: one(['closed', 'listed', 'open'], 'closed면 아무 서버에서도 되지 않고, listed면 DIStudio가 고른 서버에서만 된다'), level }, 'DIStudio 전체가 지금 어디까지 열려 있는지'),
      ...some('connections', obj({ connection, kind: one(['key', 'login'], '연결 키인지 로그인 연결인지'), name: said(100, '이름. 로그인 연결이면 프로그램이 스스로 밝힌 이름'), from: orNull(text(200, '로그인 연결이 돌아간 주소')), servers: list(id(), 100, '쓸 서버'), level, createdAt: when('만든 때'), expiresAt: when('끝나는 때'), usedAt: orNull(when('마지막으로 쓴 때')) }), 100, '내 연결'),
    },
  },
  {
    name: 'agent.gate', about: '서버 주인이 AI 연결을 켜고 끄기, 단계 정하기', kind: 'person', alone: false, params: { server, level: opt(level) },
    run: (params, { own: people, who: { userId } }) => people.gate(userId, params),
    gives: { level, by: who('켠 사람. 꺼져 있으면 null'), at: orNull(when('마지막으로 바꾼 때')) },
  },
  {
    name: 'agent.log', about: 'AI가 한 일 기록', kind: 'person', alone: false, params: { server: opt({ ...server, about: '이 서버의 것. 빼면 내가 한 것' }), limit: limit(200, 50), before: opt(own('이 기록보다 앞선 것만')) },
    run: (params, { own: people, who: { userId } }) => people.log(userId, params),
    gives: some('entries', obj({ id: own('기록 번호'), at: when('때'), by: who('부른 사람'), server: orNull(id('서버 번호')), feature: orNull(text(60, '기능')), via: text(20, '어디서 왔는지'), client: orNull(said(80, '프로그램이 말한 이름')), code: text(30, '결과. 됐으면 OK. STARTED는 시작했지만 끝을 적지 못한 것, MORE는 하루에 적는 줄을 넘어서 수만 센 것'), approval: orNull(own('확인 번호')), times: count('이런 부름의 수. 아무것도 바꾸지 않은 같은 부름은 한 시간씩 한 줄에 센다'), last: orNull(when('마지막 것이 끝난 때')) }), 200, '새것부터'),
  },
]);
