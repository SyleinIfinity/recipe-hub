import { createElement as h, useEffect, useRef, useState } from 'react';
import { Link, navigate } from '../app/router.js';
import { requestApi, useRead } from '../services/api.js';
import { ErrorState, Icon, RecipeImage } from '../components/ui/primitives.js';
import { RecipePagination } from '../components/ui/RecipePagination.js';
import { RecipeCard } from '../components/kitchen/RecipeCard.js';
import { DecisionDialog } from './community/report.js';
import { confirmResponse } from './account/forms.js';
import { useOperation } from './cooking/controls.js';
import { useLeaveWarning } from '../app/leave-warning.js';
import {
  WorkspaceEmpty,
  WorkspaceHeader,
} from '../components/kitchen/PersonalWorkspace.js';
import '../styles/collections.css';

const mine = '/my/collections',
  api = '/me/collections';
const visibilityLabel = (value) =>
  value === 'public' ? 'Công khai' : 'Riêng tư';
function readState(read, retry) {
  if (read.status === 'error')
    return h(ErrorState, { error: read.error, onRetry: retry });
  if (read.status === 'loading')
    return h('p', { role: 'status' }, 'Đang tải bộ sưu tập…');
}
function useMounted() {
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return mounted;
}
function useReload() {
  const [revision, setRevision] = useState(0);
  return [revision, () => setRevision((v) => v + 1)];
}
function listRows(read, href) {
  return read.body?.data.length === 0
    ? h('p', null, 'Chưa có bộ sưu tập.')
    : h(
        'ul',
        { className: 'collection-list' },
        read.body?.data.map((row) =>
          h(
            'li',
            { key: row.collectionId },
            h(Link, { href: href(row) }, row.name),
            h('small', null, visibilityLabel(row.visibility)),
          ),
        ),
      );
}
export function PublicCollections({ userId }) {
  const [open, setOpen] = useState(false),
    [page, setPage] = useState(1),
    [rev, refresh] = useReload();
  const read = useRead(
    open
      ? '/users/' + userId + '/collections?page=' + page + '&limit=12'
      : null,
    rev,
  );
  return h(
    'section',
    { className: 'profile-bio' },
    h(
      'button',
      {
        className: 'button button-secondary',
        'aria-expanded': open,
        onClick: () => setOpen(!open),
      },
      'Bộ sưu tập công khai',
    ),
    open &&
      h(
        'div',
        null,
        readState(read, refresh),
        read.body &&
          listRows(read, (row) => '/collections/' + row.collectionId),
        read.body && h(PageButtons, { meta: read.body.meta, setPage }),
      ),
  );
}
function PageButtons({ meta, setPage }) {
  if (meta.total <= meta.limit) return null;
  return h(
    'nav',
    { 'aria-label': 'Các trang bộ sưu tập', className: 'review-buttons' },
    h(
      'button',
      { disabled: meta.page <= 1, onClick: () => setPage(meta.page - 1) },
      'Trang trước',
    ),
    h('span', null, 'Trang ' + meta.page),
    h(
      'button',
      {
        disabled: meta.page * meta.limit >= meta.total,
        onClick: () => setPage(meta.page + 1),
      },
      'Trang sau',
    ),
  );
}

