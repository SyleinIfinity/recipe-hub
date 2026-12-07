import { createElement as h, useState } from 'react';
import { Link, navigate } from '../app/router.js';
import { useRead } from '../services/api.js';
import { Icon, SearchForm, FilterChip } from '../components/ui/primitives.js';
import { KitchenScene } from '../components/kitchen/KitchenScene.js';
import { RecipeGrid } from './recipes.js';

export function Home({ auth, result, onRetry }) {
  const [revision, setRevision] = useState(0);
  const ranked = useRead('/discovery/featured', revision);
  const categories = useRead('/categories?limit=100');
  const categoryItems = Array.isArray(categories.body?.data)
    ? categories.body.data
    : [];
  const featuredItems = Array.isArray(ranked.body?.data)
    ? ranked.body.data
    : [];
  const name =
    auth.status === 'ready' && typeof auth.body?.data?.displayName === 'string'
      ? auth.body.data.displayName
      : null;
  return h(
    'div',
    { className: 'home-page' },
    h(
      'section',
      { className: 'kitchen-hero', 'aria-labelledby': 'home-heading' },
      h(KitchenScene),
      h(
        'div',
        { className: 'hero-content' },
        h(
          'h1',
          { id: 'home-heading' },
          name ? `Chào mừng trở lại, ${name}!` : 'Hôm nay nấu món gì?',
        ),
        h(SearchForm, {
          id: 'home-search',
          onSearch: (q) =>
            navigate('/recipes' + (q ? '?' + new URLSearchParams({ q }) : '')),
        }),
        h(
          'div',
          { className: 'hero-chips' },
          h(FilterChip, { href: '/recipes?maxMinutes=30' }, '≤ 30 phút'),
          h(FilterChip, { href: '/recipes?difficulty=easy' }, 'Món dễ nấu'),
          h(FilterChip, { href: '/recipes?view=posts' }, 'Cộng đồng'),
          h(FilterChip, { href: '/recommendations' }, 'Gợi ý theo nguyên liệu'),
        ),
      ),
    ),
    categoryItems.length > 0 &&
      h(
        'section',
        {
          className: 'recipe-section home-categories',
          'aria-labelledby': 'home-cats',
        },
        h(
          'div',
          { className: 'section-heading' },
          h('h2', { id: 'home-cats' }, 'Khám phá theo danh mục'),
          h(
            Link,
            { href: '/recipes', className: 'text-link' },
            'Tất cả công thức ',
            h(Icon, { name: 'arrow', size: 18 }),
          ),
        ),
        h(
          'div',
          { className: 'category-strip' },
          categoryItems.map((cat) =>
            h(
              Link,
              {
                key: cat.id,
                href: '/recipes?' + new URLSearchParams({ category: cat.id }),
                className: 'category-pill',
              },
              cat.name,
            ),
          ),
        ),
      ),
    h(
      'section',
      { className: 'recipe-section', 'aria-labelledby': 'new-recipes' },
      h(
        'div',
        { className: 'section-heading' },
        h('h2', { id: 'new-recipes' }, 'Công thức mới'),
        h(
          Link,
          { href: '/recipes', className: 'text-link' },
          'Xem tất cả ',
          h(Icon, { name: 'arrow', size: 18 }),
        ),
      ),
      h(RecipeGrid, { result, onRetry }),
    ),
    featuredItems.length > 0 &&
      h(
        'section',
        { className: 'recipe-section', 'aria-labelledby': 'featured-recipes' },
        h(
          'div',
          { className: 'section-heading' },
          h('h2', { id: 'featured-recipes' }, 'Công thức nổi bật'),
          h(
            Link,
            { href: '/recipes?view=posts', className: 'text-link' },
            'Vào cộng đồng ',
            h(Icon, { name: 'arrow', size: 18 }),
          ),
        ),
        h(RecipeGrid, {
          result: ranked,
          onRetry: () => setRevision((v) => v + 1),
          emptyTitle: 'Chưa có lượt thích cho các món mới.',
        }),
      ),
    h(
      'section',
      { className: 'home-tools', 'aria-label': 'Công cụ nấu ăn' },
      h(
        Link,
        { href: '/recommendations', className: 'home-tool-card' },
        h(
          'span',
          { className: 'home-tool-icon', 'aria-hidden': true },
          h(Icon, { name: 'spark', size: 22 }),
        ),
        h(
          'div',
          null,
          h('h3', null, 'Gợi ý từ nguyên liệu sẵn có'),
          h(
            'p',
            null,
            'Nhập những gì bạn đang có trong tủ lạnh để tìm món phù hợp và tiết kiệm thời gian.',
          ),
        ),
      ),
      h(
        Link,
        {
          href:
            auth.status === 'ready' ? '/my/meal-plans' : '/recipes?view=posts',
          className: 'home-tool-card',
        },
        h(
          'span',
          { className: 'home-tool-icon', 'aria-hidden': true },
          h(Icon, {
            name: auth.status === 'ready' ? 'calendar' : 'book',
            size: 22,
          }),
        ),
        h(
          'div',
          null,
          h(
            'h3',
            null,
            auth.status === 'ready'
              ? 'Thực đơn tuần & danh sách đi chợ'
              : 'Chia sẻ công thức cùng cộng đồng',
          ),
          h(
            'p',
            null,
            auth.status === 'ready'
              ? 'Sắp xếp các bữa ăn trong tuần và tổng hợp nguyên liệu cần mua chỉ trong một chạm.'
              : 'Đọc bài viết từ các đầu bếp gia đình, lưu món yêu thích và trao đổi kinh nghiệm bếp núc.',
          ),
        ),
      ),
    ),
  );
}
export function useHomeRecipes(enabled = true) {
  const [reload, setReload] = useState(0);
  return {
    result: useRead(
      enabled ? '/recipes?limit=4&sort=-publishedAt' : null,
      reload,
    ),
    onRetry: () => setReload((n) => n + 1),
  };
}
