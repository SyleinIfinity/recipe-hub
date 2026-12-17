import { flushSync } from 'react-dom';
import {
  createElement as h,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Link } from '../../app/router.js';
import { useLeaveWarning } from '../../app/leave-warning.js';
import { useRead } from '../../services/api.js';
import {
  WorkspaceEmpty,
  WorkspaceHeader,
} from '../../components/kitchen/PersonalWorkspace.js';
import { Button, Icon } from '../../components/ui/primitives.js';
import { RecipePagination } from '../../components/ui/RecipePagination.js';
import { shiftDate } from '../../../../shared/calendar-week.js';
import { readState, useRefresh, useOperation } from './controls.js';
import { shoppingGroup } from '../../../../shared/shopping-group.js';
import { amount, quantityInputValue } from './quantity.js';
import './shopping.css';

const path = '/me/shopping-lists';
const home = '/my/shopping-lists';
const blank = {
  name: '',
  quantity: null,
  unit: '',
  quantityText: '',
  group: '',
};
const statuses = { active: 'Đang sử dụng', archived: 'Đã lưu trữ' };
const purchaseFilters = { all: 'Tất cả', open: 'Chưa mua', bought: 'Đã mua' };
const labels = {
  added: 'Mục mới',
  increased: 'Tăng lượng',
  decreased: 'Giảm lượng',
  removed: 'Bỏ khỏi nguồn',
  unchanged: 'Không thay đổi',
};
const weekDates = new Intl.DateTimeFormat('vi-VN', {
  day: 'numeric',
  month: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});
