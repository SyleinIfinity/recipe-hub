import { createElement as h, useState, useRef } from 'react';
import { useRead } from '../../services/api.js';
import {
  DecisionDialog,
  reportReasons,
  useDecision,
} from '../community/report.js';
import {
  ListState,
  Pages,
  PageHeader,
  DataTable,
  Status,
  Detail,
} from './list.js';
import { Link } from '../../app/router.js';

const states = {
  pending: 'Chờ xử lý',
  resolved: 'Đã xử lý',
  rejected: 'Đã bác bỏ',
};
const date = (v) => new Date(v).toLocaleString('vi-VN');
export function ModerationDecision({
  row,
  kind,
  done,
  close,
  conflict,
  draft,
}) {
  const key = [kind, row.reportId || row.targetId].join('/');
  const previous = draft?.current?.key === key ? draft.current : null;
  const [reason, setReason] = useState(previous?.reason ?? ''),
    [decision, setDecision] = useState(
      previous?.decision === 'hide' &&
        (!row.target?.available || row.target.status === 'hidden')
        ? 'resolved'
        : (previous?.decision ?? 'resolved'),
    );
  const [paused, setPaused] = useState(false);
  const action = useDecision(),
    target = row.target;
  const recipe = row.targetType === 'recipe';
  const resource = {
    recipe: 'recipes',
    review: 'reviews',
    comment: 'comments',
  }[row.targetType];
  const label =
    kind === 'resolve'
      ? 'Xử lý báo cáo'
      : kind === 'restore'
        ? 'Khôi phục nội dung'
        : kind === 'delete'
          ? recipe
            ? 'Xóa công thức'
            : 'Xóa đánh giá'
          : 'Ẩn nội dung';
  function submit(e) {
    e.preventDefault();
    const hide = decision === 'hide';
    const resolve = kind === 'resolve';
    const path = resolve
      ? '/admin/reports/' + row.reportId + '/resolve'
      : '/admin/' + resource + '/' + row.targetId + '/moderation';
    const body = resolve
      ? {
          version: row.version,
          reason,
          resolution: decision === 'rejected' ? 'rejected' : 'resolved',
          action: hide ? 'hide' : 'none',
          ...(hide ? { targetVersion: target.version } : {}),
        }
      : {
          reason,
          version: target.version,
          status:
            kind === 'restore'
              ? recipe
                ? 'normal'
                : 'visible'
              : kind === 'delete'
                ? 'deleted'
                : 'hidden',
        };
    action.send(
      path,
      'PATCH',
      body,
      (data) => {
        if (draft) draft.current = null;
        done(data);
      },
      () => {
        if (draft) draft.current = { key, reason, decision };
        conflict();
      },
    );
  }
  if (paused)
    return h(
      'p',
      { role: 'status' },
      'Một quyết định chưa xác nhận. ',
      h(
        'button',
        {
          className: 'button button-secondary',
          onClick: () => setPaused(false),
        },
        'Mở lại quyết định',
      ),
    );
  return h(
    DecisionDialog,
    {
      title: label,
      locked: action.pending,
      onClose: () => {
        if (action.uncertain) setPaused(true);
        else {
          if (draft) draft.current = null;
          close();
        }
      },
    },
    h(
      'p',
      null,
      target?.title || target?.content || 'Nội dung hiện không khả dụng.',
    ),
    h(
      'form',
      { onSubmit: submit },
      h(
        'fieldset',
        { disabled: action.pending || action.uncertain },
        kind === 'resolve' &&
          h(
            'label',
            null,
            'Quyết định',
            h(
              'select',
              {
                'aria-label': 'Quyết định',
                value: decision,
                onChange: (e) => setDecision(e.target.value),
              },
              h(
                'option',
                { value: 'resolved' },
                'Chấp nhận, giữ nguyên nội dung',
              ),
              h('option', { value: 'rejected' }, 'Bác bỏ báo cáo'),
              target?.available &&
                target.status !== 'hidden' &&
                h('option', { value: 'hide' }, 'Chấp nhận và ẩn nội dung'),
            ),
          ),
        h(
          'label',
          null,
          'Lý do quyết định',
          h('input', {
            list: 'decision-reasons',
            required: true,
            maxLength: 500,
            value: reason,
            onChange: (e) => setReason(e.target.value),
          }),
        ),
      ),
      h(
        'datalist',
        { id: 'decision-reasons' },
        [
          'Nội dung quảng cáo hoặc spam.',
          'Nội dung xúc phạm hoặc quấy rối.',
          'Nội dung vi phạm bản quyền.',
        ].map((value) => h('option', { key: value, value })),
      ),
      (kind === 'hide' || decision === 'hide') &&
        recipe &&
        h(
          'p',
          null,
          'Tác giả có thể xem lý do chọn từ danh sách gợi ý. Ghi chú tự nhập chỉ dành cho quản trị viên.',
        ),
      kind === 'delete' &&
        h(
          'p',
          { role: 'note' },
          recipe
            ? 'Công thức sẽ bị gỡ và các ảnh sẽ được tách khỏi bài. Tác giả không thể tự khôi phục.'
            : 'Đánh giá sẽ bị gỡ khỏi điểm trung bình. Người viết không thể đánh giá lại công thức này.',
        ),
      action.message && h('p', { role: 'status' }, action.message),
      h(
        'button',
        { className: 'button', disabled: action.pending || !reason.trim() },
        action.pending
          ? 'Đang xử lý…'
          : action.uncertain
            ? 'Kiểm tra lại yêu cầu'
            : kind === 'delete'
              ? 'Xác nhận xóa'
              : 'Xác nhận quyết định',
      ),
    ),
  );
}

