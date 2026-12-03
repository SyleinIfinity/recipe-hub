import { createElement as h, useState } from 'react';
import { Link } from '../../app/router.js';
import { useRead } from '../../services/api.js';
import { Icon } from '../../components/ui/primitives.js';
import { PageHeader, ListState } from './list.js';

const labels = {
  total: 'Tổng số',
  active: 'Đang hoạt động',
  suspended: 'Đã khóa',
  draft: 'Bản nháp',
  published: 'Đã đăng',
  public: 'Đủ điều kiện công khai',
  hidden: 'Bị ẩn',
  deleted: 'Đã xóa mềm',
  pending: 'Chờ xử lý',
  processing: 'Đang xử lý',
  resolved: 'Đã xử lý',
  rejected: 'Bác bỏ',
  visibleComments: 'Bình luận và phản hồi hiển thị',
  visibleReviews: 'Đánh giá hiển thị',
  favorites: 'Lượt thích đã lưu',
  bookmarks: 'Lượt lưu món',
  inactive: 'Đã vô hiệu hóa',
  recentDecisions: 'Quyết định trong 7 ngày',
  pendingRecovery: 'Chưa hoàn tất đối soát',
};
function metrics(title, values) {
  return h(
    'section',
    { className: 'dashboard-metrics' },
    h('h3', null, title),
    h(
      'dl',
      null,
      Object.entries(values).map(([key, value]) =>
        h(
          'div',
          { key },
          h('dt', null, labels[key]),
          h('dd', null, value.toLocaleString('vi-VN')),
        ),
      ),
    ),
  );
}

const day = 86400000;
const isoDay = (date) => new Date(date).toISOString().slice(0, 10);
function initialPeriod() {
  const midnight = Date.parse(isoDay(Date.now()) + 'T00:00:00Z');
  return {
    from: isoDay(midnight - 29 * day),
    to: isoDay(midnight + day),
    granularity: 'day',
    timezone: 'Asia/Ho_Chi_Minh',
  };
}

