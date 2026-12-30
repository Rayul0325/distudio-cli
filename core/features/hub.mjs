import { doing } from '../acting.mjs';
import { hubSearch } from '../reads-kept.mjs';
import { group } from './declare.mjs';
import { count, flag, id, limit, link, list, obj, one, opt, orNull, said, search, server, some, text } from './shapes.mjs';

const category = one(['community', 'gaming', 'tech', 'study', 'art'], '갈래');
export default group('hub', '서버 허브', [
  {
    name: 'hub.search', about: '공개 서버 찾기', example: { search: '게임' }, kind: 'read', alone: false, web: ['GET /api/public-servers', 'GET /api/public-servers/:id'], errors: ['E_NOT_FOUND'], run: hubSearch,
    // Not called `server`: that is always one the caller is connected to.
    params: { id: opt(id('이 공개 서버 하나만')), search, category: opt(category), limit: limit(200, 20) },
    gives: some('servers', obj({ id: id('서버 번호'), name: said(100, '이름'), description: orNull(said(1000, '소개')), icon: orNull(link('그림')), category, tags: list(said(100), 50, '꼬리표'), members: count('사람 수'), online: count('접속한 사람 수'), likes: count('좋아요') }), 200, '공개 서버'),
  },
  {
    name: 'hub.visibility', about: '내 서버를 공개 목록에 올리고 내리기', kind: 'risky', alone: false, web: ['PUT /api/guilds/:guildId/visibility'],
    params: { server, public: flag('올릴지 내릴지'), description: opt(text(500, '소개. 빈 글이면 지운다', { min: 0 })), category: opt(category), tags: opt(list(text(30), 10, '꼬리표', { unique: true })) }, gives: { public: flag('공개인지') },
    ...doing((p, { ports }) => ports.site.visibility(p.server, p), (_, p) => ({ public: p.public })),
  },
]);
