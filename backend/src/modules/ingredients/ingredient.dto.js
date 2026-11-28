export const ingredientDto = (value) => ({
  id: String(value._id),
  version: value.__v ?? 0,
  name: value.name,
  aliases: [...value.aliases],
  defaultUnit: value.defaultUnit,
  group: value.group,
  isActive: value.isActive,
  createdAt: value.createdAt,
  updatedAt: value.updatedAt,
});
