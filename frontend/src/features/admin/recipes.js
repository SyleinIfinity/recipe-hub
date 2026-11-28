import { createElement as h, useState } from 'react';
import { Link } from '../../app/router.js';
import { useRead } from '../../services/api.js';
import { ListState, Pages } from './list.js';
import { ModerationDecision } from './reports.js';

export function AdminRecipes({ session }) {
  const [page, setPage] = useState(1),
    [query, setQuery] = useState({});
  const [reload, setReload] = useState(0),
    [selected, setSelected] = useState(null);
  const [notice, setNotice] = useState('');
  const params = new URLSearchParams({ page, limit: 20, ...query });
  const result = useRead('/admin/recipes?' + params, reload, {
    privateRequest: true,
    revision: session.revision,
  });
  function filter(e) {
    e.preventDefault();
    const filters = {};
    for (const [field, v] of new FormData(e.currentTarget))
      if (v.trim()) filters[field] = v.trim();
    setPage(1);
    setQuery(filters);
  }
  function refresh(text) {
    setNotice(text);
    setSelected(null);
    setReload((v) => v + 1);
  }
  return h(
    'section',
    null,
    h('h1', null, 'Quản lý công thức'),
    h(
      'p',
      null,
      'Công thức từng được xuất bản. Bài đã ngừng đăng chỉ hiện thông tin quản lý.',
    ),
    h(
      'form',
      { className: 'admin-filters', onSubmit: filter },
      h(
        'label',
        null,
        'Tên bài đang đăng bắt đầu bằng',
        h('input', { type: 'search', name: 'q', maxLength: 100 }),
      ),
      h(
        'label',
        null,
        'Xuất bản',
        h(
          'select',
          { name: 'status' },
          h('option', { value: '' }, 'Tất cả'),
          h('option', { value: 'published' }, 'Đã đăng'),
          h('option', { value: 'draft' }, 'Đã ngừng đăng'),
        ),
      ),
      h(
        'label',
        null,
        'Kiểm duyệt',
        h(
          'select',
          { name: 'moderationStatus' },
          h('option', { value: '' }, 'Tất cả'),
          h('option', { value: 'normal' }, 'Bình thường'),
          h('option', { value: 'hidden' }, 'Đã ẩn'),
        ),
      ),
      h('button', { className: 'button button-secondary' }, 'Lọc công thức'),
    ),
    notice && h('p', { role: 'status' }, notice),
    h(ListState, { result, retry: () => setReload((v) => v + 1) }),
    result.body?.data?.map((row) =>
      h(
        'article',
        { key: row.recipeId, className: 'report-row' },
        h(
          'header',
          null,
          h('h2', null, row.title ?? 'Công thức đã ngừng đăng'),
          h(
            'time',
            { dateTime: row.publishedAt },
            new Date(row.publishedAt).toLocaleDateString('vi-VN'),
          ),
        ),
        h(
          'p',
          null,
          (row.status === 'published' ? 'Đã đăng' : 'Đã ngừng đăng') +
            ' · ' +
            (row.moderationStatus === 'hidden'
              ? 'Đã ẩn theo quyết định kiểm duyệt'
              : 'Kiểm duyệt bình thường'),
        ),
        h('small', null, 'Mã công thức ' + row.recipeId),
        h(
          'div',
          { className: 'review-buttons' },
          row.processing
            ? h('span', null, 'Đang đối soát quyết định')
            : h(
                'button',
                {
                  className: 'button button-secondary',
                  disabled: Boolean(selected),
                  onClick: () =>
                    setSelected({
                      ...row,
                      kind:
                        row.moderationStatus === 'hidden' ? 'restore' : 'hide',
                    }),
                },
                row.moderationStatus === 'hidden'
                  ? 'Khôi phục nội dung'
                  : 'Ẩn nội dung',
              ),
          !row.processing &&
            h(
              'button',
              {
                className: 'button button-secondary',
                disabled: Boolean(selected),
                onClick: () => setSelected({ ...row, kind: 'delete' }),
              },
              'Xóa công thức',
            ),
          h(
            Link,
            {
              className: 'text-link',
              href: '/admin/audit-logs?targetId=' + row.recipeId,
            },
            'Xem nhật ký',
          ),
        ),
      ),
    ),
    h(Pages, { meta: result.body?.meta, change: setPage }),
    selected &&
      h(ModerationDecision, {
        kind: selected.kind,
        row: {
          targetType: 'recipe',
          targetId: selected.recipeId,
          target: {
            version: selected.version,
            title: selected.title ?? 'Mã công thức ' + selected.recipeId,
          },
        },
        close: () => setSelected(null),
        done: () => refresh('Đã ghi nhận quyết định.'),
        conflict: () =>
          refresh(
            'Công thức đã thay đổi. Hãy xem lại thông tin trước khi quyết định.',
          ),
      }),
  );
}
