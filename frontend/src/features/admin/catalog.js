import { useAdminFilter } from './filters.js';
import { createElement as h, useRef, useState } from 'react';
import { requestApi, useRead } from '../../services/api.js';
import { confirmResponse } from '../account/forms.js';
import { DecisionDialog } from '../community/report.js';
import { Pages, ListState, PageHeader, Status, DataTable } from './list.js';

function field(label, name, value, options = {}) {
  const { multiline, ...attrs } = options;
  return h(
    'label',
    { key: name },
    label,
    h(multiline ? 'textarea' : 'input', {
      name,
      defaultValue: value ?? '',
      ...attrs,
    }),
  );
}

function CatalogForm({ categories, entry, endpoint, close, changed }) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [needsReview, setNeedsReview] = useState(false);
  const locked = useRef(false);
  const noun = categories ? 'danh mục' : 'nguyên liệu';
  async function submit(e) {
    e.preventDefault();
    if (locked.current || needsReview) return;
    const form = new FormData(e.currentTarget);
    const body = { name: form.get('name'), isActive: form.has('active') };
    if (categories) {
      const slug = form.get('slug').trim();
      if (slug) body.slug = slug;
      body.description = form.get('description');
      body.sortOrder = Number(form.get('sortOrder'));
    } else {
      body.aliases = form
        .get('aliases')
        .split(/\r?\n/u)
        .map((v) => v.trim())
        .filter(Boolean);
      body.defaultUnit = form.get('defaultUnit');
      body.group = form.get('group');
    }
    if (entry.id) body.version = entry.version;
    locked.current = true;
    setPending(true);
    setMessage('');
    try {
      const response = await requestApi(
        entry.id ? endpoint + '/' + entry.id : endpoint,
        { method: entry.id ? 'PATCH' : 'POST', body },
      );
      confirmResponse(response, entry.id ? 200 : 201);
      changed('Đã lưu ' + response.data.name + '.');
    } catch (error) {
      if (error.mutationOutcomeUncertain || error.code === 'VERSION_CONFLICT') {
        setNeedsReview(true);
        setMessage(
          error.code === 'VERSION_CONFLICT'
            ? 'Mục này đã thay đổi. Bạn có thể sao chép nội dung vừa nhập trước khi trở về danh sách để xem bản mới.'
            : 'Chưa xác nhận được kết quả lưu. Bạn có thể sao chép nội dung rồi tải lại danh sách để kiểm tra.',
        );
      } else {
        setMessage(
          error.status === 409
            ? 'Tên, bí danh hoặc slug đã được sử dụng.'
            : error.status === 422
              ? 'Kiểm tra tên, độ dài và các giá trị vừa nhập.'
              : 'Chưa lưu được thay đổi. Vui lòng kiểm tra lại.',
        );
      }
    } finally {
      locked.current = false;
      setPending(false);
    }
  }
  return h(
    DecisionDialog,
    {
      title: (entry.id ? 'Sửa ' : 'Thêm ') + noun,
      locked: pending,
      onClose: needsReview
        ? () => changed('Đã tải lại danh sách để đối chiếu.')
        : close,
    },
    h(
      'form',
      { onSubmit: submit },
      h(
        'fieldset',
        { className: 'catalog-fields', disabled: pending },
        field('Tên ' + noun, 'name', entry.name, {
          required: true,
          maxLength: 100,
        }),
        categories
          ? [
              field('Slug', 'slug', entry.slug, {
                required: Boolean(entry.id),
                maxLength: 100,
              }),
              field('Mô tả', 'description', entry.description, {
                multiline: true,
                maxLength: 1000,
              }),
              field('Thứ tự', 'sortOrder', entry.sortOrder ?? 0, {
                type: 'number',
                required: true,
                min: 0,
                max: 100000,
              }),
            ]
          : [
              field(
                'Tên khác (mỗi dòng một tên)',
                'aliases',
                entry.aliases?.join('\n'),
                { multiline: true, maxLength: 2020 },
              ),
              field('Đơn vị mặc định', 'defaultUnit', entry.defaultUnit, {
                maxLength: 32,
              }),
              field('Nhóm nguyên liệu', 'group', entry.group, {
                maxLength: 80,
              }),
            ],
        h(
          'label',
          null,
          h('input', {
            type: 'checkbox',
            name: 'active',
            defaultChecked: entry.isActive ?? true,
          }),
          ' Hiển thị trong catalog công khai',
        ),
      ),
      message && h('p', { role: 'status' }, message),
      h(
        'button',
        { className: 'button', disabled: pending || needsReview },
        pending ? 'Đang lưu…' : 'Lưu ' + noun,
      ),
    ),
  );
}

