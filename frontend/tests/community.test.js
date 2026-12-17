import { createElement as h } from 'react';
import { afterEach, it, expect, vi } from 'vitest';
import {
  render,
  screen,
  cleanup,
  fireEvent,
  waitFor,
} from '@testing-library/react';
import { Reviews } from '../src/features/community/reviews.js';
import { RecipePost } from '../src/features/community/post.js';
import { CollectionPicker } from '../src/features/collections.js';
import {
  InteractionScope,
  InteractionSession,
} from '../src/features/community/interactions.js';
import { CommentSection } from '../src/features/community/comments.js';
import { invalidateSecurity } from '../src/services/api.js';
import { listLocation } from '../src/app/library-location.js';
const recipe = {
  recipeId: 'abc123abc123abc123abc123',
  slug: 'canh-gung',
  title: 'Canh gừng',
  summary: 'Canh rau củ',
  author: { id: '123123123123123123123123', displayName: 'An' },
  interactionSummary: { favoriteCount: 3, commentCount: 2 },
};
afterEach(() => {
  cleanup();
  invalidateSecurity();
  vi.unstubAllGlobals();
});
function post(session) {
  return h(
    InteractionScope,
    { session, recipes: [recipe] },
    h(RecipePost, { session, recipe }),
  );
}
it.each([
  [true, true],
  [true, false],
  [false, true],
  [false, false],
])(
  'renders independent membership favorited=%s saved=%s from one batch',
  async (favorited, saved) => {
    const fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          success: true,
          data: [{ recipeId: recipe.recipeId, favorited, saved }],
        }),
        { headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetch);
    render(
      post({
        status: 'authenticated',
        revision: 1,
        body: { data: { id: 'reader' } },
      }),
    );
    expect(
      screen
        .getByRole('button', { name: 'Kiểm tra lượt thích…' })
        .getAttribute('aria-pressed'),
    ).toBeNull();
    await screen.findByRole('button', {
      name: favorited ? 'Đã thích' : 'Thích',
      pressed: favorited,
    });
    expect(
      screen.getByRole('button', {
        name: saved ? 'Đã lưu' : 'Lưu',
        pressed: saved,
      }),
    ).toBeTruthy();
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      '/api/v1/me/recipe-interactions?recipeIds=' + recipe.recipeId,
    ]);
    expect(screen.queryByRole('link', { name: 'Chỉnh sửa' })).toBeNull();
  },
);
it('guest reads the post and can return to it after signing in', () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const { container } = render(post({ status: 'guest' }));
  expect(screen.getByRole('heading', { name: recipe.title })).toBeTruthy();
  expect(
    screen
      .getByRole('link', { name: 'Đăng nhập để thích' })
      .getAttribute('href'),
  ).toContain('returnTo=%2Frecipes%2Fcanh-gung');
  expect(container.querySelector('.post-avatar').textContent).toBe('A');
  expect(fetch).not.toHaveBeenCalled();
});
it('parses only bounded library pages and supported tabs', () => {
  expect(listLocation('?tab=saved&page=2', true)).toEqual({
    tab: 'saved',
    page: 2,
  });
  for (const query of [
    '?tab=private',
    '?tab=saved&tab=draft',
    '?page=0',
    '?userId=other',
  ])
    expect(listLocation(query, true)).toBeNull();
});

const reply = (data, meta) =>
  new Response(JSON.stringify({ success: true, data, meta }), {
    headers: { 'Content-Type': 'application/json' },
  });
const account = (id, revision = 1) => ({
  status: 'authenticated',
  revision,
  body: { data: { id } },
});
it.each([
  'Ảnh minh họa: TheMealDB, https://example.com/recipe',
  'Ảnh bìa và ảnh minh họa các bước nấu được tạo bằng AI.',
  'Ảnh minh họa các bước nấu được tạo bằng AI.',
])('removes a truncated community credit starting with %s', (credit) => {
  const intro = 'Món canh thanh mát. '.repeat(9).trim();
  const summary = (intro + ' ' + credit).slice(0, 200);
  const { container } = render(
    h(RecipePost, { recipe: { ...recipe, summary } }),
  );
  expect(container.querySelector('.post-copy p').textContent).toBe(intro);
});

