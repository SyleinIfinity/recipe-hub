import { createElement as h } from 'react';
import { it, expect, vi, afterEach } from 'vitest';
import {
  cleanup,
  render,
  screen,
  fireEvent,
  within,
} from '@testing-library/react';
import { NetworkWorkspace } from '../src/features/community/network.js';
import { invalidateSecurity } from '../src/services/api.js';

afterEach(() => {
  cleanup();
  invalidateSecurity();
  vi.unstubAllGlobals();
});

it('marks an unavailable notification read without granting a link, and clears private rows when the session changes', async () => {
  let readAt = null;
  let nextSession = false;
  const cutoff = '2026-11-30T02:00:00.000Z';
  const item = {
    notificationId: 'abcdefabcdefabcdefabcdef',
    type: 'comment',
    createdAt: cutoff,
    href: null,
  };
  const json = (data, meta) => Response.json({ success: true, data, meta });
  const fetch = vi.fn(async (url, options) => {
    if (url.endsWith('/csrf')) return json({ csrfToken: 'csrf' });
    if (url.endsWith('/unread-count'))
      return json({ unreadCount: nextSession || readAt ? 0 : 1 });
    if (options.method === 'PATCH') {
      expect(options.headers['X-CSRF-Token']).toBe('csrf');
      expect(url).toContain(item.notificationId + '/read');
      readAt = cutoff;
      return new Response(null, { status: 204 });
    }
    if (nextSession) return new Promise(() => {});
    return json([{ ...item, readAt }], {
      page: 1,
      limit: 12,
      total: 1,
      cutoff,
    });
  });
  vi.stubGlobal('fetch', fetch);
  const view = render(
    h(NetworkWorkspace, { page: 'notifications', session: { revision: 1 } }),
  );
  const row = await screen.findByRole('listitem');
  expect(
    within(row).getByText('Nội dung của thông báo hiện không khả dụng.'),
  ).toBeTruthy();
  expect(within(row).queryByRole('link')).toBeNull();
  fireEvent.click(within(row).getByRole('button', { name: 'Đánh dấu đã đọc' }));
  await screen.findByText('Đã đọc', { exact: true });
  expect(
    screen.queryByRole('button', { name: 'Đánh dấu tất cả đã đọc' }),
  ).toBeNull();
  nextSession = true;
  view.rerender(
    h(NetworkWorkspace, { page: 'notifications', session: { revision: 2 } }),
  );
  expect(screen.queryByRole('listitem')).toBeNull();
  expect(
    screen.queryByRole('heading', { name: 'Bạn chưa có thông báo' }),
  ).toBeNull();
  expect(screen.getByRole('status')).toBeTruthy();
});
