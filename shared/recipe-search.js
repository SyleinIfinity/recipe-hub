// The recipe title is bounded at 150. Leave room for a full title in a search.
export const recipeQueryLimit = 160;
export const recipeWordLimit = Math.ceil(recipeQueryLimit / 2);

export function searchTokens(text) {
  return [
    ...new Set(
      text
        .normalize('NFKD')
        .replace(/\p{M}/gu, '')
        .replace(/[đĐ]/g, 'd')
        .toLowerCase()
        .match(/[\p{L}\p{N}]+/gu) ?? [],
    ),
  ];
}

export function validRecipeQuery(value) {
  if (
    typeof value !== 'string' ||
    value.length > recipeQueryLimit ||
    /[<>\p{Cc}\p{Cf}]/u.test(value)
  )
    return false;
  const words = searchTokens(value);
  return words.length > 0 && words.length <= recipeWordLimit;
}
