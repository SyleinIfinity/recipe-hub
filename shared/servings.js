export function validServings(value) {
  return Number.isInteger(value) && value >= 1 && value <= 100;
}

export function scaleQuantity(quantity, original, target) {
  if (!validServings(original) || !validServings(target))
    throw new RangeError('Invalid servings');
  if (quantity == null) return null;
  if (!Number.isFinite(quantity) || quantity < 0) {
    throw new RangeError('Invalid ingredient quantity or servings');
  }
  const scaled = quantity * (target / original);
  if (!Number.isFinite(scaled))
    throw new RangeError('Scaled quantity out of range');
  return scaled;
}
