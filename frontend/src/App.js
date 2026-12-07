import {
  createElement as h,
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useLocation, matchRoute, navigationScroll } from './app/router.js';
import { Recommendations } from './features/cooking/recommendations.js';
import { MealPlanner } from './features/cooking/planner.js';
import { Shopping } from './features/cooking/shopping.js';
import { CollectionLibrary, CollectionDetail } from './features/collections.js';
import { MyRecipes } from './features/library.js';
import { EditorScreen } from './features/editor/screens.js';
import { AdminShell } from './features/admin/shell.js';
import { AdminWorkspace } from './features/admin/workspace.js';
import {
  accountRoutes,
  editorRoutes,
  networkRoutes,
  discoveryRoute,
  cookingRoutes,
  collectionRoutes,
  adminRoutes,
  routeAccess,
} from './app/registry.js';
import { useTokenLink } from './app/token-link.js';
import { confirmResponse } from './features/account/forms.js';
import { AuthScreen, AccountScreen } from './features/account/screens.js';
import { requestApi } from './services/api.js';
import {
  navigate,
  safeReturnPath,
  safeAdminReturnPath,
  confirmNavigation,
  Link,
} from './app/router.js';
import { ErrorState, Button } from './components/ui/primitives.js';
import { useSession } from './app/session.js';
import { ErrorBoundary } from './components/ErrorBoundary.js';
import {
  KitchenShell,
  AuthShell,
  AdminLoginShell,
} from './components/kitchen/KitchenShell.js';
import { Home, useHomeRecipes } from './features/home.js';
import { PersonalWorkspace } from './components/kitchen/PersonalWorkspace.js';
import { InteractionSession } from './features/community/interactions.js';
import { NetworkWorkspace } from './features/community/network.js';
import { Explore } from './features/search.js';
import {
  RecipeDetail,
  CommunityPostDetail,
  PublicProfile,
  PageError,
} from './features/recipes.js';

