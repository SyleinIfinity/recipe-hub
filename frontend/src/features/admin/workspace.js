import { FilterContext, useAdminFilter } from './filters.js';
import { createElement as h, useState, useRef } from 'react';
import { Link } from '../../app/router.js';
import { useRead } from '../../services/api.js';
import {
  Pages,
  ListState,
  PageHeader,
  DataTable,
  Status,
  Detail,
} from './list.js';
import { DecisionDialog, useDecision } from '../community/report.js';
import { Dashboard } from './dashboard.js';
import { AdminReviews } from './reviews.js';
import { AdminRecipes } from './recipes.js';
import { AdminCatalog } from './catalog.js';
import { AdminReports } from './reports.js';

const statusNames = {
  active: 'Hoạt động',
  suspended: 'Đã khóa',
  pending: 'Chờ xử lý',
  applied: 'Đã áp dụng',
  conflict: 'Xung đột',
  not_found: 'Không tìm thấy',
  hidden: 'Ẩn',
  deleted: 'Đã xóa',
  normal: 'Bình thường',
  visible: 'Hiển thị',
  resolved: 'Đã xử lý',
  rejected: 'Bác bỏ',
};
const actionNames = {
  user_status_change: 'Trạng thái tài khoản',
  review_moderation: 'Kiểm duyệt đánh giá',
  recipe_moderation: 'Kiểm duyệt công thức',
  comment_moderation: 'Kiểm duyệt bình luận',
  report_resolution: 'Xử lý báo cáo',
};
const targets = {
  user: 'Tài khoản',
  recipe: 'Công thức',
  review: 'Đánh giá',
  comment: 'Bình luận',
  report: 'Báo cáo',
};
const date = (value) => new Date(value).toLocaleString('vi-VN');
function filter(name, value, onChange, options) {
  return h(
    'label',
    null,
    name,
    h(
      'select',
      { 'aria-label': name, value, onChange: (e) => onChange(e.target.value) },
      h('option', { value: '' }, 'Tất cả'),
      Object.entries(options).map(([key, label]) =>
        h('option', { key, value: key }, label),
      ),
    ),
  );
}
function ChangeStatus({ user, close, refresh, draft }) {
  const key = user.id + '/' + user.status;
  const [reason, setReason] = useState(
      draft.current?.key === key ? draft.current.reason : '',
    ),
    [paused, setPaused] = useState(false),
    decision = useDecision();
  const status = user.status === 'active' ? 'suspended' : 'active',
    verb = status === 'suspended' ? 'Khóa tài khoản' : 'Mở khóa tài khoản';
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
      title: verb,
      locked: decision.pending,
      onClose: () => {
        if (decision.uncertain) setPaused(true);
        else {
          draft.current = null;
          close();
        }
      },
    },
    h('p', null, user.displayName + ' · ' + user.email),
    h(
      'p',
      null,
      status === 'suspended'
        ? 'Các phiên hiện tại sẽ mất hiệu lực và công thức của người này sẽ ngừng hiển thị công khai.'
        : 'Người dùng cần đăng nhập lại sau khi được mở khóa.',
    ),
    h(
      'form',
      {
        onSubmit: (e) => {
          e.preventDefault();
          decision.send(
            '/admin/users/' + user.id + '/status',
            'PATCH',
            { status, reason, version: user.statusVersion },
            () => {
              draft.current = null;
              refresh('Đã cập nhật trạng thái tài khoản.');
            },
            () => {
              draft.current = { key, reason };
              refresh(
                'Tài khoản đã thay đổi hoặc có quyết định cần đối soát. Hãy kiểm tra lại nhật ký.',
              );
            },
          );
        },
      },
      h(
        'label',
        null,
        'Lý do quyết định',
        h('input', {
          required: true,
          minLength: 3,
          maxLength: 500,
          value: reason,
          disabled: decision.pending || decision.uncertain,
          onChange: (e) => setReason(e.target.value),
        }),
      ),
      decision.message && h('p', { role: 'status' }, decision.message),
      h(
        'button',
        {
          className: 'button',
          disabled: decision.pending || reason.trim().length < 3,
        },
        decision.pending
          ? 'Đang xử lý…'
          : decision.uncertain
            ? 'Kiểm tra lại yêu cầu'
            : 'Xác nhận quyết định',
      ),
    ),
  );
}
function Users({ session }) {
  const draft = useRef(null);
  const [page, setPage] = useState(1),
    [status, setStatus] = useAdminFilter('users.status', ''),
    [role, setRole] = useAdminFilter('users.role', '');
  const [q, setQ] = useAdminFilter('users.q', ''),
    [term, setTerm] = useState(q),
    [reload, setReload] = useState(0),
    [notice, setNotice] = useState(''),
    [selected, setSelected] = useState(null);
  const params = new URLSearchParams({ page, limit: 20 });
  if (q) params.set('q', q);
  if (role) params.set('role', role);
  if (status) params.set('status', status);
  const result = useRead('/admin/users?' + params, reload, {
    privateRequest: true,
    revision: session.revision,
  });
  function change(fn, v) {
    fn(v);
    setPage(1);
  }
  function refresh(msg) {
    setSelected(null);
    setNotice(msg);
    setReload((v) => v + 1);
  }
  return h(
    'section',
    null,
    h(PageHeader, {
      title: 'Quản lý tài khoản',
      description:
        'Tra cứu thành viên, quyền truy cập và trạng thái tài khoản.',
    }),
    h(
      'form',
      {
        className: 'admin-filters',
        onSubmit: (e) => {
          e.preventDefault();
          change(setQ, term.trim());
        },
      },
      h(
        'label',
        null,
        'Tên hoặc email bắt đầu bằng',
        h('input', {
          type: 'search',
          minLength: 2,
          maxLength: 80,
          value: term,
          onChange: (e) => setTerm(e.target.value),
        }),
      ),
      filter('Trạng thái', status, (v) => change(setStatus, v), {
        active: 'Hoạt động',
        suspended: 'Đã khóa',
      }),
      filter('Vai trò', role, (v) => change(setRole, v), {
        user: 'Người dùng',
        admin: 'Quản trị viên',
      }),
      h('button', { className: 'button button-secondary' }, 'Tìm tài khoản'),
      (status || role || q || term) &&
        h(
          'button',
          {
            type: 'button',
            className: 'ops-reset',
            onClick: () => {
              setStatus('');
              setRole('');
              setQ('');
              setTerm('');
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
          label: 'Danh sách tài khoản',
          columns: ['Tài khoản', 'Vai trò', 'Trạng thái', 'Thao tác'],
        },
        result.body.data.map((row) =>
          h(
            'tr',
            { key: row.id },
            h(
              'td',
              null,
              h(
                'div',
                { className: 'ops-directory-name' },
                h(
                  'span',
                  { className: 'ops-avatar', 'aria-hidden': true },
                  row.displayName.slice(0, 1),
                ),
                h(
                  'div',
                  null,
                  h('strong', null, row.displayName),
                  h('small', null, row.email),
                ),
              ),
            ),
            h(
              'td',
              null,
              row.role === 'admin' ? 'Quản trị viên' : 'Người dùng',
            ),
            h(
              'td',
              null,
              h(
                Status,
                { tone: row.status === 'active' ? 'good' : 'warn' },
                statusNames[row.status],
              ),
            ),
            h(
              'td',
              null,
              row.role === 'user' &&
                h(
                  'button',
                  {
                    className: 'button button-secondary',
                    disabled: Boolean(selected),
                    onClick: () => setSelected(row),
                  },
                  row.status === 'active'
                    ? 'Khóa tài khoản'
                    : 'Mở khóa tài khoản',
                ),
              h(
                Link,
                {
                  className: 'text-link',
                  href: '/admin/audit-logs?targetId=' + row.id,
                },
                'Xem nhật ký',
              ),
            ),
          ),
        ),
      ),
    h(Pages, { meta: result.body?.meta, change: setPage }),
    selected &&
      h(ChangeStatus, {
        user: selected,
        draft,
        close: () => setSelected(null),
        refresh,
      }),
  );
}
function Audit({ session, search }) {
  const targetId = new URLSearchParams(search).get('targetId');
  const [page, setPage] = useState(1),
    [action, setAction] = useState(''),
    [outcome, setOutcome] = useState(''),
    [reload, setReload] = useState(0);
  const params = new URLSearchParams({ page, limit: 20 });
  if (targetId) params.set('targetId', targetId);
  if (action) params.set('action', action);
  if (outcome) params.set('outcome', outcome);
  const result = useRead('/admin/audit-logs?' + params, reload, {
    privateRequest: true,
    revision: session.revision,
  });
  const state = (v) =>
    v?.status
      ? (statusNames[v.status] || v.status) +
        (Number.isInteger(v.version) ? ' · v' + v.version : '')
      : 'Chưa ghi nhận';
  return h(
    'section',
    null,
    h(PageHeader, {
      title: 'Nhật ký quản trị',
      description: 'Tra cứu quyết định, kết quả áp dụng và lịch sử đối soát.',
    }),
    targetId &&
      h(
        'p',
        null,
        'Đối tượng ' + targetId + ' · ',
        h(Link, { href: '/admin/audit-logs' }, 'Xem tất cả'),
      ),
    h(
      'div',
      { className: 'admin-filters' },
      filter(
        'Thao tác',
        action,
        (v) => {
          setPage(1);
          setAction(v);
        },
        actionNames,
      ),
      filter(
        'Kết quả',
        outcome,
        (v) => {
          setPage(1);
          setOutcome(v);
        },
        {
          pending: 'Chờ xử lý',
          applied: 'Đã áp dụng',
          conflict: 'Xung đột',
          not_found: 'Không tìm thấy',
        },
      ),
      h(
        'button',
        {
          className: 'button button-secondary',
          onClick: () => setReload((v) => v + 1),
        },
        'Tải lại',
      ),
    ),
    h(ListState, { result, retry: () => setReload((v) => v + 1) }),
    result.body?.data?.length > 0 &&
      h(
        DataTable,
        {
          label: 'Sự kiện quản trị',
          columns: ['Quyết định', 'Đối tượng', 'Kết quả', 'Thời điểm'],
        },
        result.body.data.map((row) =>
          h(
            'tr',
            { key: row.auditId },
            h(
              'th',
              { scope: 'row' },
              actionNames[row.action] || row.action,
              h(
                Detail,
                { label: row.reason || 'Chi tiết quyết định' },
                h('p', null, state(row.before) + ' → ' + state(row.after)),
                h('p', null, 'Mã quản trị viên ' + row.actorId),
                row.reconciledAt &&
                  h('p', null, 'Đã đối soát ' + date(row.reconciledAt)),
              ),
            ),
            h(
              'td',
              null,
              targets[row.targetType],
              h('code', { className: 'ops-id' }, row.targetId),
            ),
            h(
              'td',
              null,
              h(
                Status,
                { tone: row.outcome === 'applied' ? 'good' : 'warn' },
                statusNames[row.outcome],
              ),
            ),
            h(
              'td',
              null,
              h('time', { dateTime: row.createdAt }, date(row.createdAt)),
            ),
          ),
        ),
      ),
    h(Pages, { meta: result.body?.meta, change: setPage }),
  );
}

const screens = {
  adminDashboard: Dashboard,
  adminUsers: Users,
  adminAudit: Audit,
  adminRecipes: AdminRecipes,
  adminReviews: AdminReviews,
  adminCategories: AdminCatalog,
  adminIngredients: AdminCatalog,
  moderationQueue: AdminReports,
};
export function AdminWorkspace({ page, search, session, filters }) {
  return h(
    FilterContext.Provider,
    { value: filters },
    h(screens[page], { key: page, page, session, search }),
  );
}
