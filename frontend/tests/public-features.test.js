import { scaleQuantity } from '../../shared/servings.js';
import { createElement as h } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  cleanup,
  waitFor,
  act,
} from '@testing-library/react';
import { searchQuery } from '../src/services/api.js';
import { splitAttribution } from '../src/features/attribution.js';
import { searchQuery as backendQuery } from '../../backend/src/modules/recipes/search.validation.js';
import {
  CommunityPostDetail,
  RecipeDetail,
  PublicProfile,
} from '../src/features/recipes.js';
import { Explore } from '../src/features/search.js';
import { ErrorState } from '../src/components/ui/primitives.js';
import { App } from '../src/App.js';
const id = 'abcdefabcdefabcdefabcdef';
const second = '123456789012345678901234';
const response = (data, status = 200, code = 'UNAVAILABLE') => ({
  status,
  ok: status < 400,
  headers: new Headers({ 'Content-Type': 'application/json' }),
  json: async () =>
    status < 400
      ? { success: true, data, meta: { page: 1, limit: 20, total: 0 } }
      : { success: false, error: { code } },
});
beforeEach(() => {
  window.history.replaceState({}, '', '/');
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
it.each([
  '',
  '?q=ĐẬU%20HŨ',
  '?q=one+two+three+four+five+six+seven+eight+nine+ten+eleven',
  '?q=Cá chẽm nướng gói giấy với chanh và dầu ô liu',
  '?q=' + 'x'.repeat(121),
  '?q=' + 'x'.repeat(160),
  '?q=canh%20%20rau',
  '?q=rau-ca',
  '?q=100%25',
  '?tag=%20BỮA%20TỐI%20',
  '?page=1000&limit=100&maxMinutes=0',
  '?maxMinutes=30&difficulty=easy',
  '?sort=publishedAt',
  `?category=${id.toUpperCase()}`,
  `?ingredientIds=${id.toUpperCase()},${id},${second}&ingredientMatch=all`,
])('PUB-U01 query conforms to Backend: %s', (input) => {
  const parsed = searchQuery(input);
  expect(parsed.error).toBeUndefined();
  expect(
    backendQuery.safeParse(
      Object.fromEntries(new URLSearchParams(parsed.path.split('?')[1])),
    ).success,
  ).toBe(true);
});
it.each([
  '?q=',
  '?q=%20',
  '?q=!!!',
  '?q=%3Cscript%3E',
  '?q=%E2%80%8B',
  '?q=a%09b',
  '?q=' + 'x'.repeat(161),
  '?q=' + 'a '.repeat(80) + 'b',
  '?page=0',
  '?page=01',
  '?page=1001',
  '?limit=101',
  '?limit=1e2',
  '?maxMinutes=-1',
  '?maxMinutes=2881',
  '?maxMinutes=Infinity',
  '?category=bad',
  '?difficulty=expert',
  '?sort=rating',
  '?ingredientIds=',
  '?ingredientIds=bad',
  `?ingredientIds=${Array(21).fill(id).join(',')}`,
  '?ingredientMatch=all',
  `?ingredientIds=${id}&ingredientMatch=none`,
  '?authorId=' + id,
  '?q=a&q=b',
])('PUB-U02 invalid query is retained but not dispatched: %s', (input) => {
  const parsed = searchQuery(input);
  expect(parsed.error).toBeTruthy();
  expect(parsed.path).toBeUndefined();
  expect(parsed.params.toString()).toBe(new URLSearchParams(input).toString());
});
it('PUB-U03 canonicalizes IDs without changing the server matching semantics', () => {
  const parsed = searchQuery(
    `?ingredientIds=${id.toUpperCase()},${id},${second}&ingredientMatch=any`,
  );
  expect(parsed.params.get('ingredientIds')).toBe(`${id},${second}`);
});
it.each([401, 403, 429, 503])(
  'PUB-U04 Detail/Profile preserve normalized %i and retry the same GET',
  async (status) => {
    const fetch = vi.fn().mockResolvedValue(response(null, status));
    vi.stubGlobal('fetch', fetch);
    const { rerender } = render(h(RecipeDetail, { slug: 'public-recipe' }));
    const alert = await screen.findByRole('alert');
    if (status === 401) expect(alert.textContent).toContain('Phiên đăng nhập');
    if (status === 403) expect(alert.textContent).toContain('không có quyền');
    if (status === 429) expect(alert.textContent).toContain('quá nhanh');
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(fetch.mock.calls[1][0]).toBe('/api/v1/recipes/public-recipe');
    rerender(h(PublicProfile, { userId: id }));
    const profileAlert = await screen.findByRole('alert');
    if (status === 429) expect(profileAlert.textContent).toContain('quá nhanh');
    if (status === 403)
      expect(profileAlert.textContent).toContain('không có quyền');
  },
);
it.each([
  'Ảnh bìa: An, CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/).',
  'Ảnh bước 12: Bình (CC BY 3.0).',
  'Ảnh minh họa: TheMealDB, Soup (ID 123) — https://www.themealdb.com/meal/123.',
  'Ảnh bìa và ảnh minh họa các bước nấu được tạo bằng AI.',
  'Ảnh minh họa các bước nấu được tạo bằng AI.',
  'Nguồn ảnh: Wikimedia Commons.',
])('removes only the image credit %s', (credit) => {
  const intro = 'Ninh 1.5 giờ. Dùng nóng với rau thơm.';
  expect(splitAttribution(intro + ' ' + credit)).toEqual({
    intro,
    attribution: credit,
  });
  expect(
    splitAttribution('Ninh 1.5 giờ. ' + credit + ' Dùng nóng với rau thơm.')
      .intro,
  ).toBe(intro);
  expect(splitAttribution(credit).intro).toBe('');
});

it('preserves cooking references to images and removes multiple credits', () => {
  const intro = 'Xếp rau như ảnh minh họa.\nXem ảnh bước 2 để cuốn bánh.';
  expect(splitAttribution(intro).intro).toBe(intro);
  expect(
    splitAttribution(
      intro + '\nẢnh bìa: An. Ảnh bước 2: Bình.\nNGUỒN ẢNH: TheMealDB',
    ).intro,
  ).toBe(intro);
  expect(splitAttribution(null).intro).toBe('');
});

it('PUB-U05 Detail renders category, sorted steps/ingredients and literal text safely', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url) =>
      response(
        url.includes('/categories')
          ? [{ id, name: 'Món Việt' }]
          : {
              title: '<img src=x onerror=alert(1)>',
              description:
                'Món ngon ngày lạnh. Ảnh bìa: An (CC BY 4.0). Nguồn ảnh: TheMealDB.',
              categoryId: id,
              author: { id: 'invalid', displayName: 'Author' },
              ingredients: [
                { order: 2, name: 'Sau', quantityText: 'vừa đủ' },
                { order: 1, name: 'Trước', quantity: 0, unit: 'g' },
              ],
              steps: [
                { order: 2, stepId: 'two', instruction: 'Bước sau' },
                { order: 1, stepId: 'one', instruction: 'Bước trước' },
              ],
            },
      ),
    ),
  );
  const { container } = render(h(RecipeDetail, { slug: 'public-recipe' }));
  await screen.findByRole('link', { name: 'Món Việt' });
  expect(container.querySelector('.recipe-description').textContent).toBe(
    'Món ngon ngày lạnh.',
  );
  expect(container.querySelector('.recipe-attribution')).toBeNull();
  expect(container.textContent).not.toMatch(/Nguồn ảnh|CC BY|TheMealDB/);
  expect(
    screen.getByRole('link', { name: 'Món Việt' }).getAttribute('href'),
  ).toBe('/recipes?category=' + id);
  expect(
    [...container.querySelectorAll('.ingredients li')].map(
      (e) => e.textContent,
    ),
  ).toEqual(['Trước0 g', 'Sauvừa đủ']);
  expect(container.querySelectorAll('.cooking-steps li').length).toBe(0);
  fireEvent.click(screen.getByRole('button', { name: /Xem hướng dẫn/i }));
  expect(
    [...container.querySelectorAll('.cooking-steps li')].map(
      (e) => e.textContent,
    ),
  ).toEqual(['Bước trước', 'Bước sau']);
  expect(container.querySelector('[onerror]')).toBeNull();
  expect(container.querySelector('.detail-author a')).toBeNull();
  expect(screen.queryByText('Chuẩn bị')).toBeNull();
});
it('PUB-U05b CommunityPostDetail displays post overview and prominent recipe link without full ingredients or steps', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      response({
        recipeId: '507f1f77bcf86cd799439012',
        slug: 'pho-bo-ha-noi',
        title: 'Phở bò Hà Nội',
        description:
          'Nước dùng trong ngọt thanh từ xương ống ninh 8 tiếng. Ảnh minh họa các bước nấu được tạo bằng AI. Ảnh bìa: TheMealDB.',
        author: { id: '507f1f77bcf86cd799439013', displayName: 'Bếp Hà Thành' },
        publishedAt: '2026-11-30T02:00:00.000Z',
        prepTimeMinutes: 20,
        cookTimeMinutes: 90,
        servings: 4,
        likesCount: 12,
        commentsCount: 3,
        ratingAverage: 4.8,
        ratingCount: 5,
        ingredients: [
          { order: 1, name: 'Xương ống bò', quantity: 1, unit: 'kg' },
        ],
        steps: [
          { order: 1, stepId: 's1', instruction: 'Chần xương qua nước sôi.' },
        ],
      }),
    ),
  );
  const { container } = render(
    h(CommunityPostDetail, { slug: 'pho-bo-ha-noi' }),
  );
  await screen.findByRole('heading', { name: 'Phở bò Hà Nội', level: 1 });
  expect(
    screen.getByText('Nước dùng trong ngọt thanh từ xương ống ninh 8 tiếng.'),
  ).toBeTruthy();
  expect(container.querySelector('.recipe-attribution')).toBeNull();
  expect(container.textContent).not.toMatch(/Nguồn ảnh|tạo bằng AI|TheMealDB/);
  const cta = screen.getByRole('link', { name: 'Xem công thức' });
  expect(cta.getAttribute('href')).toBe('/recipes/pho-bo-ha-noi');
  expect(screen.queryByText('Xương ống bò')).toBeNull();
  expect(screen.queryByText('Chần xương qua nước sôi.')).toBeNull();
});
it('PUB-U06 Profile renders only public fields and loads public follow and recipe data, with collections on demand', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(
    response({
      displayName: 'Bếp Việt',
      bio: '<script>secret</script>',
      email: 'private@example.test',
      role: 'admin',
      passwordHash: 'private-hash',
      preferences: { secret: true },
    }),
  );
  fetch.mockImplementation(async (url) =>
    url.endsWith('/follow-summary')
      ? response({ followers: 1, following: 0 })
      : response([]),
  );
  vi.stubGlobal('fetch', fetch);
  const { container } = render(h(PublicProfile, { userId: id }));
  await screen.findByRole('heading', { name: 'Bếp Việt' });
  expect(container.textContent).not.toContain('private@example');
  expect(container.textContent).not.toContain('private-hash');
  expect(container.querySelector('script')).toBeNull();
  expect(container.textContent).not.toContain('admin');
  await waitFor(() =>
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      '/api/v1/users/' + id,
      '/api/v1/users/' + id + '/follow-summary',
      '/api/v1/users/' + id + '/recipes?page=1&limit=12',
    ]),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Bộ sưu tập công khai' }));
  await screen.findByText('Chưa có bộ sưu tập.');
  expect(fetch.mock.calls.at(-1)[0]).toBe(
    '/api/v1/users/' + id + '/collections?page=1&limit=12',
  );
  expect(fetch.mock.calls.some(([url]) => url.includes('/me/'))).toBe(false);
});
it('PUB-U07 category page2 and ingredient limits expose real supported GETs', async () => {
  const categories = Array.from({ length: 100 }, (_, i) => ({
    id: i.toString(16).padStart(24, '0'),
    name: 'Danh mục ' + i,
  }));
  const fetch = vi.fn(async (url) =>
    response(
      url.includes('/categories')
        ? url.includes('page=2')
          ? [{ id, name: 'Danh mục trang hai' }]
          : categories
        : url.includes('/ingredients')
          ? Array.from(
              { length: url.includes('limit=40') ? 21 : 20 },
              (_, i) => ({
                id: i.toString(16).padStart(24, '0'),
                name: 'Nguyên liệu ' + i,
              }),
            )
          : [],
    ),
  );
  vi.stubGlobal('fetch', fetch);
  render(h(Explore, { search: '' }));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Tải thêm danh mục' }),
  );
  await screen.findByRole('option', { name: 'Danh mục trang hai' });
  expect(
    screen.getAllByRole('option').some((o) => o.textContent === 'Danh mục 0'),
  ).toBe(true);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Tải thêm nguyên liệu' }),
  );
  await screen.findByRole('checkbox', { name: 'Nguyên liệu 20' });
  expect(
    fetch.mock.calls.some(([url]) => url.endsWith('limit=100&page=2')),
  ).toBe(true);
  expect(
    fetch.mock.calls.some(([url]) => url.includes('ingredients?q=&limit=40')),
  ).toBe(true);
});
it('PUB-U07b ingredient limit stays expanded past initial 250ms debounce and resets only when search term changes', async () => {
  vi.useFakeTimers();
  try {
    const fetch = vi.fn(async (url) => {
      if (url.includes('/categories')) return response([]);
      if (url.includes('/ingredients')) {
        const params = new URL('http://local' + url).searchParams;
        const limit = Number(params.get('limit') || 20);
        const q = params.get('q') || '';
        const count = q ? 2 : limit === 40 ? 21 : 20;
        return response(
          Array.from({ length: count }, (_, i) => ({
            id: i.toString(16).padStart(24, '0'),
            name: (q ? q + ' ' : 'Nguyên liệu ') + i,
          })),
        );
      }
      return response([]);
    });
    vi.stubGlobal('fetch', fetch);
    render(h(Explore, { search: '' }));
    await act(async () => {
      await Promise.resolve();
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Tải thêm nguyên liệu' }),
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(
      screen.getByRole('checkbox', { name: 'Nguyên liệu 20' }),
    ).toBeTruthy();

    // Advance past the 250ms debounce window without changing the search term:
    // limit must NOT reset to 20 and Nguyên liệu 20 must remain visible.
    await act(async () => {
      vi.advanceTimersByTime(350);
      await Promise.resolve();
    });
    expect(
      screen.getByRole('checkbox', { name: 'Nguyên liệu 20' }),
    ).toBeTruthy();
    const ingredientUrlsBeforeSearch = fetch.mock.calls
      .map(([url]) => url)
      .filter((url) => url.includes('/ingredients'));
    expect(ingredientUrlsBeforeSearch).toEqual([
      '/api/v1/ingredients?q=&limit=20',
      '/api/v1/ingredients?q=&limit=40',
    ]);

    // Changing the search term must debounce and reset limit back to 20.
    fireEvent.change(screen.getByPlaceholderText('Tìm nguyên liệu'), {
      target: { value: 'Hành' },
    });
    await act(async () => {
      vi.advanceTimersByTime(260);
      await Promise.resolve();
    });
    expect(
      fetch.mock.calls.some(([url]) =>
        url.includes('/ingredients?q=H%C3%A0nh&limit=20'),
      ),
    ).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});
it('PUB-U08 invalid enum does not query recipes, preserves keyword for editing', async () => {
  const fetch = vi.fn().mockResolvedValue(response([]));
  vi.stubGlobal('fetch', fetch);
  render(h(Explore, { search: '?q=canh+rau&difficulty=invalid' }));
  expect(screen.getByRole('searchbox', { name: 'Tìm công thức' }).value).toBe(
    'canh rau',
  );
  expect(screen.getByRole('alert').textContent).toContain('Bộ lọc');
  await waitFor(() => expect(fetch.mock.calls.length).toBeGreaterThan(0));
  expect(fetch.mock.calls.some(([url]) => url.includes('/recipes'))).toBe(
    false,
  );
});
it('PUB-U09 public Home remains available when auth/me fails', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url) =>
      url.endsWith('/auth/me')
        ? response(null, 503)
        : url.endsWith('/health')
          ? response({ status: 'ready' })
          : response([]),
    ),
  );
  render(h(App));
  await screen.findByText('Chưa có công thức nào');
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
    'Hôm nay nấu món gì?',
  );
  expect(screen.queryByText('Khách ghé bếp')).toBeNull();
});

