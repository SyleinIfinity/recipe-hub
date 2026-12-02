import { createElement as h, useState } from 'react';
import { Link } from '../../app/router.js';
import { useRead } from '../../services/api.js';
import { ListState, Pages } from './list.js';
import { ModerationDecision } from './reports.js';

export function AdminReviews({ session }) {
  const [status, setStatus] = useState(''),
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
    h('h1', null, 'Kiểm duyệt đánh giá'),
    h(
      'label',
      null,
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
    result.body?.data?.map((row) =>
      h(
        'article',
        { key: row.reviewId, className: 'report-row' },
        h(
          'header',
          null,
          h('h2', null, row.title),
          h(
            'time',
            { dateTime: row.createdAt },
            new Date(row.createdAt).toLocaleDateString('vi-VN'),
          ),
        ),
        h(
          'p',
          null,
          [row.author, row.rating && row.rating + '/5 sao', names[row.status]]
            .filter(Boolean)
            .join(' · '),
        ),
        row.content && h('p', null, row.content),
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
                  className: 'button button-secondary',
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
    h(Pages, { meta: result.body?.meta, change: setPage }),
    selected &&
      h(ModerationDecision, {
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
