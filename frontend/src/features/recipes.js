import { AttributionNote, splitAttribution } from './attribution.js';
import { difficulties, RecipeCard } from '../components/kitchen/RecipeCard.js';
export { difficulties, RecipeCard };
import { PublicCollections, CollectionPicker } from './collections.js';
import { RecipePagination } from '../components/ui/RecipePagination.js';
import { listLocation } from '../app/library-location.js';
import { ReportAction } from './community/report.js';
import { AuthorAvatar, CommentSection } from './community/comments.js';
import { RatingLabel, Reviews } from './community/reviews.js';
import {
  InteractionScope,
  RecipeActions,
  useInteractionRefresh,
} from './community/interactions.js';
import { FollowProfile } from './community/network.js';
import { scaleQuantity, validServings } from '../../../shared/servings.js';
import { createElement as h, useState } from 'react';
import { Link } from '../app/router.js';
import { useRead, profileHref } from '../services/api.js';
import {
  Icon,
  RecipeImage,
  Skeleton,
  EmptyState,
  ErrorState,
} from '../components/ui/primitives.js';

const scaledDisplay = new Intl.NumberFormat('vi-VN', {
  maximumSignificantDigits: 4,
});
export function RecipeGrid({ result, onRetry, emptyTitle, emptyAction }) {
  if (result.status === 'loading') return h(Skeleton);
  if (result.status === 'error')
    return h(ErrorState, {
      error: result.error,
      onRetry,
      title: 'Không tải được công thức',
    });
  if (!Array.isArray(result.body?.data))
    return h(ErrorState, { onRetry, title: 'Không tải được công thức' });
  return result.body.data.length
    ? h(
        'div',
        { className: 'recipe-grid' },
        result.body.data.map((recipe) =>
          h(RecipeCard, { key: recipe.recipeId, recipe }),
        ),
      )
    : h(EmptyState, { title: emptyTitle }, emptyAction);
}
export function PageError({ forbidden = false }) {
  return h(
    'section',
    { className: 'page-panel error-page' },
    h(Icon, { name: forbidden ? 'user' : 'pot', size: 64 }),
    h(
      'h1',
      null,
      forbidden ? 'Bạn không có quyền truy cập' : 'Không tìm thấy nội dung',
    ),
    h(
      Link,
      { className: 'button', href: forbidden ? '/' : '/recipes' },
      forbidden ? 'Trang chủ' : 'Khám phá công thức',
    ),
  );
}
export function RecipeDetail({ slug, session }) {
  const [reload, setReload] = useState(0);
  const result = useRead('/recipes/' + encodeURIComponent(slug), reload);
  const categoryId = result.body?.data?.categoryId;
  const categories = useRead(
    result.status === 'ready' && /^[a-f0-9]{24}$/i.test(categoryId || '')
      ? '/categories?limit=100'
      : null,
  );
  const category = Array.isArray(categories.body?.data)
    ? categories.body.data.find((c) => c.id === categoryId)
    : null;
  if (result.status === 'loading')
    return h('section', { className: 'page-panel' }, h(Skeleton, { count: 1 }));
  if (result.status === 'error')
    return result.error?.status === 404
      ? h(PageError)
      : h(
          'section',
          { className: 'page-panel' },
          h(ErrorState, {
            error: result.error,
            onRetry: () => setReload(reload + 1),
            title: 'Không tải được công thức',
          }),
        );
  const r = result.body?.data;
  if (
    !r ||
    typeof r.title !== 'string' ||
    !Array.isArray(r.ingredients) ||
    !Array.isArray(r.steps)
  )
    return h(
      'section',
      { className: 'page-panel' },
      h(ErrorState, { onRetry: () => setReload(reload + 1) }),
    );
  return h(
    InteractionScope,
    { session, recipes: [r], onUnavailable: () => setReload((n) => n + 1) },
    h(DetailReader, {
      key: r.recipeId,
      recipe: r,
      category,
      session,
      unavailable: () => setReload((v) => v + 1),
    }),
  );
}

