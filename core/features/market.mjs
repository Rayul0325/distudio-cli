import { marketSearch } from '../reads-kept.mjs';
import { group } from './declare.mjs';
import { count, int, limit, list, number, obj, one, opt, orNull, own, said, search, some, text, when, who } from './shapes.mjs';

export default group('market', '마켓플레이스', [{
  name: 'market.search', about: '마켓플레이스 찾기와 보기. 사는 것은 사람이 웹에서 한다', example: { search: '공부', sort: 'newest' }, kind: 'read', alone: false, web: ['GET /api/marketplace', 'GET /api/marketplace/:id'], errors: ['E_NOT_FOUND'], run: marketSearch,
  params: {
    product: opt(own('이 상품 하나만, 후기까지')), search, category: opt(text(40, '갈래')), seller: opt(text(40, '파는 사람의 번호', { pattern: '^[A-Za-z0-9_-]+$', like: '사용자 번호', example: '123456789012345678' })), sort: one(['popular', 'newest', 'price_asc', 'price_desc', 'rating'], '차례', { default: 'popular' }),
    minPrice: opt(int(0, 999_999_999, '값의 아래')), maxPrice: opt(int(0, 999_999_999, '값의 위')), page: int(1, 100_000, '몇째 쪽', { default: 1 }), limit: limit(50, 20), language: opt(one(['ko', 'en', 'ja'], '글의 언어')),
  },
  gives: {
    total: count('찾은 것 모두의 수'),
    ...some('products', obj({
      product: own('상품 번호'), title: said(200, '제목'), description: said(10_000, '설명'), category: text(60, '갈래'), tags: list(said(100), 50, '꼬리표'), price: count('값, 코인'), seller: who('파는 사람. 모르면 null'),
      rating: orNull(number(0, 5, '별점의 평균. 아직 없으면 null')), ratings: count('별점을 준 사람 수'), sales: count('팔린 수'), likes: count('좋아요'), createdAt: when('올린 때'),
    }), 50, '상품'),
    reviews: opt(list(obj({ author: who('쓴 사람. 모르면 null'), rating: orNull(int(1, 5, '별점')), content: said(4000, '글'), at: when('쓴 때') }), 100, '후기. 상품 하나를 볼 때만')),
  },
}]);