it('offers a dedicated icon button for the collection dialog', () => {
  render(h(CollectionPicker, { recipe, session: account('reader') }));
  const trigger = screen.getByRole('button', { name: 'Thêm vào bộ sưu tập' });
  expect(trigger.classList.contains('collection-picker-trigger')).toBe(true);
  expect(trigger.classList.contains('text-link')).toBe(false);
  expect(trigger.querySelector('svg[aria-hidden="true"] path')).toBeTruthy();
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
});

it.each([
  ['favorited', 'Thích', 'Đã thích', 'Kiểm tra lượt thích…', 'Đang cập nhật…'],
  ['saved', 'Lưu', 'Đã lưu', 'Kiểm tra đã lưu…', 'Đang lưu…'],
])(
  'keeps the %s label and sizer in place during reads and writes',
  async (kind, inactive, active, checking, pending) => {
    const member = {
      recipeId: recipe.recipeId,
      saved: false,
      favorited: false,
    };
    let finish;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url, init) => {
        if (url.endsWith('/csrf')) return reply({ csrfToken: 'test' });
        if (url.endsWith('/recipes/' + recipe.slug)) return reply(recipe);
        if (init.method === 'PUT') {
          await new Promise((resolve) => {
            finish = resolve;
          });
          member[kind] = true;
          return reply(member);
        }
        return reply([member]);
      }),
    );
    render(post(account('reader')));
    const button = screen.getByRole('button', { name: checking, busy: true });
    const label = button.querySelector(
      '.action-label > span:not([aria-hidden])',
    );
    const sizer = button.querySelector('.action-label > [aria-hidden="true"]');
    expect(sizer.textContent).toBe(active);
    expect(label.textContent).toBe(inactive);
    expect(
      await screen.findByRole('button', { name: inactive, pressed: false }),
    ).toBe(button);
    fireEvent.click(button);
    await waitFor(() => expect(finish).toBeTypeOf('function'));
    expect(screen.getByRole('button', { name: pending, busy: true })).toBe(
      button,
    );
    expect(button.disabled).toBe(true);
    expect(label.textContent).toBe(inactive);
    finish();
    expect(
      await screen.findByRole('button', {
        name: active,
        pressed: true,
        busy: false,
      }),
    ).toBe(button);
    expect(label.textContent).toBe(active);
    expect(button.contains(sizer)).toBe(true);
  },
);

it('discards old membership when a second account opens the same post', async () => {
  const id = recipe.recipeId;
  let release;
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      reply([{ recipeId: id, saved: true, favorited: true }]),
    )
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
  vi.stubGlobal('fetch', fetch);
  const ui = render(post(account('first')));
  await screen.findByRole('button', { name: 'Đã lưu', pressed: true });
  ui.rerender(post(account('second', 2)));
  expect(screen.queryByRole('button', { name: 'Đã lưu' })).toBeNull();
  expect(
    screen.getByRole('button', { name: 'Kiểm tra đã lưu…' }).disabled,
  ).toBe(true);
  release(reply([{ recipeId: id, saved: false, favorited: false }]));
  await screen.findByRole('button', { name: 'Lưu', pressed: false });
});
it('locks both controls during a write and re-reads membership after a lost response', async () => {
  let failWrite,
    reads = 0;
  const fetch = vi.fn(async (url, init) => {
    if (url.endsWith('/csrf')) return reply({ csrfToken: 'test' });
    if (init.method === 'PUT')
      return new Promise((_, reject) => {
        failWrite = reject;
      });
    reads++;
    return reply([
      { recipeId: recipe.recipeId, saved: reads > 1, favorited: false },
    ]);
  });
  vi.stubGlobal('fetch', fetch);
  render(post(account('first')));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Lưu', pressed: false }),
  );
  await waitFor(() => expect(failWrite).toBeTypeOf('function'));
  expect(screen.getByRole('button', { name: 'Đang lưu…' }).disabled).toBe(true);
  expect(screen.getByRole('button', { name: 'Thích' }).disabled).toBe(true);
  failWrite(new Error('Disconnected'));
  await screen.findByRole('button', { name: 'Đã lưu', pressed: true });
  expect(
    fetch.mock.calls.filter(([, init]) => init.method === 'PUT'),
  ).toHaveLength(1);
});
it('keeps an uncertain comment and uses its original key to confirm the same intent', async () => {
  const actor = account('123123123123123123123123');
  const writes = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, init) => {
      if (url.endsWith('/csrf')) return reply({ csrfToken: 'test' });
      if (init.method === 'POST') {
        writes.push(init);
        if (writes.length === 1) throw new Error('Lost response');
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              recipeId: recipe.recipeId,
              commentId: recipe.author.id,
              parentId: null,
            },
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return reply([], { total: 0, page: 1, limit: 8 });
    }),
  );
  const section = (open) =>
    h(
      InteractionSession,
      { session: actor },
      open && h(CommentSection, { session: actor, recipe }),
    );
  const view = render(section(true));
  let field = screen.getByLabelText('Nội dung bình luận');
  fireEvent.change(field, { target: { value: 'Xin cảm ơn!' } });
  fireEvent.click(screen.getByRole('button', { name: 'Gửi bình luận' }));
  await screen.findByText(/Chưa xác nhận được lần gửi/);
  expect(field.value).toBe('Xin cảm ơn!');
  view.rerender(section(false));
  view.rerender(section(true));
  field = screen.getByLabelText('Nội dung bình luận');
  expect(field.value).toBe('Xin cảm ơn!');
  fireEvent.submit(field.closest('form'));
  await waitFor(() => expect(field.value).toBe(''));
  expect(writes).toHaveLength(2);
  expect(writes[0].headers['Idempotency-Key']).toBe(
    writes[1].headers['Idempotency-Key'],
  );
});

