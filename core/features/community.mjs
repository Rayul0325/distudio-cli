import { communityRead } from '../reads-kept.mjs';
import { group } from './declare.mjs';
import { count, flag, limit, list, obj, offset, one, opt, own, said, search, some, when, who } from './shapes.mjs';

const CATEGORIES = one(['notice', 'update', 'guide'], '갈래'), WRITTEN = { author: who('쓴 사람. 모르면 null'), content: said(50_000, '글'), at: when('쓴 때') };
export default group('community', '커뮤니티', [{
  name: 'community.read', about: '커뮤니티 글 찾기와 보기', example: { search: '권한' }, kind: 'read', alone: false, web: ['GET /api/posts', 'GET /api/posts/:id'], errors: ['E_NOT_FOUND'], run: communityRead,
  params: { post: opt(own('이 글 하나만, 댓글까지')), search, category: opt(CATEGORIES), limit: limit(100, 20), offset },
  gives: {
    ...some('posts', obj({ post: own('글 번호'), title: said(500, '제목'), ...WRITTEN, category: CATEGORIES, official: flag('운영자가 쓴 글인지'), pinned: flag('위에 고정했는지'), views: count('본 수'), likes: count('좋아요'), comments: count('댓글 수') }), 100, '글'),
    comments: opt(list(obj({ ...WRITTEN, official: flag('운영자가 쓴 글인지') }), 500, '댓글. 글 하나를 볼 때만')),
  },
}]);
