import { useAdminFilter } from './filters.js';
import { Icon } from '../../components/ui/primitives.js';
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

export function AdminReviews({ session }) {
  const draft = useRef(null);
  const [status, setStatus] = useAdminFilter('reviews.status', ''),
    [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null),
    [reload, setReload] = useState(0),
    [notice, setNotice] = useState('');
  const params = new URLSearchParams({ page, limit: 20 });
  if (status) params.set('status', status);
  const result = useRead('/admin/reviews?' + params, reload, {
    privateRequest: true,
    revision: session.revision,
  });
  const names = {
    visible: 'Đang hiển thị',
    hidden: 'Đã ẩn',
    deleted: 'Đã xóa theo quyết định quản trị',
  };
  function refresh(text) {
    setSelected(null);
    setNotice(text);
    setReload((v) => v + 1);
  }
  return h(
    'section',
    null,
    h(PageHeader, {
      title: 'Kiểm duyệt đánh giá',
      description:
        'Xem đánh giá của người nấu và xử lý nội dung cần kiểm duyệt.',
    }),
    h(
      'label',
      { className: 'ops-single-filter' },
      'Lọc trạng thái',
      h(
        'select',
        {
          value: status,
          onChange: (e) => {
            setStatus(e.target.value);
            setPage(1);
          },
        },
        h('option', { value: '' }, 'Tất cả'),
        Object.entries(names).map(([value, name]) =>
          h('option', { key: value, value }, name),
        ),
      ),
    ),
    notice && h('p', { role: 'status' }, notice),
    h(ListState, { result, retry: () => setReload((v) => v + 1) }),
    result.body?.data?.length > 0 &&
      h(
        DataTable,
        {
          label: 'Danh sách đánh giá',
          columns: [
            'Công thức và đánh giá',
            'Người đánh giá',
            'Điểm',
            'Trạng thái',
            'Thao tác',
          ],
        },
        result.body.data.map((row) =>
          h(
            'tr',
            { key: row.reviewId, className: 'report-row' },
            h(
              'th',
              { scope: 'row' },
              row.title,
              row.content &&
                (row.content.length > 100
                  ? h(Detail, { label: 'Đọc đánh giá' }, row.content)
                  : h('small', null, row.content)),
            ),
            h(
              'td',
              null,
              row.author,
              h(
                'small',
                null,
                new Date(row.createdAt).toLocaleDateString('vi-VN'),
              ),
            ),
            h(
              'td',
              null,
              row.rating
                ? h(
                    'span',
                    { className: 'ops-rating' },
                    h(Icon, { name: 'star', size: 16 }),
                    row.rating + '/5',
                  )
                : '—',
            ),
            h(
              'td',
              null,
              h(
                Status,
                {
                  tone:
                    row.status === 'visible'
                      ? 'good'
                      : row.status === 'deleted'
                        ? 'danger'
                        : 'warn',
                },
                names[row.status],
              ),
            ),
            h(
              'td',
              null,
              h(
                'div',
                { className: 'review-buttons' },
                row.processing && h('span', null, 'Đang đối soát quyết định'),
                !row.processing &&
                  row.status !== 'deleted' &&
                  ['moderate', 'delete'].map((mode) => {
                    const kind =
                      mode === 'delete'
                        ? 'delete'
                        : row.status === 'visible'
                          ? 'hide'
                          : 'restore';
                    return h(
                      'button',
                      {
                        key: mode,
                        className:
                          mode === 'delete'
                            ? 'button ops-danger'
                            : 'button button-secondary',
                        disabled: Boolean(selected),
                        onClick: () => setSelected({ row, kind }),
                      },
                      kind === 'delete'
                        ? 'Xóa đánh giá'
                        : kind === 'hide'
                          ? 'Ẩn đánh giá'
                          : 'Khôi phục đánh giá',
                    );
                  }),
                h(
                  Link,
                  {
                    className: 'text-link',
                    href: '/admin/audit-logs?targetId=' + row.reviewId,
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
          targetType: 'review',
          targetId: selected.row.reviewId,
          target: {
            title: selected.row.title + ' · ' + selected.row.author,
            version: selected.row.version,
            content: selected.row.content,
          },
        },
        close: () => setSelected(null),
        done: () => refresh('Đã ghi nhận quyết định.'),
        conflict: () =>
          refresh(
            'Đánh giá đã thay đổi. Hãy kiểm tra lại trước khi quyết định.',
          ),
      }),
  );
}
