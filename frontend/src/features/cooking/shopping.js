import { createElement as h, useState } from 'react';
import { Link } from '../../app/router.js';
import { useRead } from '../../services/api.js';
import { RecipePagination } from '../../components/ui/RecipePagination.js';
import {
  button,
  field,
  readState,
  useRefresh,
  useOperation,
} from './controls.js';
const path = '/me/shopping-lists',
  home = '/my/shopping-lists';
const blank = {
  name: '',
  quantity: null,
  unit: '',
  quantityText: '',
  group: '',
};
const changes = {
  added: 'Thêm',
  removed: 'Bỏ khỏi nguồn',
  increased: 'Tăng lượng',
  decreased: 'Giảm lượng',
  unchanged: 'Giữ nguyên',
};
const amount = (item) =>
  [
    item.quantity == null
      ? ''
      : new Intl.NumberFormat('vi-VN', { maximumSignificantDigits: 12 }).format(
          item.quantity,
        ),
    item.unit,
    item.quantityText,
    item.note,
  ]
    .filter(Boolean)
    .join(' ');
export function Shopping({ id, session, search }) {
  const page = new URLSearchParams(search).get('page') || 1;
  const [rev, refresh] = useRefresh(),
    read = useRead(
      id
        ? path + '/' + id
        : path + '?page=' + encodeURIComponent(page) + '&limit=20',
      rev,
      { privateRequest: true, revision: session.revision },
    );
  if (!read.body)
    return h('section', { className: 'page-panel' }, readState(read, refresh));
  if (id) return h(ShoppingDetail, { list: read.body.data, refresh });
  return h(
    'section',
    { className: 'drafts-page cooking-workspace' },
    h(Link, { href: '/my/meal-plans' }, 'Thực đơn tuần'),
    h('h1', null, 'Danh sách đi chợ'),
    read.body.data.length
      ? h(
          'ul',
          { className: 'collection-list' },
          read.body.data.map((r) =>
            h(
              'li',
              { key: r.listId },
              h(Link, { href: home + '/' + r.listId }, r.name),
              h(
                'span',
                null,
                r.status === 'active' ? 'Đang mua' : 'Đã lưu trữ',
              ),
            ),
          ),
        )
      : h('p', null, 'Tạo danh sách đi chợ từ một thực đơn đã lưu.'),
    h(RecipePagination, {
      meta: read.body.meta,
      href: (p) => home + '?page=' + p,
      label: 'Trang danh sách đi chợ',
    }),
  );
}
function ShoppingDetail({ list, refresh }) {
  const [draft, set] = useState(blank),
    [editing, edit] = useState(null),
    [preview, show] = useState(null);
  const job = useOperation(refresh),
    url = path + '/' + list.listId,
    active = list.status === 'active',
    version = list.version;
  function send(suffix, method, body, onSuccess = refresh, status = 200) {
    job.run(url + suffix, method, { version, ...body }, onSuccess, { status });
  }
  const groups = Map.groupBy(list.items, (i) => i.group || 'Khác');
  return h(
    'section',
    { className: 'drafts-page cooking-workspace' },
    h(Link, { href: home }, 'Danh sách đi chợ'),
    h('h1', null, list.name),
    h(
      'p',
      null,
      (active ? 'Đang mua' : 'Đã lưu trữ') +
        ' · Đã mua ' +
        list.items.filter((i) => i.purchased).length +
        '/' +
        list.items.length +
        ' mục',
    ),
    h(
      Link,
      { href: '/my/meal-plans?week=' + list.sourceWeek },
      'Thực đơn tuần ' + list.sourceWeek,
    ),
    h(
      'fieldset',
      { className: 'cook-fields', disabled: job.locked },
      [...groups].map(([group, rows]) =>
        h(
          'section',
          { key: group },
          h('h2', null, group),
          h(
            'ul',
            { className: 'shopping-items' },
            rows.map((i) =>
              h(
                'li',
                { key: i.itemId },
                field(
                  i.name,
                  h('input', {
                    type: 'checkbox',
                    checked: i.purchased,
                    disabled: !active || Boolean(preview),
                    onChange: (e) =>
                      send('/items/' + i.itemId, 'PATCH', {
                        purchased: e.target.checked,
                      }),
                  }),
                ),
                h('span', null, amount(i)),
                i.sourceType === 'retained' &&
                  h('small', null, 'Đã mua, đã bỏ khỏi thực đơn'),
                active &&
                  !preview &&
                  i.sourceType !== 'generated' &&
                  h(
                    'div',
                    { className: 'review-buttons' },
                    button('Sửa ' + i.name, () => {
                      edit(i.itemId);
                      set(
                        Object.fromEntries(
                          Object.keys(blank).map((k) => [k, i[k]]),
                        ),
                      );
                    }),
                    button('Xóa ' + i.name, () => {
                      if (window.confirm('Xóa mục ' + i.name + '?'))
                        send('/items/' + i.itemId, 'DELETE', {});
                    }),
                  ),
              ),
            ),
          ),
        ),
      ),
      active &&
        !preview &&
        h(
          'form',
          {
            className: 'manual-item',
            onSubmit: (e) => {
              e.preventDefault();
              send(
                editing ? '/items/' + editing : '/items',
                editing ? 'PATCH' : 'POST',
                { manual: draft },
                refresh,
                editing ? 200 : 201,
              );
            },
          },
          h('h2', null, editing ? 'Chỉnh sửa mục' : 'Thêm mục thủ công'),
          ...[
            ['name', 'Tên mặt hàng', 100],
            ['quantity', 'Số lượng'],
            ['unit', 'Đơn vị', 32],
            ['quantityText', 'Lượng bằng chữ', 100],
            ['group', 'Nhóm hàng', 80],
          ].map(([key, label, max]) =>
            h(
              'label',
              { key },
              label,
              h('input', {
                value: draft[key] ?? '',
                required: key === 'name',
                type: key === 'quantity' ? 'number' : 'text',
                ...(key === 'quantity'
                  ? { min: 0, max: 1e12, step: 'any' }
                  : { maxLength: max }),
                onChange: (e) =>
                  set({
                    ...draft,
                    [key]:
                      key === 'quantity'
                        ? e.target.value === ''
                          ? null
                          : Number(e.target.value)
                        : e.target.value,
                  }),
              }),
            ),
          ),
          h(
            'button',
            { className: 'button' },
            editing ? 'Lưu mục' : 'Thêm mặt hàng',
          ),
          editing &&
            button('Hủy sửa', () => {
              edit(null);
              set(blank);
            }),
        ),
      !preview &&
        h(
          'div',
          { className: 'cook-toolbar' },
          active &&
            button('Xem trước đồng bộ', () =>
              send('/resync/preview', 'POST', {}, show),
            ),
          button(active ? 'Lưu trữ danh sách' : 'Mở lại danh sách', () =>
            send('', 'PATCH', { status: active ? 'archived' : 'active' }),
          ),
        ),
      preview &&
        h(
          'section',
          null,
          h('h2', null, 'Thay đổi từ thực đơn'),
          h(
            'p',
            null,
            'Giữ ' +
              preview.manualCount +
              ' mục độc lập. Lượng tăng cần đánh dấu mua lại. Mục đã mua bị bỏ khỏi thực đơn vẫn được giữ.',
          ),
          h(
            'ul',
            null,
            preview.changes.map((c, index) =>
              h(
                'li',
                { key: index },
                changes[c.change] +
                  ' · ' +
                  c.name +
                  ' · ' +
                  [
                    c.before ?? '—',
                    '→',
                    c.after ?? '—',
                    c.unit,
                    c.quantityText,
                    c.note,
                  ]
                    .filter(Boolean)
                    .join(' ') +
                  (c.purchased ? ' · đã mua' : ''),
              ),
            ),
          ),
          button(
            'Áp dụng thay đổi',
            () =>
              send('/resync/apply', 'POST', {
                fingerprint: preview.fingerprint,
              }),
            false,
            true,
          ),
          button('Hủy đồng bộ', () => show(null)),
        ),
    ),
    job.feedback,
  );
}