function weekLabel(week) {
  return weekDates.formatRange(
    new Date(week + 'T00:00Z'),
    new Date(shiftDate(week, 6) + 'T00:00Z'),
  );
}
function listLink(status, page = 1) {
  const query = new URLSearchParams();
  if (status === 'archived') query.set('status', status);
  if (page > 1) query.set('page', String(page));
  return query.size ? home + '?' + query : home;
}
function Progress({ purchased, total }) {
  return h(
    'div',
    { className: 'shopping-progress' },
    h('span', null, `Đã mua ${purchased}/${total} mục`),
    total > 0 &&
      h('progress', {
        value: purchased,
        max: total,
        'aria-label': 'Tiến độ mua hàng',
        'aria-valuetext': `${purchased} trên ${total} mục`,
      }),
  );
}
function Library({ session, search }) {
  const query = new URLSearchParams(search);
  const status = query.get('status') ?? 'active';
  const page = query.get('page') ?? '1';
  const [rev, refresh] = useRefresh();
  const read = useRead(
    path + '?' + new URLSearchParams({ status, page, limit: '20' }),
    rev,
    {
      privateRequest: true,
      revision: session.revision,
    },
  );
  const rows = read.body?.data;
  return h(
    'section',
    { className: 'shopping-page' },
    h(WorkspaceHeader, {
      title: 'Danh sách đi chợ',
      description: 'Theo dõi nguyên liệu cần mua từ thực đơn của bạn.',
    }),
    h(
      'nav',
      { className: 'shopping-tabs', 'aria-label': 'Trạng thái danh sách' },
      Object.entries(statuses).map(([key, value]) =>
        h(
          Link,
          {
            key,
            href: listLink(key),
            'aria-current': status === key ? 'page' : undefined,
          },
          value,
        ),
      ),
    ),
    !rows
      ? readState(read, refresh)
      : rows.length
        ? h(
            'ul',
            { className: 'shopping-library' },
            rows.map((row) =>
              h(
                'li',
                { key: row.listId },
                h(
                  Link,
                  { href: home + '/' + row.listId },
                  h(
                    'div',
                    null,
                    h('strong', null, row.name),
                    h('span', null, 'Tuần ' + weekLabel(row.sourceWeek)),
                  ),
                  h(Progress, {
                    purchased: row.purchasedCount,
                    total: row.itemCount,
                  }),
                  h(Icon, { name: 'arrow', size: 18 }),
                ),
              ),
            ),
          )
        : h(
            WorkspaceEmpty,
            {
              icon: 'basket',
              title:
                Number(page) > 1
                  ? 'Trang này chưa có danh sách'
                  : status === 'active'
                    ? 'Chuẩn bị cho lần đi chợ tiếp theo'
                    : 'Chưa có danh sách lưu trữ',
              actions:
                Number(page) > 1
                  ? h(
                      Link,
                      {
                        href: listLink(status),
                        className: 'button button-secondary',
                      },
                      'Về trang đầu',
                    )
                  : h(
                      Link,
                      {
                        href: status === 'active' ? '/my/meal-plans' : home,
                        className: 'button',
                      },
                      status === 'active'
                        ? 'Đi đến thực đơn tuần'
                        : 'Xem danh sách đang sử dụng',
                    ),
            },
            status === 'active'
              ? 'Tạo danh sách nguyên liệu từ thực đơn tuần đã lưu.'
              : 'Các danh sách bạn đã lưu trữ sẽ xuất hiện ở đây.',
          ),
    read.body &&
      h(RecipePagination, {
        meta: read.body.meta,
        href: (p) => listLink(status, p),
        label: 'Trang danh sách đi chợ',
      }),
  );
}
export function Shopping({ id, session, search }) {
  return id
    ? h(ShoppingDetail, { id, session, key: id + '/' + session.revision })
    : h(Library, { session, search });
}
function ManualEditor({
  editor,
  setEditor,
  save,
  cancel,
  disabled,
  allowed,
  list,
}) {
  const nameRef = useRef(null);
  useEffect(() => {
    nameRef.current?.focus();
  }, []);
  const needsReview = editor.version !== list.version;
  const current = editor.id
    ? list.items.find((i) => i.itemId === editor.id)
    : list.items.find(
        (i) =>
          !editor.originalIds.has(i.itemId) &&
          i.sourceType === 'manual' &&
          i.name === editor.draft.name.trim(),
      );
  return h(
    'form',
    {
      className: 'shopping-editor',
      onSubmit: (e) => {
        e.preventDefault();
        if (allowed && !needsReview && !disabled) save();
      },
    },
    h('h2', null, editor.id ? 'Sửa mặt hàng' : 'Thêm mặt hàng'),
    h(
      'div',
      { className: 'shopping-editor-fields' },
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
            required: key === 'name',
            ref: key === 'name' ? nameRef : undefined,
            disabled,
            type: key === 'quantity' ? 'number' : 'text',
            ...(key === 'quantity'
              ? {
                  min: 0,
                  max: 1e12,
                  step: 'any',
                  lang: 'vi',
                  defaultValue: quantityInputValue(editor.draft.quantity),
                }
              : { maxLength: max, value: editor.draft[key] ?? '' }),
            onChange: (e) =>
              setEditor({
                ...editor,
                draft: {
                  ...editor.draft,
                  [key]:
                    key === 'quantity'
                      ? e.target.value === ''
                        ? null
                        : e.target.valueAsNumber
                      : e.target.value,
                },
              }),
          }),
        ),
      ),
    ),
    needsReview &&
      allowed &&
      h(
        'div',
        { className: 'shopping-review' },
        h(
          'p',
          { role: 'status' },
          current
            ? 'Trên máy chủ có mặt hàng ' +
                current.name +
                (amount(current) ? ' · ' + amount(current) : '') +
                '. Đối chiếu trước khi lưu.'
            : 'Danh sách đã thay đổi. Kiểm tra lại các mục trước khi lưu bản soạn.',
        ),
        h(
          Button,
          {
            className: 'button-secondary',
            onClick: () =>
              setEditor({
                ...editor,
                version: list.version,
                originalIds: new Set(list.items.map((i) => i.itemId)),
              }),
          },
          'Đã đối chiếu danh sách',
        ),
      ),
    !allowed &&
      h(
        'p',
        { role: 'status' },
        'Danh sách đã lưu trữ hoặc mặt hàng đã bị xóa. Bạn có thể sao chép nội dung đang soạn.',
      ),
    h(
      'div',
      { className: 'shopping-actions' },
      h(
        Button,
        { type: 'submit', disabled: disabled || !allowed || needsReview },
        'Lưu mặt hàng',
      ),
      h(
        Button,
        { className: 'button-secondary', onClick: cancel, disabled },
        'Hủy',
      ),
    ),
  );
}
function ItemRow({ item, active, locked, toggle, edit, remove }) {
  return h(
    'li',
    { className: 'shopping-item' + (item.purchased ? ' is-bought' : '') },
    h(
      'label',
      { className: 'shopping-tick' },
      h('input', {
        type: 'checkbox',
        checked: item.purchased,
        disabled: !active || locked,
        onChange: (e) => toggle(item, e.target.checked),
      }),
      h('span', null, item.name),
    ),
    h('span', { className: 'shopping-amount' }, amount(item)),
    item.sourceType !== 'generated' &&
      h(
        'div',
        { className: 'shopping-item-tools' },
        h(
          'small',
          null,
          item.sourceType === 'retained'
            ? 'Đã giữ lại khi đồng bộ'
            : 'Thêm thủ công',
        ),
        active &&
          h(
            'div',
            null,
            h(
              Button,
              {
                className: 'shopping-plain',
                'aria-label': 'Sửa ' + item.name,
                onClick: (e) => edit(item, e.currentTarget),
                disabled: locked,
              },
              'Sửa',
            ),
            h(
              Button,
              {
                className: 'shopping-plain',
                'aria-label': 'Xóa ' + item.name,
                onClick: () => remove(item),
                disabled: locked,
              },
              'Xóa',
            ),
          ),
      ),
  );
}
function ResyncPreview({ data, apply, cancel, locked, stale }) {
  return h(
    'section',
    {
      className: 'shopping-preview',
      'aria-labelledby': 'shopping-preview-title',
    },
    h('h2', { id: 'shopping-preview-title' }, 'Thay đổi từ thực đơn'),
    h(
      'p',
      null,
      `Giữ ${data.manualCount} mục độc lập. Mặt hàng đã mua được giữ lại khi bỏ khỏi thực đơn. Nếu lượng tăng, cần đánh dấu mua lại.`,
    ),
    h(
      'ul',
      null,
      data.changes.map((c, index) =>
        h(
          'li',
          { key: index },
          h('strong', null, labels[c.change] + ' · ' + c.name),
          h(
            'span',
            null,
            (c.change === 'increased' || c.change === 'decreased'
              ? amount({ ...c, quantity: c.before }) + ' → '
              : '') +
              amount({
                ...c,
                quantity: c.change === 'removed' ? c.before : c.after,
              }),
          ),
          c.purchased &&
            h(
              'small',
              null,
              c.change === 'increased'
                ? 'Cần mua thêm'
                : 'Giữ trạng thái đã mua',
            ),
        ),
      ),
    ),
    stale &&
      h(
        'p',
        { role: 'alert' },
        'Danh sách hoặc thực đơn nguồn có thể đã thay đổi. Tải lại rồi xem trước lần nữa.',
      ),
    h(
      'div',
      { className: 'shopping-actions' },
      h(Button, { disabled: locked, onClick: apply }, 'Áp dụng thay đổi'),
      h(
        Button,
        { className: 'button-secondary', disabled: locked, onClick: cancel },
        'Hủy đồng bộ',
      ),
    ),
  );
}
function ShoppingDetail({ id, session }) {
  const url = path + '/' + id;
  const [revision, refresh] = useRefresh();
  const read = useRead(url, revision, {
    privateRequest: true,
    revision: session.revision,
  });
  const [confirmed, setConfirmed] = useState(null);
  const [editor, setEditor] = useState(null);
  const [preview, setPreview] = useState(null);
  const [filter, setFilter] = useState('all');
  const opener = useRef(null);
  const addButton = useRef(null);
  const dirtyRef = useRef(false);
  const [recovering, setRecovering] = useState(false);
  const job = useOperation(() => {
    setRecovering(job.unconfirmed);
    setConfirmed(null);
    setPreview(null);
    refresh();
  });
  const dirty = Boolean(
    editor &&
    Object.keys(blank).some(
      (key) => editor.draft[key] !== editor.original[key],
    ),
  );
  useLayoutEffect(() => {
    dirtyRef.current =
      dirty ||
      job.busy ||
      job.unconfirmed ||
      (recovering && read.status !== 'ready');
  }, [dirty, job.busy, job.unconfirmed, recovering, read.status]);
  useLeaveWarning(dirtyRef);
  const list = confirmed || read.body?.data;
  if (!list)
    return h(
      'section',
      { className: 'shopping-page' },
      h('h1', null, 'Danh sách đi chợ'),
      readState(read, refresh),
    );
  const active = list.status === 'active';
  const purchased = list.items.filter((item) => item.purchased).length;
  const shown = list.items.filter(
    (item) => filter === 'all' || item.purchased === (filter === 'bought'),
  );
  const groups = Map.groupBy(shown, (item) =>
    item.sourceType === 'generated'
      ? shoppingGroup(item.name, item.group)
      : item.group || 'Khác',
  );
  function openEditor(item, trigger) {
    opener.current = trigger;
    const original = item
      ? Object.fromEntries(
          Object.keys(blank).map((k) => [k, item[k] ?? blank[k]]),
        )
      : blank;
    setEditor({
      id: item?.itemId,
      draft: original,
      original,
      version: list.version,
      originalIds: new Set(list.items.map((i) => i.itemId)),
    });
  }
  function closeEditor() {
    setEditor(null);
    requestAnimationFrame(() =>
      (opener.current?.isConnected
        ? opener.current
        : addButton.current
      )?.focus(),
    );
  }
  function send(suffix, method, body, success = setConfirmed, status = 200) {
    job.run(
      url + suffix,
      method,
      { version: list.version, ...body },
      (result) => {
        // Commit the receipt and close any saved form before the next leave check.
        flushSync(() => success(result));
      },
      { status },
    );
  }
  const locked = job.locked || Boolean(editor) || Boolean(preview);
  return h(
    'section',
    { className: 'shopping-page' },
    h(
      Link,
      { className: 'shopping-back', href: listLink(list.status) },
      h(Icon, { name: 'back', size: 16 }),
      'Danh sách đi chợ',
    ),
    h(
      'header',
      { className: 'shopping-heading' },
      h('h1', null, list.name),
      h(
        'p',
        null,
        statuses[list.status],
        ' · ',
        h(
          Link,
          { href: '/my/meal-plans?week=' + list.sourceWeek },
          'Thực đơn tuần ' + weekLabel(list.sourceWeek),
        ),
      ),
    ),
    h(Progress, { purchased, total: list.items.length }),
    h(
      'div',
      { className: 'shopping-toolbar' },
      h(
        'div',
        {
          className: 'shopping-tabs',
          role: 'group',
          'aria-label': 'Lọc mặt hàng',
        },
        Object.entries(purchaseFilters).map(([key, label]) =>
          h(
            Button,
            {
              key,
              className: 'shopping-filter',
              'aria-pressed': filter === key,
              onClick: () => setFilter(key),
            },
            label,
          ),
        ),
      ),
      active &&
        !editor &&
        h(
          Button,
          {
            ref: addButton,
            disabled: locked,
            onClick: (e) => openEditor(null, e.currentTarget),
          },
          h(Icon, { name: 'plus', size: 16 }),
          'Thêm mặt hàng',
        ),
    ),
    editor &&
      h(ManualEditor, {
        editor,
        setEditor,
        list,
        disabled: job.locked,
        allowed:
          active &&
          (!editor.id ||
            list.items.some(
              (item) =>
                item.itemId === editor.id && item.sourceType !== 'generated',
            )),
        cancel: () => {
          if (!dirty || window.confirm('Bỏ thay đổi mặt hàng đang soạn?'))
            closeEditor();
        },
        save: () =>
          send(
            editor.id ? '/items/' + editor.id : '/items',
            editor.id ? 'PATCH' : 'POST',
            { manual: editor.draft },
            (result) => {
              setConfirmed(result);
              closeEditor();
            },
            editor.id ? 200 : 201,
          ),
      }),
    job.feedback,
    shown.length
      ? [...groups].map(([group, items]) =>
          h(
            'section',
            { key: group, className: 'shopping-group' },
            h('h2', null, group),
            h(
              'ul',
              null,
              items.map((item) =>
                h(ItemRow, {
                  key: item.itemId,
                  item,
                  active,
                  locked,
                  toggle: (i, value) =>
                    send('/items/' + i.itemId, 'PATCH', { purchased: value }),
                  edit: openEditor,
                  remove: (i) => {
                    if (window.confirm('Xóa mục ' + i.name + '?'))
                      send('/items/' + i.itemId, 'DELETE', {});
                  },
                }),
              ),
            ),
          ),
        )
      : h(
          'p',
          { className: 'shopping-no-items' },
          filter === 'bought'
            ? 'Chưa đánh dấu mua mặt hàng nào.'
            : filter === 'open' && list.items.length
              ? 'Đã mua đủ các mặt hàng.'
              : 'Danh sách chưa có mặt hàng.',
        ),
    preview
      ? h(ResyncPreview, {
          data: preview,
          locked: job.locked,
          stale: job.stale,
          apply: () =>
            send(
              '/resync/apply',
              'POST',
              { version: preview.version, fingerprint: preview.fingerprint },
              (result) => {
                setConfirmed(result);
                setPreview(null);
              },
            ),
          cancel: () => setPreview(null),
        })
      : h(
          'div',
          { className: 'shopping-actions shopping-list-actions' },
          active &&
            h(
              Button,
              {
                className: 'button-secondary',
                disabled: locked,
                onClick: () => send('/resync/preview', 'POST', {}, setPreview),
              },
              'Xem trước đồng bộ',
            ),
          h(
            Button,
            {
              className: 'button-secondary',
              disabled: locked,
              onClick: () =>
                send('', 'PATCH', { status: active ? 'archived' : 'active' }),
            },
            active ? 'Lưu trữ danh sách' : 'Mở lại danh sách',
          ),
        ),
  );
}
