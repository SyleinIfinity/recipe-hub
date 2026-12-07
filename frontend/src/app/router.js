import { validWeek } from '../../../shared/calendar-week.js';
import { listLocation } from './library-location.js';
import {
  accountRoutes,
  adminRoutes,
  networkRoutes,
  cookingRoutes,
  discoveryRoute,
} from './registry.js';
import { createElement as h, useSyncExternalStore } from 'react';

let navigationAction = 'direct';
let leaveGuard;
let acceptedLocation;
export function guardNavigation(check) {
  leaveGuard = check;
  acceptedLocation = window.location.href;
  return () => {
    if (leaveGuard === check) leaveGuard = undefined;
  };
}

const scrollPositions = new Map();
export function rememberScroll() {
  scrollPositions.set(
    window.location.pathname + window.location.search,
    window.scrollY,
  );
  if (scrollPositions.size > 100)
    scrollPositions.delete(scrollPositions.keys().next().value);
}
export function navigationScroll(path) {
  return navigationAction === 'pop' ? scrollPositions.get(path) || 0 : 0;
}
const changed = () => window.dispatchEvent(new Event('popstate'));
export function confirmNavigation() {
  return !leaveGuard || leaveGuard();
}
export function navigate(href, { replace = false, confirmed = false } = {}) {
  const url = new URL(href, window.location.href);
  if (url.origin !== window.location.origin) return;
  if (!confirmed && !confirmNavigation()) return;
  rememberScroll();
  acceptedLocation = url.href;
  navigationAction = 'push';
  window.history[replace ? 'replaceState' : 'pushState'](
    null,
    '',
    url.pathname + url.search + url.hash,
  );
  changed();
}
export function Link({ href, children, onClick, ...props }) {
  return h(
    'a',
    {
      ...props,
      href,
      onClick(event) {
        onClick?.(event);
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey ||
          props.target ||
          (props.download !== undefined && props.download !== false)
        )
          return;
        if (
          new URL(href, window.location.href).origin !== window.location.origin
        )
          return;
        event.preventDefault();
        navigate(href);
      },
    },
    children,
  );
}
const subscribe = (callback) => {
  const pop = (event) => {
    if (event instanceof PopStateEvent) {
      if (leaveGuard && !leaveGuard()) {
        window.history.pushState(null, '', acceptedLocation);
        return;
      }
      acceptedLocation = window.location.href;
      navigationAction = 'pop';
    }
    callback();
  };
  window.addEventListener('popstate', pop);
  window.addEventListener('scroll', rememberScroll, { passive: true });
  window.addEventListener('hashchange', callback);
  return () => {
    window.removeEventListener('popstate', pop);
    window.removeEventListener('scroll', rememberScroll);
    window.removeEventListener('hashchange', callback);
  };
};
const snapshot = () =>
  window.location.pathname + window.location.search + window.location.hash;
export function useLocation() {
  const location = useSyncExternalStore(subscribe, snapshot);
  const url = new URL(location, window.location.origin);
  return { pathname: url.pathname, search: url.search, hash: url.hash };
}
export function matchRoute(pathname) {
  const account = [
    discoveryRoute,
    ...accountRoutes,
    ...adminRoutes,
    ...networkRoutes,
    ...cookingRoutes.filter((r) => !r.pattern.includes(':')),
  ].find((route) => route.pattern === pathname);
  if (account) return { page: account.id };
  const shopping = /^\/my\/shopping-lists\/([a-f0-9]{24})$/i.exec(pathname);
  if (shopping) return { page: 'shoppingDetail', value: shopping[1] };
  if (pathname === '/my/collections') return { page: 'myCollections' };
  const collection = /^\/(my\/)?collections\/([a-f0-9]{24})$/i.exec(pathname);
  if (collection)
    return {
      page: collection[1] ? 'editCollection' : 'publicCollection',
      value: collection[2],
    };
  if (pathname === '/my/recipes') return { page: 'myRecipes' };
  if (pathname === '/my/recipes/new') return { page: 'newRecipe' };
  const editor = /^\/my\/recipes\/([a-fA-F0-9]{24})\/edit$/.exec(pathname);
  if (editor) return { page: 'editRecipe', value: editor[1] };
  if (pathname === '/') return { page: 'home' };
  if (pathname === '/recipes') return { page: 'explore' };
  if (pathname === '/forbidden') return { page: 'forbidden' };
  const recipe = /^\/recipes\/([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(pathname);
  if (recipe && recipe[1].length <= 200)
    return { page: 'detail', value: recipe[1] };
  const post = /^\/posts\/([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(pathname);
  if (post && post[1].length <= 200)
    return { page: 'postDetail', value: post[1] };
  const profile = /^\/users\/([a-fA-F0-9]{24})$/.exec(pathname);
  if (profile) return { page: 'profile', value: profile[1] };
  return { page: 'notfound' };
}

export function safeReturnPath(value, fallback = '/') {
  if (
    typeof value !== 'string' ||
    value.length > 2048 ||
    !value.startsWith('/') ||
    value.startsWith('//')
  )
    return fallback;
  let decoded;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    return fallback;
  }
  if (
    /\\/.test(decoded) ||
    Array.from(decoded).some(
      (char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127,
    ) ||
    /[\p{Cc}\p{Cf}]/u.test(decoded) ||
    decoded.startsWith('//') ||
    /%[0-9a-f]{2}/i.test(decoded)
  )
    return fallback;
  const url = new URL(value, window.location.origin);
  if (
    url.origin !== window.location.origin ||
    url.hash ||
    matchRoute(url.pathname).page === 'notfound' ||
    accountRoutes.some(
      (route) =>
        route.pattern === url.pathname && route.access !== 'authenticated',
    )
  )
    return fallback;
  if (
    url.pathname === '/my/recipes' ||
    matchRoute(url.pathname).page === 'profile'
  )
    return listLocation(url.search, url.pathname === '/my/recipes')
      ? url.pathname + url.search
      : fallback;
  if (url.pathname === '/my/meal-plans' && url.search) {
    return url.searchParams.size === 1 &&
      validWeek(url.searchParams.get('week'))
      ? url.pathname + url.search
      : fallback;
  }
  if (
    url.pathname === '/admin/audit-logs' &&
    url.searchParams.size === 1 &&
    /^[a-f0-9]{24}$/i.test(url.searchParams.get('targetId') || '')
  )
    return url.pathname + url.search;
  if (url.pathname === '/my/shopping-lists') {
    for (const [key, value] of url.searchParams) {
      if (
        url.searchParams.getAll(key).length !== 1 ||
        !(
          (key === 'status' && ['active', 'archived'].includes(value)) ||
          (key === 'page' &&
            /^[1-9]\d{0,3}$/.test(value) &&
            Number(value) <= 1000)
        )
      )
        return fallback;
    }
    return url.pathname + url.search;
  }
  // Only public, implemented destinations; no credentials or token-bearing queries.
  const allowed = new Set([
    'q',
    'category',
    'tag',
    'difficulty',
    'maxMinutes',
    'ingredientIds',
    'ingredientMatch',
    'page',
    'limit',
    'sort',
    'view',
  ]);
  for (const [key] of url.searchParams)
    if (
      !allowed.has(key) ||
      url.pathname !== '/recipes' ||
      url.searchParams.getAll(key).length !== 1
    )
      return fallback;
  return url.pathname + url.search;
}

export function safeAdminReturnPath(value) {
  const path = safeReturnPath(value, '/admin');
  return adminRoutes.some((route) => route.pattern === path.split('?')[0])
    ? path
    : '/admin';
}
