import { createElement as h } from 'react';
import { afterEach, it, expect, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { Shopping } from '../src/features/cooking/shopping.js';
import { invalidateSecurity } from '../src/services/api.js';

const session = { revision: 1, body: { data: { id: 'buyer' } } };
const list = {
  listId: 'aa11aa11aa11aa11aa11aa11',
  name: 'Đi chợ thứ Bảy',
  sourceWeek: '2026-11-30',
  status: 'active',
  version: 1,
  items: [],
};
function response(data, status = 200) {
  return new Response(
    JSON.stringify(
      status < 400
        ? { success: true, data }
        : {
            success: false,
            error: { code: 'VERSION_CONFLICT', message: 'Reload' },
          },
    ),
    { status, headers: { 'Content-Type': 'application/json' } },
  );
}
afterEach(() => {
  cleanup();
  invalidateSecurity();
  vi.unstubAllGlobals();
});
it('preserves a manual item draft when a version conflict requires reading the latest shopping list', async () => {
  let version = 1;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, options) => {
      if (url.endsWith('/csrf')) return response({ csrfToken: 'token' });
      if (options.method === 'POST') {
        version++;
        return response(null, 409);
      }
      return response({ ...list, version });
    }),
  );
  render(h(Shopping, { session, id: list.listId }));
  await screen.findByRole('heading', { name: list.name });
  expect(screen.queryByLabelText('Tên mặt hàng')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Thêm mặt hàng' }));
  fireEvent.change(screen.getByLabelText('Tên mặt hàng'), {
    target: { value: 'Hạt điều' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Lưu mặt hàng' }));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Tải lại bản trên máy chủ' }),
  );
  expect((await screen.findByLabelText('Tên mặt hàng')).value).toBe('Hạt điều');
  expect(screen.getByRole('button', { name: 'Lưu mặt hàng' }).disabled).toBe(
    true,
  );
  fireEvent.click(
    screen.getByRole('button', { name: 'Đã đối chiếu danh sách' }),
  );
  expect(screen.getByRole('button', { name: 'Lưu mặt hàng' }).disabled).toBe(
    false,
  );
});

it('invalidates a stale resync preview and requires a fresh fingerprint and a new confirmation', async () => {
  let previews = 0;
  const applied = [];
  const http = vi.fn(async (url, opts) => {
    if (url.endsWith('/csrf')) return response({ csrfToken: 'token' });
    if (url.endsWith('/preview')) {
      previews++;
      return response({
        version: list.version,
        planVersion: previews,
        fingerprint: 'preview-' + previews,
        changes: [],
        manualCount: 0,
      });
    }
    if (url.endsWith('/apply')) {
      applied.push(JSON.parse(opts.body));
      return applied.length === 1
        ? response(null, 409)
        : response({ ...list, version: 2 });
    }
    return response(list);
  });
  vi.stubGlobal('fetch', http);
  render(h(Shopping, { session, id: list.listId }));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Xem trước đồng bộ' }),
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Áp dụng thay đổi' }),
  );
  expect(await screen.findByRole('alert')).toHaveProperty(
    'textContent',
    'Danh sách hoặc thực đơn nguồn có thể đã thay đổi. Tải lại rồi xem trước lần nữa.',
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Tải lại bản trên máy chủ' }),
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Xem trước đồng bộ' }),
  );
  const apply = await screen.findByRole('button', { name: 'Áp dụng thay đổi' });
  expect(applied).toHaveLength(1);
  fireEvent.click(apply);
  await screen.findByRole('button', { name: 'Xem trước đồng bộ' });
  expect(applied).toEqual([
    { version: 1, fingerprint: 'preview-1' },
    { version: 1, fingerprint: 'preview-2' },
  ]);
});

it('clears private manual input when the session changes on the same shopping detail', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => response(list)),
  );
  const { rerender } = render(h(Shopping, { session, id: list.listId }));
  fireEvent.click(await screen.findByRole('button', { name: 'Thêm mặt hàng' }));
  fireEvent.change(screen.getByLabelText('Tên mặt hàng'), {
    target: { value: 'Trà riêng' },
  });
  rerender(
    h(Shopping, {
      session: { revision: 2, body: { data: { id: 'another' } } },
      id: list.listId,
    }),
  );
  await screen.findByRole('button', { name: 'Thêm mặt hàng' });
  expect(screen.queryByDisplayValue('Trà riêng')).toBeNull();
});

it('lets the owner correct a failed manual item and reflects purchased and retained items from the confirmed response', async () => {
  const existing = [
    {
      itemId: 'old',
      name: 'Đậu xanh',
      purchased: true,
      quantity: 1,
      unit: 'gói',
      group: 'Đậu',
      sourceType: 'retained',
    },
    {
      itemId: 'source',
      name: 'Bí đỏ',
      purchased: false,
      quantity: 400,
      unit: 'g',
      group: 'Rau củ',
      sourceType: 'generated',
    },
  ];
  const payloads = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, opts) => {
      if (url.endsWith('/csrf')) return response({ csrfToken: 'token' });
      if (opts.method !== 'POST') return response({ ...list, items: existing });
      payloads.push(JSON.parse(opts.body));
      if (payloads.length === 1)
        return new Response(
          JSON.stringify({
            success: false,
            error: { code: 'VALIDATION_ERROR', message: 'Invalid name' },
          }),
          { status: 422, headers: { 'Content-Type': 'application/json' } },
        );
      return response(
        {
          ...list,
          version: 2,
          items: [
            ...existing,
            {
              ...payloads[1].manual,
              itemId: 'new',
              purchased: false,
              sourceType: 'manual',
            },
          ],
        },
        201,
      );
    }),
  );
  render(h(Shopping, { session, id: list.listId }));
  expect(
    (await screen.findByRole('checkbox', { name: 'Đậu xanh' })).checked,
  ).toBe(true);
  expect(screen.queryByRole('button', { name: 'Sửa Bí đỏ' })).toBeNull();
  expect(screen.getByText('Đã giữ lại khi đồng bộ')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Thêm mặt hàng' }));
  fireEvent.change(screen.getByLabelText('Tên mặt hàng'), {
    target: { value: '<Trà>' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Lưu mặt hàng' }));
  await screen.findByText('Kiểm tra lại các trường và giới hạn đã nhập.');
  expect(screen.getByLabelText('Tên mặt hàng').value).toBe('<Trà>');
  fireEvent.change(screen.getByLabelText('Tên mặt hàng'), {
    target: { value: 'Trà xanh' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Lưu mặt hàng' }));
  expect(
    (await screen.findByRole('checkbox', { name: 'Trà xanh' })).checked,
  ).toBe(false);
  expect(screen.getByText('Đã mua 1/3 mục')).toBeTruthy();
  expect(payloads.map((p) => [p.version, p.manual.name])).toEqual([
    [1, '<Trà>'],
    [1, 'Trà xanh'],
  ]);
  fireEvent.click(screen.getByRole('button', { name: 'Đã mua' }));
  expect(screen.queryByRole('checkbox', { name: 'Trà xanh' })).toBeNull();
  expect(screen.getByRole('checkbox', { name: 'Đậu xanh' }).checked).toBe(true);
  expect(screen.getByText('Đã mua 1/3 mục')).toBeTruthy();
});