export function App() {
  const { pathname, search, hash } = useLocation();
  const route = matchRoute(pathname);
  const accountRoute = [
    ...accountRoutes,
    ...editorRoutes,
    ...adminRoutes,
    ...networkRoutes,
    discoveryRoute,
    ...cookingRoutes,
    ...collectionRoutes,
  ].find((r) => r.id === route.page);
  const tokenLink = useTokenLink(pathname, hash);
  const previousPath = useRef(pathname);
  const session = useSession();
  const auth = session.auth;
  const adminFilters = useMemo(() => new Map(), [session.revision]);
  const [notice, announce] = useState('');
  const [logoutPending, setLogoutPending] = useState(false);
  const logoutLock = useRef(false);
  async function logout(destination = '/') {
    if (logoutLock.current || !confirmNavigation()) return;
    logoutLock.current = true;
    setLogoutPending(true);
    try {
      const result = await requestApi('/auth/logout', { method: 'POST' });
      confirmResponse(result, 204);
      await session.transition();
      announce('Đã đăng xuất.');
      navigate(destination, { replace: true, confirmed: true });
    } catch (error) {
      session.conceal();
      const next = await session.transition();
      announce(
        error.status === 401
          ? 'Phiên đăng nhập đã hết hạn.'
          : 'Chưa xác nhận đăng xuất. Phiên đã được kiểm tra lại; bạn có thể thử lại khi kết nối ổn định.',
      );
      if (next.status !== 'authenticated')
        navigate(
          destination.startsWith('/admin/login') ? destination : '/auth/login',
          { replace: true, confirmed: true },
        );
    } finally {
      logoutLock.current = false;
      setLogoutPending(false);
    }
  }
  useEffect(() => {
    if (!accountRoute) return;
    if (
      ['authenticated', 'admin'].includes(accountRoute.access) &&
      ['guest', 'expired'].includes(session.status)
    )
      navigate(
        (accountRoute.access === 'admin' ? '/admin/login?' : '/auth/login?') +
          new URLSearchParams({
            returnTo:
              accountRoute.access === 'admin'
                ? safeAdminReturnPath(pathname + search)
                : safeReturnPath(pathname + search, '/account'),
          }),
        { replace: true, confirmed: true },
      );
    if (
      accountRoute.id === 'adminLogin' &&
      routeAccess('admin', session) === 'allowed'
    )
      navigate(
        safeAdminReturnPath(new URLSearchParams(search).get('returnTo')),
        { replace: true },
      );
    if (accountRoute.access === 'guest' && session.status === 'authenticated')
      navigate(
        safeReturnPath(new URLSearchParams(search).get('returnTo'), '/account'),
        { replace: true },
      );
  }, [pathname, search, accountRoute, session.status, session.body]);
  const isAdmin = routeAccess('admin', session) === 'allowed';
  const userId = session.body?.data?.id;
  // Tab-local navigation hint. The session and route guard always decide access.
  const locationKey = 'recipe-hub.admin-location';
  const adminEntry = (() => {
    if (!isAdmin || !userId) return '/admin';
    try {
      const saved = JSON.parse(sessionStorage.getItem(locationKey));
      return saved?.owner === userId
        ? safeAdminReturnPath(saved.path)
        : '/admin';
    } catch {
      return '/admin';
    }
  })();
  useEffect(() => {
    try {
      if (isAdmin && userId && accountRoute?.access === 'admin')
        sessionStorage.setItem(
          locationKey,
          JSON.stringify({
            owner: userId,
            path: safeAdminReturnPath(pathname + search),
          }),
        );
      else if (
        ['guest', 'expired', 'authenticated'].includes(session.status) &&
        !isAdmin
      )
        sessionStorage.removeItem(locationKey);
    } catch {
      /* Navigation still works when browser storage is disabled. */
    }
  }, [session.status, userId, isAdmin, pathname, search, accountRoute]);
  const home = useHomeRecipes(route.page === 'home');
  useEffect(() => {
    document.title = `${accountRoute?.title || { home: 'Góc bếp', explore: 'Khám phá', detail: 'Công thức', postDetail: 'Bài viết cộng đồng', profile: 'Hồ sơ', forbidden: 'Không có quyền', notfound: 'Không tìm thấy' }[route.page]} · Recipe Hub`;
    if (previousPath.current !== pathname)
      document.getElementById('main')?.focus({ preventScroll: true });
    previousPath.current = pathname;
    if (hash && !['reset', 'verify'].includes(route.page)) {
      try {
        const target = document.getElementById(
          decodeURIComponent(hash.slice(1)),
        );
        target?.scrollIntoView?.();
        target?.focus?.({ preventScroll: true });
      } catch {
        /* Ignore malformed fragments. */
      }
    } else
      window.scrollTo?.({
        top: navigationScroll(pathname + search),
        behavior: 'instant',
      });
  }, [pathname, search, route.page, hash, accountRoute?.title]);
  let content;
  switch (route.page) {
    case 'home':
      content = h(Home, { auth, ...home });
      break;
    case 'explore':
      content = h(Explore, { search, session });
      break;
    case 'detail':
      content = h(RecipeDetail, {
        key: route.value,
        slug: route.value,
        session,
      });
      break;
    case 'postDetail':
      content = h(CommunityPostDetail, {
        key: route.value,
        slug: route.value,
        session,
      });
      break;
    case 'profile':
      content = h(PublicProfile, {
        key: route.value,
        userId: route.value,
        session,
        search,
      });
      break;
    default:
      content = h(PageError, { forbidden: route.page === 'forbidden' });
  }
  if (accountRoute) {
    const privateRoute = ['authenticated', 'admin'].includes(
      accountRoute.access,
    );
    const adminLogin = accountRoute.id === 'adminLogin';
    const adminDenied = h(
      'section',
      { className: 'auth-panel admin-denied' },
      h('h1', null, 'Không có quyền quản trị'),
      h(
        'p',
        null,
        'Tài khoản hiện tại vẫn đang đăng nhập. Bạn có thể về trang chủ hoặc đăng nhập bằng tài khoản quản trị.',
      ),
      h(Link, { href: '/', className: 'button' }, 'Quay về Recipe Hub'),
      h(
        Button,
        {
          className: 'button-secondary',
          disabled: logoutPending,
          onClick: () =>
            logout(
              '/admin/login?' +
                new URLSearchParams({
                  returnTo: safeAdminReturnPath(
                    adminLogin
                      ? new URLSearchParams(search).get('returnTo')
                      : pathname + search,
                  ),
                }),
            ),
        },
        logoutPending ? 'Đang đăng xuất…' : 'Đổi tài khoản',
      ),
    );
    if (
      session.status === 'error' &&
      (privateRoute || adminLogin || accountRoute.access === 'guest')
    )
      content = h(
        'section',
        { className: 'page-panel' },
        h(ErrorState, {
          title: 'Chưa xác minh được phiên đăng nhập',
          onRetry: session.refresh,
        }),
      );
    else if (
      (adminLogin &&
        (session.status === 'unknown' ||
          routeAccess('admin', session) === 'allowed')) ||
      (privateRoute && session.status !== 'authenticated') ||
      (accountRoute.access === 'guest' &&
        ['unknown', 'authenticated'].includes(session.status))
    )
      content = h(
        'section',
        { className: 'page-panel', role: 'status' },
        'Đang xác minh phiên…',
      );
    else if (adminLogin)
      content =
        session.status === 'authenticated'
          ? adminDenied
          : h(AuthScreen, {
              admin: true,
              kind: 'login',
              session,
              tokenLink,
              search,
              announce,
            });
    else if (accountRoute.feature === 'recommendations')
      content = h(Recommendations, { key: session.revision, session });
    else if (accountRoute.feature === 'cooking')
      content = h(route.page === 'mealPlanner' ? MealPlanner : Shopping, {
        session,
        search,
        id: route.value,
      });
    else if (accountRoute.feature === 'collections')
      content =
        route.page === 'myCollections'
          ? h(CollectionLibrary, { session, search })
          : h(CollectionDetail, {
              id: route.value,
              owner: route.page === 'editCollection',
              session,
            });
    else if (accountRoute.feature === 'social')
      content = h(NetworkWorkspace, {
        key: route.page + session.revision,
        page: route.page,
        search,
        session,
      });
    else if (accountRoute.access === 'admin')
      content =
        routeAccess('admin', session) === 'allowed'
          ? h(AdminWorkspace, {
              filters: adminFilters,
              key: session.revision,
              session,
              page: route.page,
              search,
            })
          : adminDenied;
    else
      content =
        accountRoute.feature === 'editor'
          ? h(route.page === 'myRecipes' ? MyRecipes : EditorScreen, {
              key: pathname + session.revision,
              recipeId: route.value,
              session,
              search,
            })
          : privateRoute
            ? h(AccountScreen, {
                key: session.revision,
                kind: route.page,
                session,
                logout: () => logout(),
                logoutPending,
                announce,
              })
            : h(AuthScreen, {
                kind: route.page,
                session,
                tokenLink,
                search,
                announce,
              });
  }
  if (
    session.status === 'authenticated' &&
    [
      'myRecipes',
      'myCollections',
      'editCollection',
      'mealPlanner',
      'shoppingLists',
      'shoppingDetail',
    ].includes(route.page)
  ) {
    content = h(PersonalWorkspace, { pathname, search }, content);
  }
  return h(
    accountRoute?.access === 'admin' && isAdmin
      ? AdminShell
      : pathname === '/admin/login' || accountRoute?.access === 'admin'
        ? AdminLoginShell
        : pathname.startsWith('/auth/')
          ? AuthShell
          : KitchenShell,
    {
      pathname,
      adminEntry,
      locationKey: pathname + search + hash,
      logout: () => logout(),
      logoutPending,
      auth,
      sessionRevision: session.revision,
    },
    h(
      Fragment,
      null,
      notice &&
        h(
          'p',
          { className: 'account-notice', role: 'status' },
          notice,
          h(
            Button,
            { className: 'button-secondary', onClick: () => announce('') },
            'Đóng thông báo',
          ),
        ),
      h(
        InteractionSession,
        { session },
        h(
          ErrorBoundary,
          {
            key:
              pathname +
              (route.page === 'explore' ? '' : search) +
              (accountRoute?.access === 'authenticated'
                ? session.revision
                : ''),
          },
          content,
        ),
      ),
    ),
  );
}
