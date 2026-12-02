import { createElement as h, useState } from 'react';
import { adminRoutes } from '../../app/registry.js';
import { Link } from '../../app/router.js';
import { useRead } from '../../services/api.js';
import { Pages, ListState } from './list.js';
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
function ChangeStatus({ user, close, refresh }) {
  const [reason, setReason] = useState(''),
    decision = useDecision();
  const status = user.status === 'active' ? 'suspended' : 'active',
    verb = status === 'suspended' ? 'Khóa tài khoản' : 'Mở khóa tài khoản';
  return h(
    DecisionDialog,
    {
      title: verb,
      locked: decision.pending,
      onClose: () => {
        if (decision.uncertain)
          refresh(
            'Đã yêu cầu tải lại trạng thái tài khoản. Kiểm tra nhật ký trước khi tạo quyết định khác.',
          );
        else close();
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
            () => refresh('Đã cập nhật trạng thái tài khoản.'),
            () =>
              refresh(
                'Tài khoản đã thay đổi hoặc có quyết định cần đối soát. Hãy kiểm tra lại nhật ký.',
              ),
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
  const [page, setPage] = useState(1),
    [status, setStatus] = useState(''),
    [role, setRole] = useState('');
  const [term, setTerm] = useState(''),
    [q, setQ] = useState(''),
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
    h('h1', null, 'Quản lý tài khoản'),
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
      h('button', { className: 'button button-secondary' }, 'Tìm tài khoản'),
      filter('Trạng thái', status, (v) => change(setStatus, v), {
        active: 'Hoạt động',
        suspended: 'Đã khóa',
      }),
      filter('Vai trò', role, (v) => change(setRole, v), {
        user: 'Người dùng',
        admin: 'Quản trị viên',
      }),
    ),
    notice && h('p', { role: 'status' }, notice),
    h(ListState, { result, retry: () => setReload((v) => v + 1) }),
    result.body?.data?.length > 0 &&
      h(
        'div',
        {
          className: 'admin-table-wrap',
          tabIndex: 0,
          role: 'region',
          'aria-label': 'Danh sách tài khoản',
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
              ['Tài khoản', 'Vai trò', 'Trạng thái', 'Thao tác'].map((text) =>
                h('th', { scope: 'col', key: text }, text),
              ),
            ),
          ),
          h(
            'tbody',
            null,
            result.body.data.map((row) =>
              h(
                'tr',
                { key: row.id },
                h(
                  'td',
                  null,
                  h('strong', null, row.displayName),
                  h('small', null, row.email),
                ),
                h(
                  'td',
                  null,
                  row.role === 'admin' ? 'Quản trị viên' : 'Người dùng',
                ),
                h('td', null, statusNames[row.status]),
                h(
                  'td',
                  null,
                  row.role === 'user' &&
                    h(
                      'button',
                      {
                        className: 'button button-secondary',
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
        ),
      ),
    h(Pages, { meta: result.body?.meta, change: setPage }),
    selected &&
      h(ChangeStatus, {
        user: selected,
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
    h('h1', null, 'Nhật ký quản trị'),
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
    result.body?.data?.map((row) =>
      h(
        'article',
        { key: row.auditId, className: 'report-row' },
        h(
          'header',
          null,
          h(
            'h2',
            null,
            actionNames[row.action] + ' · ' + statusNames[row.outcome],
          ),
          h('time', { dateTime: row.createdAt }, date(row.createdAt)),
        ),
        h('p', null, row.reason),
        h('p', null, state(row.before) + ' → ' + state(row.after)),
        h(
          'small',
          null,
          'Quản trị viên ' +
            row.actorId +
            ' · ' +
            targets[row.targetType] +
            ' ' +
            row.targetId,
        ),
        row.reconciledAt &&
          h('p', null, 'Đã đối soát ' + date(row.reconciledAt)),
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
export function AdminWorkspace({ page, search, session }) {
  return h(
    'div',
    { className: 'admin-workspace' },
    h(
      'nav',
      { 'aria-label': 'Quản trị' },
      adminRoutes.map((r) =>
        h(
          Link,
          {
            key: r.id,
            href: r.pattern,
            'aria-current': r.id === page ? 'page' : undefined,
          },
          r.title,
        ),
      ),
    ),
    h(screens[page], { key: page, page, session, search }),
  );
}
