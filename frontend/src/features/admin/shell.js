import { createElement as h, useRef, useEffect, useState } from 'react';
import { adminRoutes } from '../../app/registry.js';
import { Link } from '../../app/router.js';
import { Icon, IconButton } from '../../components/ui/primitives.js';

const groups = [
  ['Điều hành', ['adminDashboard']],
  ['Cộng đồng', ['adminRecipes', 'adminReviews', 'moderationQueue']],
  ['Danh mục bếp', ['adminCategories', 'adminIngredients']],
  ['Hệ thống', ['adminUsers', 'adminAudit']],
];
const icons = {
  adminDashboard: 'grid',
  adminRecipes: 'book',
  adminReviews: 'star',
  moderationQueue: 'flag',
  adminCategories: 'layers',
  adminIngredients: 'leaf',
  adminUsers: 'user',
  adminAudit: 'clock',
};
function Brand() {
  return h(
    Link,
    { href: '/admin', className: 'ops-brand' },
    h('img', {
      src: '/assets/brand/chef-cap.svg',
      alt: '',
      width: 42,
      height: 42,
    }),
    h('span', null, 'Recipe Hub', h('small', null, 'Cổng quản trị')),
  );
}
function Sidebar({ pathname, onClose }) {
  return h(
    'div',
    { className: 'ops-sidebar-inner' },
    h(
      'div',
      { className: 'ops-brand-line' },
      h(Brand),
      onClose &&
        h(IconButton, {
          label: 'Đóng điều hướng',
          icon: 'close',
          onClick: onClose,
        }),
    ),
    h(
      'nav',
      { 'aria-label': 'Quản trị' },
      groups.map(([label, ids]) =>
        h(
          'div',
          { key: label, className: 'ops-nav-group' },
          h('p', null, label),
          ids.map((id) => {
            const r = adminRoutes.find((x) => x.id === id);
            return h(
              Link,
              {
                key: id,
                href: r.pattern,
                'aria-current': pathname === r.pattern ? 'page' : undefined,
                onClick: onClose,
              },
              h(Icon, { name: icons[id], size: 19 }),
              r.title,
            );
          }),
        ),
      ),
    ),
    h(
      'div',
      { className: 'ops-side-footer' },
      h(
        Link,
        { href: '/', onClick: onClose },
        h(Icon, { name: 'external', size: 19 }),
        'Xem website',
      ),
    ),
  );
}
export function AdminShell({
  pathname,
  auth,
  logout,
  logoutPending,
  children,
}) {
  const [open, setOpen] = useState(false),
    dialog = useRef(null),
    trigger = useRef(null);
  const route = adminRoutes.find((r) => r.pattern === pathname);
  useEffect(() => {
    if (!open) return;
    const node = dialog.current;
    node.showModal();
    const wide = window.matchMedia('(min-width: 901px)');
    const resize = () => {
      if (wide.matches) setOpen(false);
    };
    wide.addEventListener('change', resize);
    return () => {
      wide.removeEventListener('change', resize);
      node.close();
      trigger.current?.focus();
    };
  }, [open]);
  useEffect(() => setOpen(false), [pathname]);
  return h(
    'div',
    { className: 'ops-shell' },
    h('a', { className: 'skip-link', href: '#main' }, 'Đến nội dung'),
    h('aside', { className: 'ops-sidebar' }, h(Sidebar, { pathname })),
    h(
      'div',
      { className: 'ops-column' },
      h(
        'header',
        { className: 'ops-topbar' },
        h(IconButton, {
          label: 'Mở điều hướng quản trị',
          icon: 'menu',
          ref: trigger,
          'aria-expanded': open,
          'aria-controls': 'ops-drawer',
          onClick: () => setOpen(true),
        }),
        h(
          'nav',
          { 'aria-label': 'Đường dẫn trang', className: 'ops-crumb' },
          h(Link, { href: '/admin' }, 'Quản trị'),
          h(Icon, { name: 'arrow', size: 13 }),
          h('span', { 'aria-current': 'page' }, route.title),
        ),
        h(
          'div',
          { className: 'ops-profile' },
          h(
            'span',
            { className: 'ops-avatar', 'aria-hidden': true },
            auth.body.data.displayName.trim().slice(0, 1),
          ),
          h(
            'span',
            null,
            h('strong', null, auth.body.data.displayName),
            h('small', null, 'Quản trị viên'),
          ),
        ),
        h(
          'button',
          {
            type: 'button',
            className: 'ops-signout',
            disabled: logoutPending,
            onClick: logout,
          },
          h(Icon, { name: 'logout', size: 17 }),
          logoutPending ? 'Đang đăng xuất…' : 'Đăng xuất',
        ),
      ),
      h(
        'main',
        { id: 'main', tabIndex: -1, className: 'ops-content' },
        children,
      ),
    ),
    open &&
      h(
        'dialog',
        {
          id: 'ops-drawer',
          ref: dialog,
          className: 'ops-drawer',
          'aria-label': 'Điều hướng quản trị',
          onCancel: () => setOpen(false),
          onClick: (e) => {
            if (
              e.target === dialog.current &&
              e.clientX > dialog.current.getBoundingClientRect().right
            )
              setOpen(false);
          },
        },
        h(Sidebar, { pathname, onClose: () => setOpen(false) }),
      ),
  );
}
