import { createElement as h, useState } from 'react';
import { Link, navigate } from '../app/router.js';
import { useRead } from '../services/api.js';
import { Icon, SearchForm, FilterChip } from '../components/ui/primitives.js';
import { KitchenScene } from '../components/kitchen/KitchenScene.js';
import { RecipeGrid } from './recipes.js';

export function Home({ auth, result, onRetry }) {
  const [featured, setFeatured] = useState(false);
  const [revision, setRevision] = useState(0);
  const ranked = useRead(featured ? '/discovery/featured' : null, revision);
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
    h(
      'section',
      { className: 'recipe-section' },
      h(
        'details',
        {
          className: 'featured-discovery',
          onToggle: (e) => setFeatured(e.currentTarget.open),
        },
        h('summary', null, 'Công thức nổi bật'),
        featured &&
          h(
            'p',
            null,
            'Tối đa bốn món được thích nhiều nhất trong 40 công thức công khai mới nhất.',
          ),
        featured &&
          h(RecipeGrid, {
            result: ranked,
            onRetry: () => setRevision((v) => v + 1),
            emptyTitle: 'Chưa có lượt thích cho các món mới.',
          }),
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
