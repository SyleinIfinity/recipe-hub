import { searchTokens } from '../../../../shared/recipe-search.js';
export { searchTokens };
export function recipeSearchFields(recipe) {
  return {
    searchTokens: searchTokens(
      `${recipe.title ?? ''} ${recipe.description ?? ''}`,
    ),
    searchVersion: 1,
  };
}
