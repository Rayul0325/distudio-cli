import { doing, handsFor, sureOf } from '../acting.mjs';
import { archiveList } from '../reads.mjs';
import { group } from './declare.mjs';
import { TYPES, id, obj, one, opt, orNull, said, server, some, when } from './shapes.mjs';

const category = id('보관함 카테고리');
export default group('archive', '보관함', [
  {
    name: 'archive.list', about: '보관함에 든 채널', kind: 'read', alone: true, params: { server }, web: ['GET /api/guilds/:guildId/management-category', 'GET /api/guilds/:guildId/archived-channels'], run: archiveList,
    gives: {
      category: orNull({ ...category, about: '보관함 카테고리. 없으면 null' }), log: orNull(id('변경 기록을 적는 채널. 없으면 null')),
      ...some('channels', obj({ id: id('채널 번호'), name: said(100, '지금 이름'), type: one(TYPES, '종류'), was: opt(said(100, '보관하기 전 이름')), parentId: orNull(id('있던 카테고리. 모르면 null')), archivedAt: orNull(when('보관한 때. 모르면 null')) }), 100, '보관한 채널'),
    },
  },
  { name: 'archive.setup', about: '디스코드에 보관함 만들기', kind: 'write', alone: true, params: { server }, gives: { category }, web: ['POST /api/guilds/:guildId/setup-management'], ...doing(async (p, handed) => { const { archive } = await handsFor(p, handed); return () => archive(); }, (id) => ({ category: sureOf({ id }).id }), { several: true }) },
]);
