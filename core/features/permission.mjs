import { permissionExplain } from '../reads.mjs';
import { group } from './declare.mjs';
import { anyId, all, either, flag, id, obj, one, opt, own, permission, roleId, said, server, text } from './shapes.mjs';

export default group('permission', '권한 설명', [{
  name: 'permission.explain', about: '이 사람이나 역할이 왜 되고 왜 안 되나', example: { who: { kind: 'member', id: '123456789012345678' }, channel: '123456789012345678', permission: 'SEND_MESSAGES' }, kind: 'read', alone: true, errors: ['E_NOT_FOUND'], run: permissionExplain,
  params: {
    server, draft: opt(own('초안 번호. 빼면 지금 서버')), who: either('kind', { member: { id: id('사용자 번호') }, role: { id: roleId('역할 번호. 모든 사람은 everyone') } }, '누구에 대해 묻는지'),
    channel: opt(anyId('채널이나 스레드. 빼면 서버 전체')), permission: opt({ ...permission, about: '권한 이름. 빼면 모두. 채널을 적었으면 채널에서 정하는 것 모두' }),
  },
  gives: {
    name: said(100, '그 사람이나 역할의 이름'),
    answers: all(obj({
      permission: text(60, '권한 이름'), allowed: flag('되는지. 서버 전체의 권한은 채널과 상관없이 답한다'),
      because: all(obj({
        from: one(['owner', 'administrator', 'timeout', 'server', 'channel', 'needs', 'nobody'], 'owner 주인이라서, administrator 관리자라서, timeout 잠시 막혀서, server 역할의 서버 권한, channel 채널 권한 줄, needs 먼저 있어야 하는 다른 권한이 없어서, nobody 아무도 켜지 않아서'),
        says: one(['allow', 'deny'], '켰는지 껐는지'), id: opt(roleId('그렇게 말하는 역할이나 멤버')), name: opt(said(100, '이름')), needs: opt(text(60, '먼저 있어야 하는 권한. 그것이 왜 없는지도 answers에 있다')), decides: flag('이것이 마지막 말인지'),
      }), 600, '따져 본 차례대로'),
    }), 60, '권한마다 하나. 스레드에서는 SEND_MESSAGES 대신 SEND_MESSAGES_IN_THREADS로 답한다'),
  },
}]);
