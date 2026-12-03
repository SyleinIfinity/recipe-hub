import { useAdminFilter } from './filters.js';
import { createElement as h, useState, useRef } from 'react';
import { Link } from '../../app/router.js';
import { useRead } from '../../services/api.js';
import {
  ListState,
  Pages,
  DataTable,
  PageHeader,
  Detail,
  Status,
} from './list.js';
import { ModerationDecision } from './reports.js';

export function AdminRecipes({ session }) {
  const draft = useRef(null);
  const [page, setPage] = useState(1),
    [query, setQuery] = useAdminFilter('recipes.query', {});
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
    h(PageHeader, {
      title: 'Quản lý công thức',
      description:
        'Nội dung từng được xuất bản. Công thức đã ngừng đăng chỉ hiển thị thông tin quản lý.',
    }),
    h(
      'form',
      { className: 'admin-filters', onSubmit: filter },
      h(
        'label',
        null,
        'Tên bài đang đăng bắt đầu bằng',
        h('input', {
          type: 'search',
          name: 'q',
          defaultValue: query.q || '',
          maxLength: 100,
        }),
      ),
      h(
        'label',
        null,
        'Xuất bản',
        h(
          'select',
          { name: 'status', defaultValue: query.status || '' },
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
          {
            name: 'moderationStatus',
            defaultValue: query.moderationStatus || '',
          },
          h('option', { value: '' }, 'Tất cả'),
          h('option', { value: 'normal' }, 'Bình thường'),
          h('option', { value: 'hidden' }, 'Đã ẩn'),
        ),
      ),
      h('button', { className: 'button button-secondary' }, 'Lọc công thức'),
      h(
        'button',
        {
          type: 'reset',
          className: 'ops-reset',
          onClick: (e) => {
            e.preventDefault();
            for (const name of ['q', 'status', 'moderationStatus'])
              e.currentTarget.form.elements[name].value = '';
            setQuery({});
            setPage(1);
          },
        },
        'Xóa bộ lọc',
      ),
    ),
    notice && h('p', { role: 'status' }, notice),
    h(ListState, { result, retry: () => setReload((v) => v + 1) }),
    result.body?.data?.length > 0 &&
      h(
        DataTable,
        {
          label: 'Danh sách công thức',
          columns: ['Công thức', 'Xuất bản', 'Kiểm duyệt', 'Thao tác'],
        },
        result.body.data.map((row) =>
          h(
            'tr',
            { key: row.recipeId, className: 'report-row' },
            h(
              'th',
              { scope: 'row' },
              row.title ?? 'Công thức đã ngừng đăng',
              h(
                Detail,
                { label: 'Thông tin quản lý' },
                h('p', null, 'Mã công thức ' + row.recipeId),
                h('p', null, 'Mã tác giả ' + row.authorId),
                h('p', null, 'Phiên bản ' + row.version),
              ),
            ),
            h(
              'td',
              null,
              h(
                Status,
                { tone: row.status === 'published' ? 'good' : 'neutral' },
                row.status === 'published' ? 'Đã đăng' : 'Đã ngừng đăng',
              ),
              h(
                'small',
                null,
                new Date(row.publishedAt).toLocaleDateString('vi-VN'),
              ),
            ),
            h(
              'td',
              null,
              h(
                Status,
                {
                  tone: row.moderationStatus === 'hidden' ? 'warn' : 'neutral',
                },
                row.moderationStatus === 'hidden'
                  ? 'Đã ẩn theo quyết định kiểm duyệt'
                  : 'Kiểm duyệt bình thường',
              ),
            ),
            h(
              'td',
              null,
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
                              row.moderationStatus === 'hidden'
                                ? 'restore'
                                : 'hide',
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
                      className: 'button ops-danger',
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
        ),
      ),
    h(Pages, { meta: result.body?.meta, change: setPage }),
    selected &&
      h(ModerationDecision, {
        draft,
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