function DetailReader({ recipe, category, session, unavailable }) {
  const refresh = useInteractionRefresh();
  const [servings, setServings] = useState(recipe.servings);
  const scaleEnabled = validServings(recipe.servings);
  const target =
    scaleEnabled && validServings(servings) ? servings : recipe.servings;
  const scaled = scaleEnabled && target !== recipe.servings;
  const presentation = scaled
    ? {
        ...recipe,
        ingredients: recipe.ingredients.map((item) => ({
          ...item,
          quantity: scaleQuantity(item.quantity, recipe.servings, target),
        })),
      }
    : recipe;
  const [commentsOpen, setCommentsOpen] = useState(true);
  const owner =
    session?.status === 'authenticated' &&
    session.body?.data?.id === recipe.author?.id;
  const socialAside = h(
    'div',
    { className: 'recipe-social-stack' },
    h(
      'div',
      { className: 'recipe-social-card recipe-actions-card' },
      h(RecipeActions, {
        recipe,
        expanded: commentsOpen,
        onComments: () => setCommentsOpen((v) => !v),
      }),
      session?.status === 'authenticated' &&
        h(CollectionPicker, {
          key: recipe.recipeId + session.revision,
          recipe,
          session,
        }),
    ),
    h(Reviews, {
      key: [
        recipe.recipeId,
        session?.status,
        session?.revision,
        session?.body?.data?.id,
      ].join('/'),
      recipe,
      session,
      unavailable,
    }),
    commentsOpen &&
      h(
        'div',
        { className: 'recipe-social-card recipe-comments-card' },
        h(CommentSection, {
          recipe,
          session,
          onChanged: () => refresh(recipe),
        }),
      ),
  );
  return h(
    'div',
    { className: 'recipe-reader' },
    h(RecipeContent, {
      recipe: presentation,
      scaled,
      collapsibleSteps: true,
      aside: socialAside,
      servingsControl:
        scaleEnabled &&
        h(
          'fieldset',
          { className: 'servings-control' },
          h('legend', null, 'Điều chỉnh khẩu phần'),
          h(
            'button',
            {
              type: 'button',
              className: 'button button-secondary',
              'aria-label': 'Giảm khẩu phần',
              disabled: target <= 1,
              onClick: () => setServings(target - 1),
            },
            '−',
          ),
          h('output', { 'aria-live': 'polite' }, target + ' người'),
          h(
            'button',
            {
              type: 'button',
              className: 'button button-secondary',
              'aria-label': 'Tăng khẩu phần',
              disabled: target >= 100,
              onClick: () => setServings(target + 1),
            },
            '+',
          ),
          scaled &&
            h(
              'button',
              {
                type: 'button',
                className: 'button button-secondary',
                onClick: () => setServings(recipe.servings),
              },
              'Về ' + recipe.servings + ' người',
            ),
          scaled &&
            recipe.ingredients.some((x) => x.quantity == null) &&
            h(
              'small',
              null,
              'Nguyên liệu ghi bằng chữ giữ nguyên theo công thức gốc.',
            ),
        ),
      categoryName: category?.name,
      navigation: h(
        'div',
        { className: 'reader-navigation' },
        h(
          'div',
          { className: 'reader-breadcrumbs' },
          h(
            Link,
            { href: '/recipes', className: 'back-link' },
            h(Icon, { name: 'back', size: 17 }),
            'Khám phá',
          ),
        ),
        !owner &&
          h(ReportAction, {
            targetType: 'recipe',
            targetId: recipe.recipeId,
            session,
          }),
        owner &&
          h(
            Link,
            {
              href: `/my/recipes/${recipe.recipeId}/edit`,
              className: 'text-link',
            },
            h(Icon, { name: 'edit', size: 16 }),
            'Chỉnh sửa công thức',
          ),
      ),
    }),
  );
}

export function CommunityPostDetail({ slug, session }) {
  const [reload, setReload] = useState(0);
  const result = useRead('/recipes/' + encodeURIComponent(slug), reload);
  const categoryId = result.body?.data?.categoryId;
  const categories = useRead(
    result.status === 'ready' && /^[a-f0-9]{24}$/i.test(categoryId || '')
      ? '/categories?limit=100'
      : null,
  );
  const category = Array.isArray(categories.body?.data)
    ? categories.body.data.find((c) => c.id === categoryId)
    : null;
  if (result.status === 'loading')
    return h('section', { className: 'page-panel' }, h(Skeleton, { count: 1 }));
  if (result.status === 'error')
    return result.error?.status === 404
      ? h(PageError)
      : h(
          'section',
          { className: 'page-panel' },
          h(ErrorState, {
            error: result.error,
            onRetry: () => setReload(reload + 1),
            title: 'Không tải được bài viết',
          }),
        );
  const r = result.body?.data;
  if (!r || typeof r.title !== 'string')
    return h(
      'section',
      { className: 'page-panel' },
      h(ErrorState, { onRetry: () => setReload(reload + 1) }),
    );
  return h(
    InteractionScope,
    { session, recipes: [r], onUnavailable: () => setReload((n) => n + 1) },
    h(PostDetailBody, {
      key: r.recipeId,
      recipe: r,
      category,
      session,
    }),
  );
}

