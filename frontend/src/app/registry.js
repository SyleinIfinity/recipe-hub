export const features = Object.freeze({
  recommendations: {
    backend: true,
    integrated: true,
    visible: true,
    owner: 'Cooking',
  },
  cooking: { backend: true, integrated: true, visible: true, owner: 'Cooking' },
  collections: {
    backend: true,
    integrated: true,
    visible: true,
    owner: 'Cooking',
  },
  publicRecipes: {
    backend: true,
    integrated: true,
    visible: true,
    owner: 'FE-04',
  },
  authentication: {
    backend: true,
    integrated: true,
    visible: true,
    owner: 'FE-07',
  },
  editor: { backend: true, integrated: true, visible: true, owner: 'FE-08' },
  social: {
    backend: true,
    integrated: true,
    visible: true,
    owner: 'Community',
  },
  adminDashboard: {
    backend: true,
    integrated: true,
    visible: true,
    owner: 'Administration',
  },
  adminReviews: {
    backend: true,
    integrated: true,
    visible: true,
    owner: 'Administration',
  },
  adminRecipes: {
    backend: true,
    integrated: true,
    visible: true,
    owner: 'Administration',
  },
  adminCatalog: {
    backend: true,
    integrated: true,
    visible: true,
    owner: 'Administration',
  },
  adminUsers: {
    backend: true,
    integrated: true,
    visible: true,
    owner: 'Administration',
  },
  adminAudit: {
    backend: true,
    integrated: true,
    visible: true,
    owner: 'Administration',
  },
  moderationQueue: {
    backend: true,
    integrated: true,
    visible: true,
    owner: 'Moderation',
  },
  admin: { backend: true, integrated: false, visible: false, owner: 'FE-10' },
  p2: { backend: false, integrated: false, visible: false, owner: 'FE-11+' },
});
export const accountRoutes = [
  ['adminLogin', '/admin/login', 'Cổng quản trị', 'public'],
  ['login', '/auth/login', 'Đăng nhập', 'guest'],
  ['register', '/auth/register', 'Đăng ký', 'guest'],
  ['forgot', '/auth/forgot-password', 'Quên mật khẩu', 'guest'],
  ['reset', '/auth/reset-password', 'Đặt lại mật khẩu', 'public'],
  ['verify', '/auth/verify-email', 'Xác minh email', 'public'],
  [
    'resend',
    '/auth/request-email-verification',
    'Gửi lại email xác minh',
    'public',
  ],
  ['account', '/account', 'Tài khoản của tôi', 'authenticated'],
  ['editProfile', '/account/profile', 'Chỉnh sửa hồ sơ', 'authenticated'],
  ['settings', '/account/settings', 'Cài đặt tài khoản', 'authenticated'],
  ['password', '/account/change-password', 'Đổi mật khẩu', 'authenticated'],
].map(([id, pattern, title, access]) => ({
  id,
  pattern,
  title,
  access,
  screen: 'AccountScreens',
  feature: 'authentication',
  implemented: true,
  owner: 'FE-07',
}));
export const discoveryRoute = {
  id: 'recommendations',
  pattern: '/recommendations',
  access: 'public',
  feature: 'recommendations',
  title: 'Gợi ý món ăn',
  implemented: true,
};
export const cookingRoutes = [
  { id: 'mealPlanner', pattern: '/my/meal-plans', title: 'Thực đơn tuần' },
  {
    id: 'shoppingLists',
    pattern: '/my/shopping-lists',
    title: 'Danh sách đi chợ',
  },
  {
    id: 'shoppingDetail',
    pattern: '/my/shopping-lists/:listId',
    title: 'Đi chợ',
  },
].map((r) => ({
  ...r,
  access: 'authenticated',
  feature: 'cooking',
  implemented: true,
}));
export const collectionRoutes = [
  {
    id: 'myCollections',
    pattern: '/my/collections',
    access: 'authenticated',
    title: 'Bộ sưu tập của tôi',
  },
  {
    id: 'editCollection',
    pattern: '/my/collections/:collectionId',
    access: 'authenticated',
    title: 'Quản lý bộ sưu tập',
  },
  {
    id: 'publicCollection',
    pattern: '/collections/:collectionId',
    access: 'public',
    title: 'Bộ sưu tập',
  },
].map((route) => ({ ...route, feature: 'collections', implemented: true }));
export const networkRoutes = [
  { id: 'followingFeed', pattern: '/following', title: 'Đang theo dõi' },
  { id: 'notifications', pattern: '/notifications', title: 'Thông báo' },
].map((route) => ({
  ...route,
  access: 'authenticated',
  feature: 'social',
  implemented: true,
  owner: 'Community',
}));
export const editorRoutes = [
  ['myRecipes', '/my/recipes', 'Công thức của tôi'],
  ['newRecipe', '/my/recipes/new', 'Tạo công thức'],
  ['editRecipe', '/my/recipes/:recipeId/edit', 'Quản lý công thức'],
].map(([id, pattern, title]) => ({
  id,
  pattern,
  title,
  access: 'authenticated',
  feature: 'editor',
  implemented: true,
  owner: 'FE-08',
}));
export const adminRoutes = [
  {
    id: 'adminDashboard',
    pattern: '/admin',
    title: 'Tổng quan',
    access: 'admin',
    feature: 'adminDashboard',
    implemented: true,
  },
  {
    id: 'adminRecipes',
    pattern: '/admin/recipes',
    title: 'Công thức',
    access: 'admin',
    feature: 'adminRecipes',
    implemented: true,
  },
  {
    id: 'adminReviews',
    pattern: '/admin/reviews',
    title: 'Đánh giá',
    access: 'admin',
    feature: 'adminReviews',
    implemented: true,
  },
  {
    id: 'adminCategories',
    pattern: '/admin/categories',
    title: 'Danh mục',
    access: 'admin',
    feature: 'adminCatalog',
    implemented: true,
  },
  {
    id: 'adminIngredients',
    pattern: '/admin/ingredients',
    title: 'Nguyên liệu',
    access: 'admin',
    feature: 'adminCatalog',
    implemented: true,
  },
  {
    id: 'adminUsers',
    pattern: '/admin/users',
    title: 'Tài khoản',
    access: 'admin',
    feature: 'adminUsers',
    implemented: true,
  },
  {
    id: 'adminAudit',
    pattern: '/admin/audit-logs',
    title: 'Nhật ký quản trị',
    access: 'admin',
    feature: 'adminAudit',
    implemented: true,
  },

  {
    id: 'moderationQueue',
    pattern: '/admin/reports',
    title: 'Báo cáo cộng đồng',
    access: 'admin',
    feature: 'moderationQueue',
    implemented: true,
  },
];
export const routes = Object.freeze([
  ...adminRoutes,
  ...accountRoutes,
  ...editorRoutes,
  ...networkRoutes,
  discoveryRoute,
  ...cookingRoutes,
  ...collectionRoutes,
  {
    id: 'home',
    pattern: '/',
    screen: 'Home',
    access: 'public',
    feature: 'publicRecipes',
    implemented: true,
    owner: 'FE-04',
    label: 'Trang chủ',
    icon: 'home',
  },
  {
    id: 'explore',
    pattern: '/recipes',
    screen: 'Explore',
    access: 'public',
    feature: 'publicRecipes',
    implemented: true,
    owner: 'FE-04',
    label: 'Cộng đồng',
    icon: 'search',
  },
  {
    id: 'detail',
    pattern: '/recipes/:slug',
    screen: 'RecipeDetail',
    access: 'public',
    feature: 'publicRecipes',
    implemented: true,
    owner: 'FE-04',
  },
  {
    id: 'postDetail',
    pattern: '/posts/:slug',
    screen: 'CommunityPostDetail',
    access: 'public',
    feature: 'social',
    implemented: true,
    owner: 'Community',
  },
  {
    id: 'profile',
    pattern: '/users/:userId',
    screen: 'PublicProfile',
    access: 'public',
    feature: 'publicRecipes',
    implemented: true,
    owner: 'FE-04',
  },
  {
    id: 'forbidden',
    pattern: '/forbidden',
    screen: 'PageError',
    access: 'public',
    feature: 'publicRecipes',
    implemented: true,
    owner: 'FE-04',
  },
  {
    id: 'notfound',
    pattern: '*',
    screen: 'PageError',
    access: 'public',
    feature: 'publicRecipes',
    implemented: true,
    owner: 'FE-04',
  },
]);
export function featureAvailable(name) {
  const feature = features[name];
  return Boolean(feature?.backend && feature.integrated && feature.visible);
}
export function routeAccess(access, session, ownerId) {
  if (access === 'public') return 'allowed';
  if (session.status === 'unknown') return 'pending';
  if (session.status === 'error') return 'unavailable';
  if (access === 'guest')
    return session.status === 'authenticated' ? 'forbidden' : 'allowed';
  if (session.status !== 'authenticated') return 'unauthorized';
  if (access === 'authenticated') return 'allowed';
  if (access === 'admin')
    return session.body?.data?.role === 'admin' ? 'allowed' : 'forbidden';
  if (access === 'owner')
    return ownerId && session.body?.data?.id === ownerId
      ? 'allowed'
      : 'forbidden';
  return 'forbidden';
}
export const navigationRoutes = routes.filter(
  (route) =>
    route.label && route.implemented && featureAvailable(route.feature),
);
