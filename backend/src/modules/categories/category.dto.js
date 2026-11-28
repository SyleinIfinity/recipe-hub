export const categoryDto = (value) => ({
  id: String(value._id),
  version: value.__v ?? 0,
  name: value.name,
  slug: value.slug,
  description: value.description,
  isActive: value.isActive,
  sortOrder: value.sortOrder,
  createdAt: value.createdAt,
  updatedAt: value.updatedAt,
});