function PostDetailBody({ recipe: r, category, session }) {
  const refresh = useInteractionRefresh();
  const { intro, attribution } = splitAttribution(r.description);
  const authorHref = profileHref(r.author);
  const fullRecipeHref = '/recipes/' + encodeURIComponent(r.slug);
  const owner =
    session?.status === 'authenticated' &&
    session.body?.data?.id === r.author?.id;
  const published = r.publishedAt && Number.isFinite(Date.parse(r.publishedAt));
  return h(
    'article',
    { className: 'page-panel post-detail-page' },
    h(
      'div',
      { className: 'reader-navigation' },
      h(
        Link,
        { href: '/recipes?view=posts', className: 'back-link' },
        h(Icon, { name: 'back', size: 17 }),
        'Cộng đồng',
      ),
      !owner &&
        h(ReportAction, {
          targetType: 'recipe',
          targetId: r.recipeId,
          session,
        }),
      owner &&
        h(
          Link,
          { href: `/my/recipes/${r.recipeId}/edit`, className: 'text-link' },
          h(Icon, { name: 'edit', size: 16 }),
          'Chỉnh sửa công thức',
        ),
    ),
    h(
      'div',
      { className: 'post-detail-grid' },
      h(
        'div',
        { className: 'post-detail-story' },
        h(
          'header',
          { className: 'post-byline' },
          h(AuthorAvatar, { author: r.author, className: 'post-avatar' }),
          h(
            'div',
            { className: 'post-attribution' },
            authorHref
              ? h(Link, { href: authorHref }, r.author.displayName)
              : h('strong', null, r.author?.displayName),
            published &&
              h(
                'time',
                { dateTime: r.publishedAt },
                new Intl.DateTimeFormat('vi-VN', {
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                }).format(new Date(r.publishedAt)),
              ),
          ),
        ),
        h('h1', { className: 'post-detail-title' }, r.title),
        r.coverImageUrl &&
          h(
            'div',
            { className: 'post-detail-cover' },
            h(RecipeImage, { url: r.coverImageUrl }),
          ),
        intro && h('p', { className: 'post-detail-intro' }, intro),
        h(
          'div',
          { className: 'post-detail-meta' },
          h(RatingLabel, { summary: r.ratingSummary }),
          category?.name &&
            h(
              Link,
              {
                className: 'category-pill',
                href:
                  '/recipes?' + new URLSearchParams({ category: r.categoryId }),
              },
              category.name,
            ),
          Number.isFinite(r.totalMinutes) &&
            h(
              'span',
              null,
              h(Icon, { name: 'clock', size: 16 }),
              r.totalMinutes + ' phút',
            ),
          difficulties[r.difficulty] &&
            h(
              'span',
              null,
              h(Icon, { name: 'leaf', size: 16 }),
              difficulties[r.difficulty],
            ),
        ),
        h(
          'div',
          { className: 'post-detail-cta' },
          h(
            Link,
            { href: fullRecipeHref, className: 'button' },
            h(Icon, { name: 'book', size: 18 }),
            'Xem công thức',
          ),
        ),
        attribution && h(AttributionNote, { text: attribution }),
      ),
      h(
        'aside',
        { className: 'post-detail-social', 'aria-label': 'Tương tác bài viết' },
        h(
          'div',
          { className: 'recipe-social-card recipe-actions-card' },
          h(RecipeActions, { recipe: r, expanded: true }),
          session?.status === 'authenticated' &&
            h(CollectionPicker, {
              key: r.recipeId + session.revision,
              recipe: r,
              session,
            }),
        ),
        h(
          'div',
          { className: 'recipe-social-card recipe-comments-card' },
          h(CommentSection, {
            recipe: r,
            session,
            onChanged: () => refresh(r),
          }),
        ),
      ),
    ),
  );
}

