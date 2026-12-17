import { amount } from '../src/features/cooking/quantity.js';
import { act, createElement as h } from 'react';
import { afterEach, it, expect, vi } from 'vitest';
import {
  waitFor,
  render,
  screen,
  cleanup,
  fireEvent,
} from '@testing-library/react';
import { Shopping } from '../src/features/cooking/shopping.js';
import { invalidateSecurity } from '../src/services/api.js';
import * as api from '../src/services/api.js';
import { confirmNavigation } from '../src/app/router.js';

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
  fireEvent.change(screen.getByLabelText('Số lượng'), {
    target: { value: '2.75' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Lưu mặt hàng' }));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Tải lại bản trên máy chủ' }),
  );
  expect((await screen.findByLabelText('Tên mặt hàng')).value).toBe('Hạt điều');
  expect(screen.getByLabelText('Số lượng').valueAsNumber).toBe(2.75);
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
  expect(warnsOnReload()).toBe(true);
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

function warnsOnReload() {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}
const milk = {
  itemId: 'milk',
  name: 'Sữa tươi',
  quantity: 1,
  unit: 'lít',
  sourceType: 'manual',
  purchased: false,
};
it('QA-008 protects an outstanding write, serializes rapid checks and clears warnings after confirmation', async () => {
  const pending = [];
  const writes = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, opts) => {
      if (url.endsWith('/csrf')) return response({ csrfToken: 'token' });
      if (opts.method === 'PATCH') {
        writes.push(JSON.parse(opts.body));
        return new Promise((resolve) => pending.push(resolve));
      }
      return response({ ...list, items: [milk] });
    }),
  );
  render(h(Shopping, { session, id: list.listId }));
  const checkbox = await screen.findByRole('checkbox');
  expect(warnsOnReload()).toBe(false);
  for (const [index, purchased] of [true, false].entries()) {
    fireEvent.click(checkbox);
    fireEvent.click(checkbox);
    await waitFor(() => expect(pending).toHaveLength(1));
    expect(checkbox.disabled).toBe(true);
    expect(warnsOnReload()).toBe(true);
    pending.shift()(
      response({
        ...list,
        version: index + 2,
        items: [{ ...milk, purchased }],
      }),
    );
    await waitFor(() => expect(checkbox.checked).toBe(purchased));
    expect(warnsOnReload()).toBe(false);
    expect(confirmNavigation()).toBe(true);
  }
  expect(writes).toEqual([
    { version: 1, purchased: true },
    { version: 2, purchased: false },
  ]);
});
it('QA-008 keeps the leave guard after response loss until the server list is read again', async () => {
  let lost = false;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, opts) => {
      if (url.endsWith('/csrf')) return response({ csrfToken: 'token' });
      if (opts.method === 'PATCH') {
        lost = true;
        throw new TypeError('response lost');
      }
      return response({
        ...list,
        version: lost ? 2 : 1,
        items: [{ ...milk, purchased: lost }],
      });
    }),
  );
  render(h(Shopping, { session, id: list.listId }));
  fireEvent.click(await screen.findByRole('checkbox'));
  const reload = await screen.findByRole('button', {
    name: 'Tải lại bản trên máy chủ',
  });
  expect(warnsOnReload()).toBe(true);
  fireEvent.click(reload);
  expect(warnsOnReload()).toBe(true);
  expect((await screen.findByRole('checkbox')).checked).toBe(true);
  expect(warnsOnReload()).toBe(false);
});
it('QA-008 clears the leave guard in the acknowledgement turn before another render', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => response(list)),
  );
  render(h(Shopping, { session, id: list.listId }));
  fireEvent.click(await screen.findByRole('button', { name: 'Thêm mặt hàng' }));
  fireEvent.change(screen.getByLabelText('Tên mặt hàng'), {
    target: { value: milk.name },
  });
  const receipt = Promise.withResolvers();
  const post = vi.spyOn(api, 'requestApi').mockReturnValueOnce(receipt.promise);
  try {
    fireEvent.click(screen.getByRole('button', { name: 'Lưu mặt hàng' }));
    expect(post).toHaveBeenCalledTimes(1);
    expect(warnsOnReload()).toBe(true);
    let warned;
    await act(async () => {
      receipt.resolve({
        http: { status: 201 },
        data: { ...list, version: 2, items: [milk] },
      });
      await receipt.promise;
      warned = warnsOnReload();
    });
    expect(warned).toBe(false);
    await screen.findByRole('checkbox');
    expect(warnsOnReload()).toBe(false);
  } finally {
    post.mockRestore();
  }
});