it('preserves a reply draft and loaded roots when an inserted root shifts offsets', async () => {
  const actor = account(recipe.author.id);
  const roots = Array.from({ length: 9 }, (_, i) => ({
    commentId: String(i + 1).padStart(24, '0'),
    parentId: null,
    content: 'Bình luận ' + i,
    author: recipe.author,
    version: 1,
    replyCount: 0,
  }));
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, init) => {
      if (url.endsWith('/csrf')) return reply({ csrfToken: 'test' });
      if (init.method === 'POST') {
        const row = {
          ...roots[0],
          commentId: recipe.recipeId,
          content: 'Mới',
          recipeId: recipe.recipeId,
        };
        roots.unshift(row);
        return new Response(JSON.stringify({ success: true, data: row }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      const page = Number(new URL(url, 'http://test').searchParams.get('page'));
      return reply(roots.slice((page - 1) * 8, page * 8), {
        page,
        limit: 8,
        total: roots.length,
      });
    }),
  );
  render(h(CommentSection, { recipe, session: actor }));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Tải thêm bình luận' }),
  );
  await screen.findByText('Bình luận 8');
  fireEvent.click(screen.getAllByRole('button', { name: 'Trả lời' })[7]);
  fireEvent.change(screen.getByLabelText('Nội dung phản hồi'), {
    target: { value: 'Đang viết' },
  });
  fireEvent.change(screen.getByLabelText('Nội dung bình luận'), {
    target: { value: 'Mới' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Gửi bình luận' }));
  await screen.findByText('Mới');
  expect(screen.getByLabelText('Nội dung phản hồi').value).toBe('Đang viết');
  expect(screen.getAllByText('Bình luận 8')).toHaveLength(1);
});

it('does not expose another session’s reply or root draft', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => reply([], { total: 0 })),
  );
  const section = (session) =>
    h(InteractionSession, { session }, h(CommentSection, { session, recipe }));
  const view = render(section(account('first')));
  fireEvent.change(screen.getByLabelText('Nội dung bình luận'), {
    target: { value: 'Chỉ cho người thứ nhất' },
  });
  view.rerender(section(account('second', 2)));
  await screen.findByText('Chưa có bình luận nào.');
  expect(screen.getByLabelText('Nội dung bình luận').value).toBe('');
});

