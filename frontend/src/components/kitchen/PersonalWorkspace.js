import { createElement as h, useId, useState } from 'react';
import { Link } from '../../app/router.js';
import {
  libraryHref,
  libraryTabs,
  listLocation,
} from '../../app/library-location.js';
import { Icon } from '../ui/primitives.js';
import '../../styles/personal-workspace.css';

const libraryIcons = {
  published: 'book',
  draft: 'edit',
  saved: 'bookmark',
  favorites: 'heart',
};
const sections = [
  [
    'Thư viện',
    [
      ...Object.entries(libraryTabs).map(([tab, label]) => [
        libraryHref(tab),
        tab === 'published' ? 'Công thức đã đăng' : label,
        libraryIcons[tab],
      ]),
      ['/my/collections', 'Bộ sưu tập', 'grid'],
    ],
  ],
  [
    'Lên kế hoạch',
    [
      ['/my/meal-plans', 'Thực đơn tuần', 'pot'],
      ['/my/shopping-lists', 'Danh sách đi chợ', 'leaf'],
    ],
  ],
];
function WorkspaceNavigation({ pathname, search }) {
  const [open, setOpen] = useState(false);
  const controls = useId();
  const active =
    pathname === '/my/recipes'
      ? libraryHref(listLocation(search, true)?.tab)
      : pathname;
  return h(
    'nav',
    { className: 'workspace-navigation', 'aria-label': 'Không gian nấu ăn' },
    h(
      'button',
      {
        type: 'button',
        className: 'workspace-toggle button button-secondary',
        'aria-expanded': open,
        'aria-controls': controls,
        onClick: () => setOpen(!open),
      },
      h(Icon, { name: 'menu', size: 19 }),
      'Không gian nấu ăn',
    ),
    h(
      'div',
      { id: controls, className: 'workspace-links', 'data-open': open },
      sections.map(([title, links]) =>
        h(
          'div',
          { key: title },
          h('p', null, title),
          links.map(([href, label, icon]) =>
            h(
              Link,
              {
                key: href,
                href,
                'aria-current':
                  active === href || active.startsWith(href + '/')
                    ? 'page'
                    : undefined,
              },
              h(Icon, { name: icon, size: 18 }),
              label,
            ),
          ),
        ),
      ),
    ),
  );
}
export function PersonalWorkspace({ pathname, search, children }) {
  return h(
    'div',
    { className: 'personal-workspace' },
    h(WorkspaceNavigation, { key: pathname + search, pathname, search }),
    h('div', { className: 'workspace-content' }, children),
  );
}

export function WorkspaceEmpty({ icon, title, children, actions }) {
  return h(
    'div',
    { className: 'workspace-empty' },
    h(Icon, { name: icon, size: 36 }),
    h('h2', null, title),
    h('p', null, children),
    actions && h('div', { className: 'workspace-actions' }, actions),
  );
}
export function WorkspaceHeader({ title, description, actions }) {
  return h(
    'header',
    { className: 'workspace-heading' },
    h(
      'div',
      null,
      h('h1', null, title),
      description && h('p', null, description),
    ),
    actions,
  );
}