it('PUB-U10 respects Retry-After and never retries without a user action', async () => {
  vi.useFakeTimers();
  const retry = vi.fn();
  render(
    h(ErrorState, {
      error: { status: 429, retryAfterSeconds: 2 },
      onRetry: retry,
    }),
  );
  expect(screen.getByRole('button').disabled).toBe(true);
  fireEvent.click(screen.getByRole('button'));
  expect(retry).not.toHaveBeenCalled();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(2000);
  });
  expect(screen.getByRole('button').disabled).toBe(false);
  fireEvent.click(screen.getByRole('button'));
  expect(retry).toHaveBeenCalledOnce();
});

it('keeps a newly checked ingredient when removing a different applied ingredient', async () => {
  const options = [
    { id, name: 'Cà rốt' },
    { id: second, name: 'Đậu hũ' },
  ];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url) => response(url.includes('/ingredients') ? options : [])),
  );
  const search = '?ingredientIds=' + id + '&ingredientMatch=any';
  window.history.replaceState({}, '', '/recipes' + search);
  const view = render(h(Explore, { search }));
  const added = await screen.findByRole('checkbox', { name: 'Đậu hũ' });
  fireEvent.click(added);
  fireEvent.click(
    screen.getByRole('button', { name: 'Bỏ Cà rốt', exact: true }),
  );
  view.rerender(h(Explore, { search: window.location.search }));
  expect(screen.getByRole('checkbox', { name: 'Cà rốt' }).checked).toBe(false);
  expect(added.checked).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Áp dụng bộ lọc' }));
  expect(new URLSearchParams(window.location.search).get('ingredientIds')).toBe(
    second,
  );
});

it('scales only numeric quantities within the recipe serving range and keeps full calculation precision', () => {
  expect(scaleQuantity(400, 4, 6)).toBe(600);
  expect(scaleQuantity(0, 4, 1)).toBe(0);
  expect(scaleQuantity(1, 3, 1)).toBeCloseTo(1 / 3, 14);
  expect(scaleQuantity(null, 4, 12)).toBeNull();
  for (const args of [
    [1, 0, 2],
    [1, 2, 101],
    [1, 2, 1.5],
    [-1, 1, 2],
    [Infinity, 1, 2],
    [Number.MAX_VALUE, 1, 2],
  ])
    expect(() => scaleQuantity(...args)).toThrow(RangeError);
});
