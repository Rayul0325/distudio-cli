import { doing } from '../acting.mjs';
import { quoted } from '../quote.mjs';
import { shareableTemplate } from '../shareable-template.mjs';
import { plainDesign } from '../design-views.mjs';
import { draftOf, serverOf } from './design.mjs';
import { templateGet, templateSearch } from '../reads-kept.mjs';
import { group } from './declare.mjs';
import { DESIGN, all, count, flag, int, limit, list, obj, one, opt, own, said, search, server, some, text, when, who } from './shapes.mjs';

const template = own('템플릿 번호'), CATEGORIES = ['gaming', 'community', 'study', 'tech', 'art', 'other'], category = one(CATEGORIES, '갈래');
const VIEW = {
  template, title: said(200, '제목'), description: said(2000, '설명'), author: who('만든 사람. 모르면 null'), category, tags: list(said(100), 50, '꼬리표'), staffPick: flag('운영자가 고른 것인지'),
  likes: count('좋아요'), downloads: count('쓴 수'), views: count('본 수'), createdAt: when('만든 때'), channels: count('채널 수'), roles: count('역할 수'),
};
/** What stays behind because it is of this one server only: said by name, so that nobody misses it later. */
function leftOut(sent, kept) {
  const ids = (all) => new Set(all.map((x) => x.id)), roles = ids(kept.roles), there = new Map(kept.channels.map((c) => [c.id, c])), q = (x) => quoted(x.name, 100);
  return [
    ...sent.roles.filter((r) => !roles.has(r.id)).map((r) => `역할 ${q(r)}`), ...sent.channels.filter((c) => !there.has(c.id)).map((c) => `채널 ${q(c)}`),
    ...sent.channels.filter((c) => there.has(c.id) && c.permissionOverwrites?.some((o) => o.type === 'member')).map((c) => `채널 ${q(c)}에서 한 사람만을 위한 권한`),
  ].slice(0, 1000);
}
const publish = doing(async (p, handed) => {
  const draft = await draftOf(handed, p), { archive } = await serverOf(handed, p.server), data = { ...plainDesign(draft.design), managementCategoryId: archive };
  const go = await handed.ports.site.publish(p.server, handed.who, { title: p.title, description: p.description, category: p.category, tags: p.tags, data });
  return async () => ({ template: await go(), leftOut: leftOut(data, shareableTemplate(data)) });
}, (made) => made);

export default group('template', '템플릿', [
  {
    name: 'template.search', about: '템플릿 찾기', example: { search: '공부', sort: 'popular' }, kind: 'read', alone: false, web: ['GET /api/templates'], run: templateSearch,
    params: { search, category: opt(category), sort: one(['newest', 'popular', 'downloads', 'views'], '차례', { default: 'newest' }), limit: limit(200, 20) }, gives: some('templates', obj(VIEW), 200, '템플릿'),
  },
  {
    name: 'template.get', about: '템플릿 보기', kind: 'read', alone: false, params: { template }, errors: ['E_NOT_FOUND'], web: ['GET /api/templates/:id'], run: templateGet,
    gives: { ...VIEW, design: obj({ channels: DESIGN.channels, roles: DESIGN.roles }, '템플릿의 설계. 번호는 이 안에서만 쓰는 것이다'), ...some('comments', obj({ author: who('쓴 사람. 모르면 null'), content: said(2000, '글'), at: when('쓴 때') }), 100, '댓글') },
  },
  {
    name: 'template.publish', about: '템플릿을 모두에게 공개', kind: 'risky', alone: false, errors: ['E_NOT_FOUND', 'E_CONFLICT'], web: ['POST /api/templates'],
    params: { server, draft: own('공개할 설계가 든 초안'), version: int(1, Number.MAX_SAFE_INTEGER, '공개할 판 번호. 지금 판과 다르면 E_CONFLICT'), title: text(200, '제목', { pattern: '\\S', like: '빈칸만은 아닌 200자까지의 글', example: '공부 모임' }), description: text(2000, '설명', { min: 0, default: '' }), category: { ...category, default: 'other' }, tags: list(text(30), 10, '꼬리표', { unique: true, default: [] }) },
    gives: { template, leftOut: all(said(200), 1000, '다른 서버에 줄 수 없어 뺀 것') }, ...publish,
  },
]);
