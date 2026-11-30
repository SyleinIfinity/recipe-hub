import { createElement as h, useEffect, useRef, useState } from 'react';
import { Link, navigate } from '../app/router.js';
import { requestApi, useRead } from '../services/api.js';
import { ErrorState, RecipeImage } from '../components/ui/primitives.js';
import { RecipePagination } from '../components/ui/RecipePagination.js';
import { RecipeCard } from '../components/kitchen/RecipeCard.js';
import { DecisionDialog, useDecision } from './community/report.js';
import { confirmResponse } from './account/forms.js';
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
        className: 'text-link',
        onClick: () => {
          setMessage('');
          setOpen(true);
        },
      },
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
    [name, setName] = useState('');
  const read = useRead(
    api + '?page=' + encodeURIComponent(page) + '&limit=20',
    rev,
    { privateRequest: true, revision: session.revision },
  );
  const create = useDecision({
    invalidMessage: 'Tên cần từ 1 đến 100 ký tự văn bản.',
  });
  return h(
    'section',
    { className: 'drafts-page collection-workspace' },
    h(Link, { href: '/my/recipes' }, 'Thư viện công thức'),
    h('h1', null, 'Bộ sưu tập của tôi'),
    h(
      'form',
      {
        className: 'collection-create',
        onSubmit: (e) => {
          e.preventDefault();
          create.send(api, 'POST', { name }, (row) =>
            navigate(mine + '/' + row.collectionId),
          );
        },
      },
      h(
        'label',
        null,
        'Tên bộ sưu tập mới',
        h('input', {
          required: true,
          maxLength: 100,
          value: name,
          disabled: create.pending || create.uncertain,
          onChange: (e) => setName(e.target.value),
        }),
      ),
      h(
        'button',
        { className: 'button', disabled: create.pending },
        create.uncertain ? 'Kiểm tra yêu cầu tạo' : 'Tạo bộ sưu tập',
      ),
    ),
    create.message && h('p', { role: 'status' }, create.message),
    readState(read, refresh),
    read.body && listRows(read, (row) => mine + '/' + row.collectionId),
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
  if (owner) return h(CollectionEditor, { row, refresh });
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
    [message, setMessage] = useState(''),
    lock = useRef(false);
  const titles = new Map(row.items.map((item) => [item.recipeId, item.title]));
  const dirty =
    name !== row.name ||
    description !== row.description ||
    visibility !== row.visibility ||
    ids.join() !== row.recipeIds.join();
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
          ? { version: row.version }
          : {
              version: row.version,
              name,
              description,
              visibility,
              recipeIds: ids,
            },
      });
      confirmResponse(result, remove ? 204 : 200);
      if (!mounted.current) return;
      if (remove) navigate(mine);
      else refresh();
    } catch (error) {
      if (
        error.status === 409 ||
        error.mutationOutcomeUncertain ||
        error.status === 404
      ) {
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
    { className: 'drafts-page collection-workspace' },
    h(Link, { href: mine }, 'Bộ sưu tập của tôi'),
    h('h1', null, row.name),
    row.coverImageUrl &&
      h(
        'div',
        { className: 'collection-cover' },
        h(RecipeImage, { url: row.coverImageUrl }),
      ),
    row.visibility === 'public' &&
      h(
        Link,
        { href: '/collections/' + row.collectionId },
        'Mở trang chia sẻ công khai',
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
        h('legend', null, 'Thông tin bộ sưu tập'),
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
        h('h2', null, 'Món trong bộ sưu tập'),
        ids.length === 0
          ? h('p', null, 'Chọn “Thêm vào bộ sưu tập” trên trang công thức.')
          : h(
              'ol',
              { className: 'collection-items' },
              ids.map((id, i) => {
                const title = titles.get(id) ?? 'Món không còn công khai';
                return h(
                  'li',
                  { key: id },
                  h('span', null, title),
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
        { className: 'button button-secondary', onClick: refresh },
        'Tải lại bản trên máy chủ',
      ),
  );
}
