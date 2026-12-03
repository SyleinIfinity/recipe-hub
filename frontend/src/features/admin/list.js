import { createElement as h } from 'react';
import { ErrorState } from '../../components/ui/primitives.js';
export function Pages({ meta, change }) {
  if (!meta || (meta.page === 1 && meta.total <= meta.limit)) return null;
  return h(
    'nav',
    { 'aria-label': 'Phân trang', className: 'pagination' },
    meta.page > 1 &&
      h('button', { onClick: () => change(meta.page - 1) }, 'Trang trước'),
    h('span', null, 'Trang ' + meta.page + ' · ' + meta.total + ' kết quả'),
    meta.page * meta.limit < meta.total &&
      h('button', { onClick: () => change(meta.page + 1) }, 'Trang sau'),
  );
}

export function ListState({ result, retry }) {
  if (result.status === 'loading')
    return h(
      'div',
      { role: 'status', className: 'ops-loading' },
      h('span', null, 'Đang tải dữ liệu…'),
      h('i', { 'aria-hidden': true }),
      h('i', { 'aria-hidden': true }),
    );
  if (result.status === 'error')
    return h(ErrorState, {
      error: result.error,
      title:
        result.error.status === 403
          ? 'Phiên hiện tại không có quyền quản trị'
          : 'Chưa tải được dữ liệu',
      onRetry: retry,
    });
  if (result.body?.data?.length === 0)
    return h('p', { className: 'ops-empty' }, 'Không có kết quả phù hợp.');
  return null;
}

export function PageHeader({ title, description, children }) {
  return h(
    'header',
    { className: 'ops-heading' },
    h(
      'div',
      null,
      h('h1', null, title),
      description && h('p', null, description),
    ),
    children,
  );
}
export function Status({ tone = 'neutral', children }) {
  return h('span', { className: 'ops-status', 'data-tone': tone }, children);
}
export function DataTable({ label, columns, children }) {
  return h(
    'div',
    { className: 'ops-table-block' },
    h('small', { className: 'ops-scroll-tip' }, 'Cuộn ngang để xem đủ các cột'),
    h(
      'div',
      {
        className: 'admin-table-wrap',
        tabIndex: 0,
        role: 'region',
        'aria-label': label,
      },
      h(
        'table',
        null,
        h(
          'thead',
          null,
          h(
            'tr',
            null,
            columns.map((text) => h('th', { scope: 'col', key: text }, text)),
          ),
        ),
        h('tbody', null, children),
      ),
    ),
  );
}
export function Detail({ label = 'Chi tiết', children }) {
  return h(
    'details',
    { className: 'ops-detail' },
    h('summary', null, label),
    h('div', null, children),
  );
}