export function AdminCatalog({ page: route, session }) {
  const categories = route === 'adminCategories';
  const endpoint = '/admin/' + (categories ? 'categories' : 'ingredients');
  const noun = categories ? 'danh mục' : 'nguyên liệu';
  const [page, setPage] = useState(1),
    [q, setQ] = useAdminFilter(route + '.q', ''),
    [term, setTerm] = useState(q);
  const [active, setActive] = useAdminFilter(route + '.active', ''),
    [reload, setReload] = useState(0);
  const [selected, setSelected] = useState(null),
    [notice, setNotice] = useState('');
  const params = new URLSearchParams({ page, limit: 20 });
  if (q) params.set('q', q);
  if (active) params.set('active', active);
  const result = useRead(endpoint + '?' + params, reload, {
    privateRequest: true,
    revision: session.revision,
  });
  function refresh(note) {
    setNotice(note);
    setSelected(null);
    setReload((v) => v + 1);
  }
  return h(
    'section',
    null,
    h(
      PageHeader,
      {
        title: 'Quản lý ' + noun,
        description: categories
          ? 'Sắp xếp danh mục và điều chỉnh khả năng hiển thị trong bếp.'
          : 'Quản lý tên chuẩn, bí danh và trạng thái nguyên liệu.',
      },
      h(
        'button',
        { className: 'button', type: 'button', onClick: () => setSelected({}) },
        'Thêm ' + noun,
      ),
    ),
    h(
      'form',
      {
        className: 'admin-filters',
        onSubmit: (e) => {
          e.preventDefault();
          setQ(term.trim());
          setPage(1);
        },
      },
      h(
        'label',
        null,
        categories
          ? 'Tên hoặc slug bắt đầu bằng'
          : 'Tên hoặc bí danh bắt đầu bằng',
        h('input', {
          type: 'search',
          maxLength: 100,
          value: term,
          onChange: (e) => setTerm(e.target.value),
        }),
      ),
      h('button', { className: 'button button-secondary' }, 'Tìm'),
      h(
        'label',
        null,
        'Trạng thái',
        h(
          'select',
          {
            value: active,
            onChange: (e) => {
              setActive(e.target.value);
              setPage(1);
            },
          },
          h('option', { value: '' }, 'Tất cả'),
          h('option', { value: 'true' }, 'Đang dùng'),
          h('option', { value: 'false' }, 'Đã vô hiệu hóa'),
        ),
      ),
      (active || term || q) &&
        h(
          'button',
          {
            type: 'button',
            className: 'ops-reset',
            onClick: () => {
              setActive('');
              setTerm('');
              setQ('');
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
          label: 'Danh sách ' + noun,
          columns: [
            'Tên',
            categories ? 'Slug' : 'Tên khác',
            categories ? 'Thứ tự' : 'Đơn vị',
            'Trạng thái',
            'Thao tác',
          ],
        },
        result.body.data.map((entry) =>
          h(
            'tr',
            { key: entry.id },
            h('th', { scope: 'row' }, entry.name),
            h(
              'td',
              null,
              categories ? entry.slug : entry.aliases.join(', ') || '—',
            ),
            h(
              'td',
              null,
              categories ? entry.sortOrder : entry.defaultUnit || '—',
            ),
            h(
              'td',
              null,
              h(
                Status,
                { tone: entry.isActive ? 'good' : 'neutral' },
                entry.isActive ? 'Đang dùng' : 'Đã vô hiệu hóa',
              ),
            ),
            h(
              'td',
              null,
              h(
                'button',
                {
                  className: 'button button-secondary',
                  'aria-label': 'Sửa ' + entry.name,
                  onClick: () => setSelected(entry),
                },
                'Sửa',
              ),
            ),
          ),
        ),
      ),
    h(Pages, { meta: result.body?.meta, change: setPage }),
    selected &&
      h(CatalogForm, {
        entry: selected,
        endpoint,
        categories,
        close: () => setSelected(null),
        changed: refresh,
      }),
  );
}