it.each([
  [266.666666666667, 'g', '266,67 g'],
  [1.33333333333333, 'quả', '1,33 quả'],
  [0.666666666666667, 'củ', '0,67 củ'],
  [2, 'kg', '2 kg'],
  [0.00000001, 'g', '< 0,01 g'],
  [0, 'ml', '0 ml'],
  [1500, 'g', '1,5 kg'],
  [1250, 'ml', '1,25 lít'],
])(
  'QA-006 presents %s %s without mutating the snapshot',
  (quantity, unit, expected) => {
    const row = Object.freeze({ quantity, unit, sourceType: 'generated' });
    expect(amount(row)).toBe(expected);
  },
);

it('QA-006 keeps source precision when editing only the name, including after reload', async () => {
  const quantity = 2 / 3;
  let current = {
    ...list,
    items: [
      { ...milk, quantity },
      {
        ...milk,
        sourceType: 'generated',
        itemId: 'other',
        name: 'Cà chua',
        quantity: 1500,
        unit: 'g',
        group: '',
      },
    ],
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, opts) => {
      if (url.endsWith('/csrf')) return response({ csrfToken: 'token' });
      if (opts.method === 'PATCH') {
        const { manual } = JSON.parse(opts.body);
        current = {
          ...current,
          version: 2,
          items: [{ ...current.items[0], ...manual }, current.items[1]],
        };
      }
      return response(current);
    }),
  );
  const show = () => render(h(Shopping, { session, id: list.listId }));
  const view = show();
  await screen.findByText('0,67 lít');
  expect(
    screen.getByRole('heading', { name: 'Rau củ & trái cây' }),
  ).toBeTruthy();
  expect(screen.getByText('1,5 kg')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Sửa Sữa tươi' }));
  expect(screen.getByLabelText('Số lượng').valueAsNumber).toBe(0.67);
  fireEvent.change(screen.getByLabelText('Tên mặt hàng'), {
    target: { value: 'Sữa bò' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Lưu mặt hàng' }));
  await screen.findByRole('checkbox', { name: 'Sữa bò' });
  expect(current.items[0].quantity).toBe(quantity);
  view.unmount();
  show();
  await screen.findByText('0,67 lít');
  expect(screen.getByRole('checkbox', { name: 'Sữa bò' })).toBeTruthy();
});

it('QA-008 ignores a delayed response from the previous shopping detail', async () => {
  const first = Promise.withResolvers();
  const other = {
    ...list,
    listId: 'bb11bb11bb11bb11bb11bb11',
    name: 'Tuần sau',
    items: [milk],
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, opts) => {
      if (url.endsWith('/csrf')) return response({ csrfToken: 'token' });
      if (opts.method === 'PATCH') return first.promise;
      return response(
        url.endsWith(other.listId) ? other : { ...list, items: [milk] },
      );
    }),
  );
  const view = render(h(Shopping, { session, id: list.listId }));
  fireEvent.click(await screen.findByRole('checkbox'));
  await waitFor(() =>
    expect(fetch.mock.calls.some(([, opts]) => opts.method === 'PATCH')).toBe(
      true,
    ),
  );
  view.rerender(h(Shopping, { session, id: other.listId }));
  await screen.findByText(other.name);
  fireEvent.click(screen.getByRole('button', { name: 'Thêm mặt hàng' }));
  fireEvent.change(screen.getByLabelText('Tên mặt hàng'), {
    target: { value: 'Cà rốt' },
  });
  await act(async () =>
    first.resolve(
      response({ ...list, version: 2, items: [{ ...milk, purchased: true }] }),
    ),
  );
  expect(warnsOnReload()).toBe(true);
  expect(screen.getByLabelText('Tên mặt hàng').value).toBe('Cà rốt');
  expect(screen.getByRole('checkbox').checked).toBe(false);
});