it('keeps an edit draft while a different thread changes and reads conflicts by ID', async () => {
  const writer = recipe.author;
  const rows = [1, 2].map((n) => ({
    commentId: String(n).padStart(24, '0'),
    recipeId: recipe.recipeId,
    parentId: null,
    author: writer,
    content: 'Ý kiến ' + n,
    version: 0,
    replyCount: 0,
  }));
  let detailReads = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, init) => {
      if (url.endsWith('/csrf')) return reply({ csrfToken: 'test' });
      if (init.method === 'PATCH')
        return new Response(
          JSON.stringify({
            success: false,
            error: { code: 'VERSION_CONFLICT' },
          }),
          { status: 409, headers: { 'Content-Type': 'application/json' } },
        );
      if (init.method === 'POST') {
        rows[1].replyCount = 1;
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              recipeId: recipe.recipeId,
              commentId: recipe.author.id,
              parentId: rows[1].commentId,
            },
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/comments/' + rows[0].commentId)) {
        detailReads++;
        return reply({ ...rows[0], content: 'Mới trên máy chủ', version: 2 });
      }
      return url.includes('scope=replies')
        ? reply([], { total: 0 })
        : reply(rows, { total: 2 });
    }),
  );
  render(h(CommentSection, { recipe, session: account(writer.id) }));
  fireEvent.click((await screen.findAllByRole('button', { name: 'Sửa' }))[0]);
  fireEvent.change(screen.getByLabelText('Nội dung chỉnh sửa'), {
    target: { value: 'Giữ nội dung này' },
  });
  fireEvent.click(screen.getAllByRole('button', { name: 'Trả lời' })[1]);
  fireEvent.change(screen.getByLabelText('Nội dung phản hồi'), {
    target: { value: 'Phản hồi riêng' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Gửi phản hồi' }));
  await screen.findByText('Đã gửi phản hồi.');
  expect(screen.getByLabelText('Nội dung chỉnh sửa').value).toBe(
    'Giữ nội dung này',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
  await screen.findByText('Mới trên máy chủ');
  expect(detailReads).toBe(1);
  expect(screen.getByLabelText('Nội dung chỉnh sửa').value).toBe(
    'Giữ nội dung này',
  );
});

it('reconciles two open threads and their loaded reply pages without losing an active edit', async () => {
  const actor = account(recipe.author.id);
  const row = (n, parentId = null) => ({
    commentId: n.toString(16).padStart(24, '0'),
    recipeId: recipe.recipeId,
    parentId,
    content: 'Dòng ' + n,
    author: recipe.author,
    version: 0,
    replyCount: 0,
  });
  const roots = [row(1), row(2)];
  roots.forEach((r) => (r.replyCount = 9));
  const replies = Object.fromEntries(
    roots.map((r, i) => [
      r.commentId,
      Array.from({ length: 9 }, (_, j) => row(10 + i * 10 + j, r.commentId)),
    ]),
  );
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, init) => {
      if (url.endsWith('/csrf')) return reply({ csrfToken: 'test' });
      if (init.method === 'POST') {
        const added = row(99);
        roots.unshift(added);
        return new Response(JSON.stringify({ success: true, data: added }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      const params = new URL(url, 'http://test').searchParams;
      const rows = replies[params.get('parentId')] || roots,
        page = Number(params.get('page'));
      return reply(rows.slice((page - 1) * 8, page * 8), {
        total: rows.length,
        page,
      });
    }),
  );
  render(
    h(
      InteractionSession,
      { session: actor },
      h(CommentSection, { session: actor, recipe }),
    ),
  );
  for (const button of await screen.findAllByRole('button', {
    name: 'Xem 9 phản hồi',
  }))
    fireEvent.click(button);
  await waitFor(() =>
    expect(
      screen.getAllByRole('button', { name: 'Tải thêm phản hồi' }),
    ).toHaveLength(2),
  );
  for (const button of screen.getAllByRole('button', {
    name: 'Tải thêm phản hồi',
  }))
    fireEvent.click(button);
  const last = await screen.findByText('Dòng 28');
  fireEvent.click(
    [...last.closest('li').querySelectorAll('button')].find(
      (b) => b.textContent === 'Sửa',
    ),
  );
  fireEvent.change(screen.getByLabelText('Nội dung chỉnh sửa'), {
    target: { value: 'Bản sửa ở trang 2' },
  });
  fireEvent.change(screen.getByLabelText('Nội dung bình luận'), {
    target: { value: 'Dòng 99' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Gửi bình luận' }));
  await screen.findByText('Dòng 99', { selector: 'p' });
  expect(
    screen.getAllByRole('button', { name: 'Thu gọn phản hồi', expanded: true }),
  ).toHaveLength(2);
  expect(screen.getByText('Dòng 18')).toBeTruthy();
  expect(screen.getByLabelText('Nội dung chỉnh sửa').value).toBe(
    'Bản sửa ở trang 2',
  );
});

it('keeps one pending reply across close/reopen and ignores its late response after a session change', async () => {
  const parent = {
    commentId: recipe.author.id,
    parentId: null,
    author: recipe.author,
    content: 'Gốc',
    version: 0,
    replyCount: 0,
  };
  let release;
  const writes = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, init) => {
      if (url.endsWith('/csrf')) return reply({ csrfToken: 'test' });
      if (init.method === 'POST') {
        writes.push(init);
        return new Promise((resolve) => {
          release = resolve;
        });
      }
      return reply([parent], { total: 1 });
    }),
  );
  const section = (session, open) =>
    h(
      InteractionSession,
      { session },
      open && h(CommentSection, { session, recipe }),
    );
  const first = account('first');
  const view = render(section(first, true));
  fireEvent.click(await screen.findByRole('button', { name: 'Trả lời' }));
  const field = screen.getByLabelText('Nội dung phản hồi');
  fireEvent.change(field, { target: { value: 'Chưa xác nhận' } });
  fireEvent.submit(field.form);
  fireEvent.submit(field.form);
  await waitFor(() => expect(writes).toHaveLength(1));
  view.rerender(section(first, false));
  view.rerender(section(first, true));
  fireEvent.click(await screen.findByRole('button', { name: 'Trả lời' }));
  expect(screen.getByRole('button', { name: 'Đang gửi…' }).disabled).toBe(true);
  view.rerender(section(account('second', 2), true));
  release(
    new Response(
      JSON.stringify({
        success: true,
        data: {
          recipeId: recipe.recipeId,
          commentId: recipe.recipeId,
          parentId: parent.commentId,
        },
      }),
      { status: 201, headers: { 'Content-Type': 'application/json' } },
    ),
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Trả lời' }));
  expect(screen.getByLabelText('Nội dung phản hồi').value).toBe('');
  expect(screen.queryByText('Đã gửi phản hồi.')).toBeNull();
  expect(writes).toHaveLength(1);
});

it('starts a second edit from the confirmed content and version', async () => {
  const session = account(recipe.author.id);
  let row = {
    commentId: recipe.author.id,
    recipeId: recipe.recipeId,
    parentId: null,
    author: recipe.author,
    content: 'Ban đầu',
    version: 0,
    replyCount: 0,
  };
  const writes = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, init) => {
      if (url.endsWith('/csrf')) return reply({ csrfToken: 'test' });
      if (init.method === 'PATCH') {
        const body = JSON.parse(init.body);
        writes.push(body);
        row = { ...row, content: body.content, version: row.version + 1 };
        return reply(row);
      }
      return reply([row], { total: 1 });
    }),
  );
  render(
    h(InteractionSession, { session }, h(CommentSection, { session, recipe })),
  );
  for (const content of ['Lần sửa thứ nhất', 'Lần sửa thứ hai']) {
    fireEvent.click(await screen.findByRole('button', { name: 'Sửa' }));
    const field = screen.getByLabelText('Nội dung chỉnh sửa');
    expect(field.value).toBe(row.content);
    fireEvent.change(field, { target: { value: content } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    await screen.findByText(content, { selector: '.comment-text' });
  }
  expect(writes.map((w) => w.version)).toEqual([0, 1]);
});

it('reads back a review after a lost receipt, retains the draft offline and never resends the PUT', async () => {
  let stored = { state: 'none' },
    reads = 0,
    writes = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, options) => {
      if (url.endsWith('/auth/csrf')) return reply({ csrfToken: 'test' });
      if (url.includes('/reviews?'))
        return reply([], { page: 1, total: 0, limit: 5 });
      if (options.method === 'PUT') {
        writes++;
        stored = { state: 'active', ...JSON.parse(options.body) };
        throw new TypeError('simulated lost receipt');
      }
      if (++reads === 2) throw new TypeError('offline');
      return reply(stored);
    }),
  );
  render(
    h(Reviews, { recipe, session: account('reader'), unavailable: vi.fn() }),
  );
  fireEvent.click(await screen.findByLabelText('4 sao'));
  const input = screen.getByLabelText('Nhận xét (không bắt buộc)');
  fireEvent.change(input, { target: { value: 'Vừa miệng.' } });
  fireEvent.click(screen.getByRole('button', { name: 'Lưu đánh giá' }));
  const retry = await screen.findByRole('button', {
    name: 'Kiểm tra trên máy chủ',
  });
  expect(input.value).toBe('Vừa miệng.');
  fireEvent.click(retry);
  await screen.findByText('Đã lưu đánh giá.');
  expect(writes).toBe(1);
  expect(reads).toBe(3);
});
