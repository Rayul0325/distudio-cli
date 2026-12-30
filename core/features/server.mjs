import { group } from './declare.mjs';
import { inviteLink, serverGet, serverList } from '../reads.mjs';
import { all, count, flag, id, int, link, list, obj, one, opt, orNull, said, server, some, text } from './shapes.mjs';

const standing = {
  id: id('사용자 번호'), owner: flag('서버 주인인지'), permissions: list(text(60), 80, '서버에서 가진 권한'),
  top: orNull(obj({ id: id('역할 번호'), position: int(0, 100_000, '높이') }, '가장 높은 역할')),
};
export default group('server', '서버', [
  {
    name: 'server.list', about: '내가 관리하는 서버', kind: 'read', alone: true, web: ['GET /api/user/guilds'], run: serverList,
    gives: { ...some('servers', obj({ id: id('서버 번호'), name: said(100, '이름'), icon: orNull(link('그림')), owner: flag('내가 주인인지'), members: orNull(count('사람 수')), public: opt(flag('DIStudio 허브에 공개했는지')), level: one(['read', 'draft', 'apply', 'risky'], '이 연결로 이 서버에서 어디까지 할 수 있는지') }), 200, '봇이 들어 있고 내가 관리하는 서버'), unknown: count('디스코드에서 확인하지 못해 여기서 빠진 서버의 수') },
  },
  {
    name: 'server.get', about: '서버 정보, 봇과 내가 할 수 있는 일', kind: 'read', alone: true, web: ['GET /api/guilds/:guildId/permissions-context'], run: serverGet,
    params: { server },
    gives: {
      id: id('서버 번호'), name: said(100, '이름'), icon: orNull(link('그림')), description: orNull(said(300, '소개')), owner: id('주인의 사용자 번호'),
      members: orNull(count('사람 수')), channels: count('채널 수. 봇이 볼 수 없는 채널과 카테고리도 센다'), roles: count('역할 수. everyone도 센다'), boostLevel: int(0, 3, '부스트 단계'), boosts: count('부스트 수'), features: all(text(60), 200, '디스코드가 켜 준 기능'),
      bot: obj(standing, '봇이 할 수 있는 일'), me: orNull(obj(standing, '내가 할 수 있는 일. 내 봇으로 혼자 쓸 때는 null')),
    },
  },
  {
    name: 'server.invite_link', about: '봇 초대 주소', kind: 'read', alone: true, web: ['GET /api/bot/invite-url', 'GET /api/bot/invite/:guildId'], run: inviteLink,
    params: { server: opt({ ...server, about: '봇을 넣을 서버. 빼면 누르는 사람이 고른다' }) },
    gives: { url: link('사람이 열어서 봇을 넣는 주소') },
  },
]);
