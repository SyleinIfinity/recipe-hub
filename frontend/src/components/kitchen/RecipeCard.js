import { createElement as h } from 'react';
import { Link } from '../../app/router.js';
import { recipeHref, profileHref } from '../../services/api.js';
import { Icon, RecipeImage } from '../ui/primitives.js';
import { RatingLabel } from '../../features/community/reviews.js';

export const difficulties = { easy: 'Dễ', medium: 'Vừa', hard: 'Khó' };
export function RecipeCard({ recipe }) {
  const href = recipeHref(recipe);
  return h(
    'article',
    { className: 'recipe-card' },
    h(RecipeImage, { url: recipe.coverImageUrl }),
    h(
      'div',
      { className: 'recipe-card-body' },
      h('h3', null, href ? h(Link, { href }, recipe.title) : recipe.title),
      h(
        'div',
        { className: 'recipe-meta' },
        h(RatingLabel, { summary: recipe.ratingSummary }),
        Number.isFinite(recipe.totalMinutes) &&
          h(
            'span',
            null,
            h(Icon, { name: 'clock', size: 17 }),
            `${recipe.totalMinutes} phút`,
          ),
        difficulties[recipe.difficulty] &&
          h(
            'span',
            { className: 'difficulty' },
            h(Icon, { name: 'leaf', size: 16 }),
            difficulties[recipe.difficulty],
          ),
      ),
      recipe.author?.displayName &&
        h(
          'p',
          { className: 'recipe-author' },
          h(Icon, { name: 'user', size: 18 }),
          profileHref(recipe.author)
            ? h(
                Link,
                { href: profileHref(recipe.author) },
                recipe.author.displayName,
              )
            : recipe.author.displayName,
        ),
    ),
  );
}