export function AdminReports({ session }) {
  const draft = useRef(null);
  const [status, setStatus] = useState('pending'),
    [page, setPage] = useState(1),
    [reload, setReload] = useState(0);
  const [selected, setSelected] = useState(null),
    [notice, setNotice] = useState('');
  const result = useRead(
    '/admin/reports?' + new URLSearchParams({ status, page, limit: 15 }),
    reload,
    { privateRequest: true, revision: session.revision },
  );
  const { data, meta } = result.body ?? {};
  function refreshed(message) {
    setSelected(null);
    setNotice(message);
    setReload((v) => v + 1);
  }
  return h(
    'section',
    { className: 'admin-reports' },
    h(PageHeader, {
      title: 'Báo cáo cộng đồng',
      description:
        'Xem phản ánh của thành viên, kiểm tra nội dung và ghi nhận quyết định.',
    }),
    h(
      'div',
      { className: 'library-tabs', 'aria-label': 'Trạng thái báo cáo' },
      Object.entries(states).map(([v, label]) =>
        h(
          'button',
          {
            key: v,
            type: 'button',
            'aria-pressed': v === status,
            className: v === status ? 'button' : 'button button-secondary',
            onClick: () => {
              setPage(1);
              setStatus(v);
              setNotice('');
            },
          },
          label,
        ),
      ),
    ),
    notice && h('p', { role: 'status' }, notice),
    h(ListState, { result, retry: () => setReload((v) => v + 1) }),
    data?.length > 0 &&
      h(
        DataTable,
        {
          label: 'Hàng đợi báo cáo',
          columns: ['Nội dung liên quan', 'Phản ánh', 'Trạng thái', 'Thao tác'],
        },
        data.map((row) =>
          h(
            'tr',
            { key: row.reportId, className: 'report-row' },
            h(
              'th',
              { scope: 'row' },
              row.target?.available
                ? row.target.title || row.target.content
                : 'Nội dung không còn khả dụng.',
              h(
                'small',
                null,
                (row.targetType === 'recipe' ? 'Công thức' : 'Bình luận') +
                  ' · ' +
                  date(row.createdAt),
              ),
            ),
            h(
              'td',
              null,
              h('strong', null, reportReasons[row.reason]),
              row.details &&
                h(
                  'small',
                  null,
                  row.details.length > 120
                    ? row.details.slice(0, 120) + '…'
                    : row.details,
                ),
              row.details?.length > 120 &&
                h(Detail, { label: 'Chi tiết báo cáo' }, row.details),
            ),
            h(
              'td',
              null,
              h(
                Status,
                { tone: row.status === 'pending' ? 'warn' : 'neutral' },
                row.processing ? 'Đang xử lý' : states[row.status],
              ),
              row.reviewedAt &&
                h(
                  Detail,
                  { label: 'Quyết định' },
                  date(row.reviewedAt),
                  h('p', null, 'Quản trị viên ' + row.reviewedBy),
                  h(
                    'p',
                    null,
                    (row.resolutionAction === 'hide'
                      ? 'Đã ẩn nội dung. '
                      : 'Giữ nguyên nội dung. ') + (row.resolutionNote || ''),
                  ),
                ),
            ),
            h(
              'td',
              null,
              !row.processing &&
                h(
                  'div',
                  { className: 'review-buttons' },
                  row.status === 'pending' &&
                    h(
                      'button',
                      {
                        className: 'button',
                        'aria-disabled': Boolean(selected),
                        onClick: () =>
                          !selected && setSelected({ row, kind: 'resolve' }),
                      },
                      'Xử lý báo cáo',
                    ),
                  row.target?.available &&
                    h(
                      'button',
                      {
                        className: 'button button-secondary',
                        'aria-disabled': Boolean(selected),
                        onClick: () =>
                          !selected &&
                          setSelected({
                            row,
                            kind:
                              row.target.status === 'hidden'
                                ? 'restore'
                                : 'hide',
                          }),
                      },
                      row.target.status === 'hidden'
                        ? 'Khôi phục nội dung'
                        : 'Ẩn nội dung',
                    ),
                ),
              h(
                Link,
                {
                  className: 'text-link',
                  href: '/admin/audit-logs?targetId=' + row.reportId,
                },
                'Xem nhật ký',
              ),
            ),
          ),
        ),
      ),
    h(Pages, { meta, change: setPage }),
    selected &&
      h(ModerationDecision, {
        ...selected,
        draft,
        close: () => setSelected(null),
        done: () => refreshed('Đã ghi nhận quyết định.'),
        conflict: () =>
          refreshed(
            'Trạng thái đã thay đổi. Vui lòng xem lại báo cáo và nội dung trước khi quyết định.',
          ),
      }),
  );
}