export function RecipeContent({
  recipe: r,
  categoryName,
  navigation,
  preview = false,
  servingsControl,
  scaled = false,
  renderImage,
  collapsibleSteps = false,
  aside,
}) {
  const [stepsOpen, setStepsOpen] = useState(!collapsibleSteps);
  const authorHref = !preview && profileHref(r.author);
  const picture = renderImage || ((url) => h(RecipeImage, { url }));
  const { intro, attribution } = splitAttribution(r.description);
  const sortedSteps = r.steps.toSorted((a, b) => a.order - b.order);
  return h(
    'article',
    {
      className:
        'page-panel recipe-detail' +
        (r.coverImageUrl ? ' has-cover' : '') +
        (aside ? ' has-sidebar' : ''),
    },
    navigation,
    h(
      'div',
      { className: 'recipe-hero-band' },
      h(
        'div',
        { className: 'detail-heading' },
        !preview &&
          /^[a-f0-9]{24}$/i.test(r.categoryId || '') &&
          categoryName &&
          h(
            Link,
            {
              className: 'category-pill detail-category-pill',
              href:
                '/recipes?' + new URLSearchParams({ category: r.categoryId }),
            },
            categoryName,
          ),
        h(preview ? 'h3' : 'h1', null, r.title),
        h(
          'div',
          { className: 'detail-author' },
          r.author?.avatarUrl &&
            h(
              'span',
              { className: 'author-avatar' },
              h(RecipeImage, { url: r.author.avatarUrl }),
            ),
          authorHref
            ? h(Link, { href: authorHref }, r.author.displayName)
            : r.author?.displayName,
        ),
        intro && h('p', { className: 'recipe-description' }, intro),
        h(
          'dl',
          { className: 'detail-facts' },
          [
            ['Khẩu phần', r.servings],
            [
              'Chuẩn bị',
              r.prepMinutes == null ? null : r.prepMinutes + ' phút',
            ],
            ['Nấu', r.cookMinutes == null ? null : r.cookMinutes + ' phút'],
            ['Độ khó', difficulties[r.difficulty]],
          ]
            .filter(([, v]) => v != null)
            .map(([k, v]) =>
              h('div', { key: k }, h('dt', null, k), h('dd', null, v)),
            ),
        ),
      ),
      r.coverImageUrl &&
        h('div', { className: 'detail-cover' }, picture(r.coverImageUrl)),
    ),
    h(
      'div',
      { className: aside ? 'recipe-workspace-grid' : 'recipe-single-body' },
      h(
        'div',
        { className: 'recipe-culinary-col' },
        h(
          'section',
          { className: 'ingredients' },
          h(preview ? 'h4' : 'h2', null, 'Nguyên liệu'),
          servingsControl,
          preview &&
            !r.ingredients.length &&
            h('p', null, 'Chưa có nguyên liệu.'),
          h(
            'ul',
            null,
            r.ingredients
              .toSorted((a, b) => a.order - b.order)
              .map((v, i) =>
                h(
                  'li',
                  { key: v.order || i },
                  h('span', null, v.name),
                  h(
                    'strong',
                    null,
                    v.quantity != null
                      ? [
                          scaled
                            ? scaledDisplay.format(v.quantity)
                            : v.quantity,
                          v.unit,
                        ]
                          .filter((x) => x != null)
                          .join(' ')
                      : v.quantityText || '',
                  ),
                  scaled &&
                    v.quantity != null &&
                    v.quantityText &&
                    h(
                      'small',
                      null,
                      'Lượng ghi trong công thức gốc: ' + v.quantityText,
                    ),
                  v.note && h('small', null, v.note),
                ),
              ),
          ),
        ),
        h(
          'section',
          {
            className:
              'cooking-steps' + (collapsibleSteps ? ' cooking-steps-card' : ''),
          },
          h(
            'div',
            { className: 'cooking-steps-header' },
            h(
              'div',
              { className: 'cooking-steps-title' },
              h(preview ? 'h4' : 'h2', null, 'Cách làm'),
              sortedSteps.length > 0 &&
                h(
                  'span',
                  { className: 'steps-count-badge' },
                  sortedSteps.length + ' bước',
                ),
            ),
            collapsibleSteps &&
              sortedSteps.length > 0 &&
              h(
                'button',
                {
                  type: 'button',
                  className: 'button button-secondary steps-toggle-btn',
                  'aria-expanded': stepsOpen,
                  'aria-controls': 'recipe-steps-list',
                  onClick: () => setStepsOpen((open) => !open),
                },
                h(
                  'span',
                  null,
                  stepsOpen ? 'Thu gọn hướng dẫn' : 'Xem hướng dẫn nấu',
                ),
                h(
                  'span',
                  { className: 'accordion-chevron', 'aria-hidden': true },
                  h(Icon, { name: 'chevronDown', size: 17 }),
                ),
              ),
          ),
          preview && !sortedSteps.length && h('p', null, 'Chưa có bước nấu.'),
          collapsibleSteps &&
            !stepsOpen &&
            sortedSteps.length > 0 &&
            h(
              'p',
              { className: 'steps-collapsed-hint' },
              'Nhấn “Xem hướng dẫn nấu” để mở đầy đủ ' +
                sortedSteps.length +
                ' bước thực hiện cùng ảnh minh họa.',
            ),
          (!collapsibleSteps || stepsOpen) &&
            h(
              'ol',
              { id: 'recipe-steps-list' },
              sortedSteps.map((s) =>
                h(
                  'li',
                  { key: s.stepId },
                  h('p', null, s.instruction),
                  s.durationMinutes != null &&
                    h('small', null, s.durationMinutes + ' phút'),
                  s.imageUrl &&
                    h('div', { className: 'step-image' }, picture(s.imageUrl)),
                ),
              ),
            ),
        ),
        attribution && h(AttributionNote, { text: attribution }),
      ),
      aside &&
        h(
          'aside',
          {
            className: 'recipe-social-aside',
            'aria-label': 'Đánh giá và bình luận',
          },
          aside,
        ),
    ),
  );
}
export function PublicProfile({ userId, search, session }) {
  const [reload, setReload] = useState(0);
  const result = useRead('/users/' + userId, reload);
  if (result.status === 'loading')
    return h('section', { className: 'page-panel' }, h(Skeleton, { count: 1 }));
  if (result.status === 'error')
    return result.error?.status === 404
      ? h(PageError)
      : h(
          'section',
          { className: 'page-panel' },
          h(ErrorState, {
            error: result.error,
            onRetry: () => setReload(reload + 1),
          }),
        );
  const user = result.body?.data;
  if (typeof user?.displayName !== 'string')
    return h(
      'section',
      { className: 'page-panel' },
      h(ErrorState, { onRetry: () => setReload(reload + 1) }),
    );
  return h(
    'section',
    { className: 'page-panel public-profile' },
    h(
      'header',
      { className: 'profile-hero-card' },
      h(
        'div',
        { className: 'profile-hero-main' },
        h(
          'div',
          { className: 'public-identity' },
          user.avatarUrl
            ? h(
                'div',
                { className: 'user-avatar' },
                h(RecipeImage, { url: user.avatarUrl }),
              )
            : h(
                'span',
                { className: 'profile-avatar', 'aria-hidden': true },
                Array.from(user.displayName.trim())[0],
              ),
          h(
            'div',
            null,
            h('h1', null, user.displayName),
            user.createdAt &&
              Number.isFinite(Date.parse(user.createdAt)) &&
              h(
                'p',
                { className: 'muted' },
                'Tham gia từ ' +
                  new Intl.DateTimeFormat('vi-VN', {
                    month: 'long',
                    year: 'numeric',
                  }).format(new Date(user.createdAt)),
              ),
          ),
        ),
        user.bio &&
          h(
            'section',
            { className: 'profile-bio' },
            h('h2', { className: 'sr-only' }, 'Giới thiệu'),
            h('p', null, user.bio),
          ),
      ),
      h(
        'div',
        { className: 'profile-hero-aside' },
        h(FollowProfile, {
          key: userId + String(session?.revision),
          userId,
          session,
        }),
        h(PublicCollections, { key: userId, userId }),
      ),
    ),
    h(AuthorRecipes, { userId, search }),
  );
}

function AuthorRecipes({ userId, search }) {
  const [reload, setReload] = useState(0);
  const location = listLocation(search);
  const result = useRead(
    location
      ? '/users/' + userId + '/recipes?page=' + location.page + '&limit=12'
      : null,
    reload,
  );
  const meta = result.body?.meta;
  const href = (n) => '/users/' + userId + (n > 1 ? '?page=' + n : '');
  return h(
    'section',
    { className: 'author-recipes' },
    h(
      'h2',
      null,
      'Công thức đã đăng',
      Number.isInteger(meta?.total) &&
        h('span', { className: 'library-total' }, ' · ' + meta.total),
    ),
    location
      ? h(RecipeGrid, {
          result,
          onRetry: () => setReload((n) => n + 1),
          emptyTitle: 'Chưa có công thức ở trang này.',
        })
      : h(Link, { href: href(1) }, 'Về trang đầu'),
    meta &&
      h(RecipePagination, {
        meta,
        href,
        label: 'Phân trang công thức của tác giả',
      }),
  );
}