function Activity({ session }) {
  const [field, setField] = useState('publications');
  const [period, setPeriod] = useState(initialPeriod),
    [error, setError] = useState(''),
    [reload, setReload] = useState(0);
  const params = new URLSearchParams({
    ...period,
    from: period.from + 'T00:00:00Z',
    to: period.to + 'T00:00:00Z',
  });
  const result = useRead('/admin/dashboard/activity?' + params, reload, {
    privateRequest: true,
    revision: session.revision,
  });
  const series = result.body?.data.buckets;
  const fields = [
    ['registrations', 'Tài khoản mới'],
    ['publications', 'Đăng lần đầu'],
    ['reportsCreated', 'Báo cáo mới'],
    ['reportsReviewed', 'Đã xem xét'],
    ['decisions', 'Quyết định'],
  ];
  const maxima = Object.fromEntries(
    fields.map(([key]) => [
      key,
      Math.max(1, ...(series ?? []).map((row) => row[key])),
    ]),
  );
  function apply(e) {
    e.preventDefault();
    const next = Object.fromEntries(new FormData(e.currentTarget));
    const span = Date.parse(next.to) - Date.parse(next.from);
    if (!(span > 0 && span <= 366 * day)) {
      setError('Chọn ngày kết thúc sau ngày bắt đầu, tối đa 366 ngày.');
      return;
    }
    setError('');
    setPeriod(next);
  }
  return h(
    'section',
    { className: 'ops-panel ops-activity' },
    h('h2', null, 'Hoạt động theo thời gian'),
    h(
      'form',
      { className: 'admin-filters', onSubmit: apply },
      h(
        'label',
        null,
        'Từ ngày (UTC)',
        h('input', {
          name: 'from',
          type: 'date',
          required: true,
          defaultValue: period.from,
        }),
      ),
      h(
        'label',
        null,
        'Đến trước ngày (UTC)',
        h('input', {
          name: 'to',
          type: 'date',
          required: true,
          defaultValue: period.to,
        }),
      ),
      h(
        'label',
        null,
        'Gộp theo',
        h(
          'select',
          { name: 'granularity', defaultValue: period.granularity },
          h('option', { value: 'day' }, 'Ngày'),
          h('option', { value: 'week' }, 'Tuần từ thứ Hai'),
          h('option', { value: 'month' }, 'Tháng'),
        ),
      ),
      h(
        'label',
        null,
        'Múi giờ chia kỳ',
        h(
          'select',
          { name: 'timezone', defaultValue: period.timezone },
          h('option', { value: 'Asia/Ho_Chi_Minh' }, 'Việt Nam'),
          h('option', { value: 'UTC' }, 'UTC'),
        ),
      ),
      h('button', { className: 'button button-secondary' }, 'Xem thống kê'),
    ),
    error && h('p', { role: 'alert' }, error),
    h(ListState, { result, retry: () => setReload((v) => v + 1) }),
    series?.length === 0 &&
      h('p', null, 'Chưa có sự kiện trong khoảng đã chọn.'),
    series?.length > 0 &&
      h(
        'div',
        {
          className: 'admin-table-wrap',
          tabIndex: 0,
          role: 'region',
          'aria-label': 'Hoạt động theo kỳ',
        },
        h(
          'figure',
          { className: 'ops-trend' },
          h(
            'figcaption',
            null,
            h(
              'label',
              null,
              'Chỉ số theo kỳ',
              h(
                'select',
                { value: field, onChange: (e) => setField(e.target.value) },
                fields.map(([key, title]) =>
                  h('option', { key, value: key }, title),
                ),
              ),
            ),
            h('small', null, 'Tối đa 12 kỳ gần nhất có sự kiện'),
          ),
          h(
            'ol',
            null,
            series.slice(-12).map((row) =>
              h(
                'li',
                { key: row.start },
                h(
                  'div',
                  { className: 'ops-trend-column' },
                  h(
                    'div',
                    {
                      style: {
                        height: (100 * row[field]) / maxima[field] + '%',
                      },
                    },
                    h('b', null, row[field]),
                  ),
                ),
                h(
                  'time',
                  { dateTime: row.start },
                  new Date(row.start).toLocaleDateString('vi-VN', {
                    timeZone: period.timezone,
                    day: 'numeric',
                    month: 'numeric',
                  }),
                ),
              ),
            ),
          ),
        ),
        h(
          'details',
          { className: 'ops-event-table' },
          h('summary', null, 'Bảng số liệu tất cả các kỳ'),
          h(
            'table',
            null,
            h(
              'caption',
              null,
              'Số sự kiện theo kỳ có phát sinh, nhóm theo ' +
                period.timezone +
                '. Độ dài thanh so với kỳ cao nhất trong từng cột.',
            ),
            h(
              'thead',
              null,
              h(
                'tr',
                null,
                ['Đầu kỳ', ...fields.map(([, title]) => title)].map((t) =>
                  h('th', { key: t, scope: 'col' }, t),
                ),
              ),
            ),
            h(
              'tbody',
              null,
              series.map((row) =>
                h(
                  'tr',
                  { key: row.start },
                  h(
                    'th',
                    { scope: 'row' },
                    new Date(row.start).toLocaleDateString('vi-VN', {
                      timeZone: period.timezone,
                    }),
                  ),
                  fields.map(([key]) =>
                    h(
                      'td',
                      { key },
                      h(
                        'span',
                        {
                          className: 'activity-count',
                          style: {
                            '--bar-width': (100 * row[key]) / maxima[key] + '%',
                          },
                        },
                        row[key],
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
  );
}

function Metric({ title, value, href, icon }) {
  return h(
    Link,
    { className: 'ops-metric', href },
    h('span', null, h(Icon, { name: icon, size: 18 }), title),
    h('strong', null, value.toLocaleString('vi-VN')),
    h(Icon, { name: 'forward', size: 16 }),
  );
}

export function Dashboard({ session }) {
  const [reload, setReload] = useState(0);
  const result = useRead('/admin/dashboard/summary', reload, {
    privateRequest: true,
    revision: session.revision,
  });
  const data = result.body?.data;
  return h(
    'section',
    { className: 'admin-dashboard' },
    h(PageHeader, {
      title: 'Tổng quan quản trị',
      description: data
        ? 'Số liệu hiện tại · ' +
          new Date(data.generatedAt).toLocaleString('vi-VN')
        : 'Số liệu hiện tại của Recipe Hub',
    }),
    h(ListState, { result, retry: () => setReload((v) => v + 1) }),
    data &&
      h(
        'section',
        { 'aria-label': 'Chỉ số chính', className: 'ops-metrics' },
        h(Metric, {
          title: 'Tổng tài khoản',
          value: data.users.total,
          href: '/admin/users',
          icon: 'user',
        }),
        h(Metric, {
          title: 'Công thức công khai',
          value: data.recipes.public,
          href: '/admin/recipes',
          icon: 'book',
        }),
        h(Metric, {
          title: 'Báo cáo chờ xử lý',
          value: data.reports.pending,
          href: '/admin/reports',
          icon: 'flag',
        }),
        h(Metric, {
          title: 'Chờ đối soát',
          value: data.audit.pendingRecovery,
          href: '/admin/audit-logs',
          icon: 'clock',
        }),
      ),
    data &&
      h(
        'div',
        { className: 'ops-overview-pair' },
        h(
          'section',
          { className: 'ops-panel' },
          h('h2', null, 'Công thức công khai theo danh mục'),
          data.topCategories.length === 0
            ? h('p', { className: 'ops-empty' }, 'Chưa có công thức công khai.')
            : h(
                'ol',
                {
                  className: 'category-counts',
                  'aria-label':
                    'Tối đa 20 danh mục có nhiều món công khai nhất',
                },
                data.topCategories.map((row) =>
                  h(
                    'li',
                    { key: row.categoryId },
                    h('span', null, row.name ?? 'Danh mục không khả dụng'),
                    h('meter', {
                      min: 0,
                      max: data.topCategories[0].count,
                      value: row.count,
                      'aria-hidden': true,
                    }),
                    h('strong', null, row.count),
                  ),
                ),
              ),
        ),
        h(
          'section',
          { className: 'ops-panel ops-attention' },
          h('h2', null, 'Cần xử lý'),
          h(
            Link,
            { href: '/admin/reports' },
            h(Icon, { name: 'flag', size: 20 }),
            h('span', null, 'Báo cáo chờ quyết định'),
            h('strong', null, data.reports.pending),
            h(Icon, { name: 'arrow', size: 16 }),
          ),
          h(
            Link,
            { href: '/admin/audit-logs' },
            h(Icon, { name: 'clock', size: 20 }),
            h('span', null, 'Quyết định chờ đối soát'),
            h('strong', null, data.audit.pendingRecovery),
            h(Icon, { name: 'arrow', size: 16 }),
          ),
        ),
      ),
    h(Activity, { session }),
    data &&
      h(
        'section',
        { className: 'ops-panel' },
        h('h2', null, 'Trạng thái hiện tại'),
        h(
          'p',
          null,
          'Tổng công thức gồm cả bài đã xóa mềm. Một bài đã đăng cũng có thể bị ẩn.',
        ),
        h(
          'div',
          { className: 'dashboard-groups' },
          metrics('Tài khoản', data.users),
          metrics('Công thức', data.recipes),
          metrics('Báo cáo', data.reports),
          metrics('Cộng đồng', data.community),
          metrics('Danh mục', data.catalog.categories),
          metrics('Nguyên liệu', data.catalog.ingredients),
          metrics('Nhật ký', data.audit),
        ),
      ),
  );
}
