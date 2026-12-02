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
    return h('p', { role: 'status' }, 'Đang tải dữ liệu…');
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
    return h('p', null, 'Không có kết quả phù hợp.');
  return null;
}