export function CollectionPicker({ recipe, session }) {
  const [open, setOpen] = useState(false),
    [page, setPage] = useState(1),
    [rev, refresh] = useReload();
  const [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false),
    lock = useRef(false);
  const read = useRead(open ? api + '?page=' + page + '&limit=12' : null, rev, {
    privateRequest: true,
    revision: session.revision,
  });
  const mounted = useMounted();
  async function add(row) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage('');
    const path = api + '/' + row.collectionId;
    try {
      const { data } = await requestApi(path, { contextSensitive: true });
      if (!mounted.current) return;
      if (!data.recipeIds.includes(recipe.recipeId))
        confirmResponse(
          await requestApi(path, {
            method: 'PATCH',
            body: {
              version: data.version,
              recipeIds: [...data.recipeIds, recipe.recipeId],
            },
          }),
          200,
        );
      setOpen(false);
      setMessage('Đã có món trong bộ sưu tập “' + row.name + '”.');
    } catch (error) {
      setMessage(
        error.status === 409
          ? 'Bộ sưu tập vừa thay đổi. Chọn lại để thêm món.'
          : error.status === 422
            ? 'Món không còn công khai hoặc bộ sưu tập đã đủ 100 món.'
            : 'Chưa xác nhận được kết quả. Chọn lại để kiểm tra.',
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return h(
    'div',
    null,
    h(
      'button',
      {
        type: 'button',
        className: 'collection-picker-trigger',
        'aria-expanded': open,
        'aria-haspopup': 'dialog',
        onClick: () => {
          setMessage('');
          setOpen(true);
        },
      },
      h(Icon, { name: 'folderPlus', size: 19 }),
      'Thêm vào bộ sưu tập',
    ),
    !open && message && h('p', { role: 'status' }, message),
    open &&
      h(
        DecisionDialog,
        {
          title: 'Thêm vào bộ sưu tập',
          locked: busy,
          onClose: () => setOpen(false),
        },
        readState(read, refresh),
        read.body &&
          h(
            'div',
            null,
            read.body.data.length === 0 &&
              h('p', null, 'Bạn chưa có bộ sưu tập.'),
            h(
              'ul',
              { className: 'collection-list' },
              read.body.data.map((row) =>
                h(
                  'li',
                  { key: row.collectionId },
                  h(
                    'button',
                    {
                      className: 'text-link',
                      disabled: busy,
                      onClick: () => add(row),
                    },
                    row.name,
                  ),
                  h('small', null, visibilityLabel(row.visibility)),
                ),
              ),
            ),
            !busy && h(PageButtons, { meta: read.body.meta, setPage }),
          ),
        message && h('p', { role: 'status' }, message),
        !busy && h(Link, { href: mine }, 'Quản lý bộ sưu tập'),
      ),
  );
}

export function CollectionLibrary({ session, search }) {
  const page = new URLSearchParams(search).get('page') || '1';
  const [rev, refresh] = useReload(),
    [open, setOpen] = useState(false),
    [name, setName] = useState('');
  const dirty = useRef(false);
  function created(row) {
    dirty.current = false;
    navigate(mine + '/' + row.collectionId);
  }
  const create = useOperation(refresh, {
    session: session.body,
    scope: 'collection-create',
    onRecovered: created,
  });
  dirty.current = open && !!name && !create.uncertain;
  useLeaveWarning(dirty);
  const read = useRead(
    api + '?page=' + encodeURIComponent(page) + '&limit=20',
    rev,
    { privateRequest: true, revision: session.revision },
  );
  const createButton = h(
    'button',
    {
      type: 'button',
      className: 'button',
      disabled: create.busy,
      onClick: () => setOpen(true),
    },
    h(Icon, { name: create.intent ? 'eye' : 'plus', size: 18 }),
    create.intent ? 'Xem yêu cầu tạo' : 'Tạo bộ sưu tập',
  );
  const showForm = open;
  function close() {
    if (create.busy) return;
    if (dirty.current && !window.confirm('Bỏ tên bộ sưu tập đang nhập?'))
      return;
    dirty.current = false;
    setOpen(false);
    setName('');
  }
  return h(
    'section',
    { className: 'collection-workspace' },
    h(WorkspaceHeader, {
      title: 'Bộ sưu tập của tôi',
      description: 'Lưu giữ công thức theo chủ đề hoặc dịp nấu ăn.',
      actions: read.body?.data.length > 0 && !showForm && createButton,
    }),
    readState(read, refresh),
    read.body &&
      (read.body.data.length
        ? h(
            'ul',
            { className: 'collection-grid' },
            read.body.data.map((row) =>
              h(
                'li',
                { key: row.collectionId },
                h(
                  'div',
                  { className: 'collection-thumbnail' },
                  h(RecipeImage, { url: row.coverImageUrl }),
                ),
                h(
                  'div',
                  { className: 'collection-card-body' },
                  h(
                    'p',
                    { className: 'collection-meta' },
                    visibilityLabel(row.visibility),
                    ' · ',
                    row.recipeCount,
                    ' công thức',
                  ),
                  h(
                    'h2',
                    null,
                    h(Link, { href: mine + '/' + row.collectionId }, row.name),
                  ),
                  row.description && h('p', null, row.description),
                ),
              ),
            ),
          )
        : h(
            WorkspaceEmpty,
            {
              icon: 'grid',
              title: 'Tạo bộ sưu tập đầu tiên',
              actions: [
                h('span', { key: 'create' }, createButton),
                h(
                  Link,
                  {
                    key: 'explore',
                    href: '/recipes',
                    className: 'button button-secondary',
                  },
                  'Khám phá công thức',
                ),
              ],
            },
            'Sắp xếp các công thức yêu thích theo chủ đề, dịp đặc biệt hoặc kế hoạch nấu ăn của bạn.',
          )),
    !showForm && create.intent && create.feedback,
    showForm &&
      h(
        DecisionDialog,
        { title: 'Tạo bộ sưu tập', locked: create.busy, onClose: close },
        h(
          'form',
          {
            className: 'collection-create',
            onSubmit: (e) => {
              e.preventDefault();
              if (!create.locked)
                create.run(api, 'POST', { name }, created, {
                  status: 201,
                  key: crypto.randomUUID(),
                });
            },
          },
          h(
            'label',
            null,
            'Tên bộ sưu tập mới',
            h('input', {
              required: true,
              maxLength: 100,
              value: create.intent?.body?.name ?? name,
              disabled: create.locked,
              onChange: (e) => setName(e.target.value),
            }),
          ),
          !create.uncertain &&
            h(
              'button',
              { className: 'button', disabled: create.locked },
              create.busy ? 'Đang tạo…' : 'Tạo bộ sưu tập',
            ),
        ),
        create.feedback,
      ),
    read.body &&
      h(RecipePagination, {
        meta: read.body.meta,
        href: (n) => mine + '?page=' + n,
        label: 'Các trang bộ sưu tập',
      }),
  );
}

export function CollectionDetail({ id, session, owner = false }) {
  const [rev, refresh] = useReload();
  const read = useRead((owner ? api : '/collections') + '/' + id, rev, {
    privateRequest: owner,
    revision: owner ? session.revision : 0,
  });
  const row = read.body?.data;
  if (!row)
    return h('section', { className: 'page-panel' }, readState(read, refresh));
  if (owner)
    return h(CollectionEditor, { key: row.collectionId, row, refresh });
  return h(
    'section',
    { className: 'drafts-page collection-workspace' },
    h(Link, { href: '/users/' + row.ownerId }, 'Hồ sơ người tạo'),
    h('h1', null, row.name),
    row.description && h('p', null, row.description),
    row.items.length === 0
      ? h('p', null, 'Chưa có món công khai.')
      : h(
          'div',
          { className: 'recipe-grid' },
          row.items.map((recipe) =>
            h(RecipeCard, { key: recipe.recipeId, recipe }),
          ),
        ),
  );
}
function CollectionEditor({ row, refresh }) {
  const [name, setName] = useState(row.name),
    [description, setDescription] = useState(row.description),
    [visibility, setVisibility] = useState(row.visibility),
    [ids, setIds] = useState(row.recipeIds);
  const [pending, setPending] = useState(false),
    [stale, setStale] = useState(false),
    [server, setServer] = useState(null),
    [base, setBase] = useState(row),
    [message, setMessage] = useState(''),
    lock = useRef(false);
  const recipes = new Map(base.items.map((item) => [item.recipeId, item]));
  const dirty =
    name !== base.name ||
    description !== base.description ||
    visibility !== base.visibility ||
    ids.join() !== base.recipeIds.join();
  const guard = useRef(false);
  guard.current = dirty || pending;
  useLeaveWarning(guard);
  async function compare() {
    if (lock.current) return;
    lock.current = true;
    setPending(true);
    try {
      const { data } = await requestApi(api + '/' + row.collectionId, {
        contextSensitive: true,
      });
      if (mounted.current) setServer(data);
    } catch (error) {
      if (!mounted.current) return;
      if ([401, 403, 404].includes(error.status)) refresh();
      else setMessage('Không tải được bản trên máy chủ. Hãy thử lại.');
    } finally {
      lock.current = false;
      if (mounted.current) setPending(false);
    }
  }
  function resolve(useServer) {
    setBase(server);
    if (useServer) {
      setName(server.name);
      setDescription(server.description);
      setVisibility(server.visibility);
      setIds(server.recipeIds);
    }
    setStale(false);
    setMessage('');
    setServer(null);
  }
  function move(index, delta) {
    const next = [...ids];
    [next[index], next[index + delta]] = [next[index + delta], next[index]];
    setIds(next);
  }
  const mounted = useMounted();
  async function submit(remove = false) {
    if (lock.current || stale) return;
    if (
      remove &&
      !window.confirm(
        'Xóa bộ sưu tập “' + row.name + '”? Các công thức vẫn được giữ lại.',
      )
    )
      return;
    lock.current = true;
    setPending(true);
    setMessage('');
    try {
      const result = await requestApi(api + '/' + row.collectionId, {
        method: remove ? 'DELETE' : 'PATCH',
        body: remove
          ? { version: base.version }
          : {
              version: base.version,
              name,
              description,
              visibility,
              recipeIds: ids,
            },
      });
      confirmResponse(result, remove ? 204 : 200);
      if (!mounted.current) return;
      guard.current = false;
      if (remove) navigate(mine);
      else refresh();
    } catch (error) {
      if ([401, 403, 404].includes(error.status)) {
        guard.current = false;
        refresh();
      } else if (error.status === 409 || error.mutationOutcomeUncertain) {
        setStale(true);
        setMessage(
          'Hãy tải lại bản trên máy chủ và kiểm tra trước khi tiếp tục.',
        );
      } else
        setMessage(
          error.status === 422
            ? 'Kiểm tra tên, mô tả và danh sách món.'
            : 'Chưa lưu được thay đổi. Vui lòng thử lại.',
        );
    } finally {
      setPending(false);
      lock.current = false;
    }
  }
  return h(
    'section',
    { className: 'collection-workspace' },
    h(Link, { href: mine }, 'Bộ sưu tập của tôi'),
    h(
      'header',
      { className: 'collection-detail-header' },

      h(
        'div',
        { className: 'collection-cover' },
        h(RecipeImage, { url: base.coverImageUrl }),
      ),
      h(
        'div',
        null,
        h('h1', null, base.name),
        base.description && h('p', null, base.description),
        h(
          'p',
          { className: 'collection-meta' },
          visibilityLabel(base.visibility),
          ' · ',
          base.recipeIds.length,
          ' công thức',
        ),
        base.visibility === 'public' &&
          h(
            Link,
            { href: '/collections/' + row.collectionId },
            'Mở trang chia sẻ công khai',
          ),
      ),
    ),
    h(
      'form',
      {
        onSubmit: (e) => {
          e.preventDefault();
          submit();
        },
      },
      h(
        'fieldset',
        { className: 'collection-fields', disabled: pending || stale },
        h('legend', { className: 'sr-only' }, 'Quản lý bộ sưu tập'),
        h(
          'details',
          { className: 'collection-metadata' },
          h(
            'summary',
            null,
            h(Icon, { name: 'edit', size: 18 }),
            'Chỉnh sửa thông tin bộ sưu tập',
          ),
          h(
            'div',
            null,
            h(
              'label',
              null,
              'Tên bộ sưu tập',
              h('input', {
                required: true,
                maxLength: 100,
                value: name,
                onChange: (e) => setName(e.target.value),
              }),
            ),
            h(
              'label',
              null,
              'Mô tả',
              h('input', {
                value: description,
                maxLength: 1000,
                onChange: (e) => setDescription(e.target.value),
              }),
            ),
            h(
              'label',
              null,
              'Quyền xem',
              h(
                'select',
                {
                  'aria-label': 'Quyền xem',
                  value: visibility,
                  onChange: (e) => setVisibility(e.target.value),
                },
                h('option', { value: 'private' }, 'Riêng tư'),
                h('option', { value: 'public' }, 'Công khai'),
              ),
            ),
          ),
        ),
        h('h2', null, 'Món trong bộ sưu tập'),
        ids.length === 0
          ? h('p', null, 'Chọn “Thêm vào bộ sưu tập” trên trang công thức.')
          : h(
              'ol',
              { className: 'collection-items' },
              ids.map((id, i) => {
                const dish = recipes.get(id),
                  title = dish?.title ?? 'Món không còn công khai';
                return h(
                  'li',
                  { key: id },
                  h(
                    'div',
                    { className: 'collection-row-title' },
                    h('span', null, i + 1),
                    dish?.slug
                      ? h(Link, { href: '/recipes/' + dish.slug }, title)
                      : title,
                  ),
                  h(
                    'div',
                    { className: 'review-buttons' },
                    ...[
                      [-1, 'Lên'],
                      [1, 'Xuống'],
                    ].map(([d, text]) =>
                      h(
                        'button',
                        {
                          key: text,
                          type: 'button',
                          className: 'button button-secondary',
                          'aria-label': text + ' · ' + title,
                          disabled: i + d < 0 || i + d >= ids.length,
                          onClick: () => move(i, d),
                        },
                        text,
                      ),
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'text-link',
                        'aria-label': 'Bỏ · ' + title,
                        onClick: () => setIds(ids.filter((x) => x !== id)),
                      },
                      'Bỏ món',
                    ),
                  ),
                );
              }),
            ),
        h(
          'div',
          { className: 'review-buttons' },
          h(
            'button',
            { className: 'button', disabled: !dirty },
            pending ? 'Đang lưu…' : 'Lưu thay đổi',
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'text-link',
              onClick: () => submit(true),
            },
            'Xóa bộ sưu tập',
          ),
        ),
      ),
    ),
    message && h('p', { role: 'status' }, message),
    stale &&
      h(
        'button',
        {
          className: 'button button-secondary',
          onClick: compare,
          disabled: pending,
        },
        'Tải lại bản trên máy chủ',
      ),
    server &&
      h(
        'section',
        { className: 'collection-comparison' },
        h('h2', null, 'Bản trên máy chủ'),
        h('strong', null, server.name),
        h('p', null, server.description),
        h(
          'p',
          null,
          visibilityLabel(server.visibility),
          ' · ',
          server.recipeIds.length,
          ' công thức',
        ),
        h(
          'ol',
          null,
          server.recipeIds.map((id) =>
            h(
              'li',
              { key: id },
              server.items.find((item) => item.recipeId === id)?.title ??
                'Món không còn công khai',
            ),
          ),
        ),
        h(
          'div',
          { className: 'review-buttons' },
          h(
            'button',
            {
              className: 'button button-secondary',
              onClick: () => resolve(true),
            },
            'Dùng bản trên máy chủ',
          ),
          h(
            'button',
            { className: 'button', onClick: () => resolve(false) },
            'Tiếp tục với bản đang soạn',
          ),
        ),
      ),
  );
}
