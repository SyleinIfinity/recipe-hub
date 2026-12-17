const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });

export function formatQuantity(value) {
  if (value == null) return '';
  if (value > 0 && value < 0.005) return '< 0,01';
  return number.format(value);
}

// A native number input expects a dot and no grouping. Its initial display is
// independent of the quantity submitted until the owner actually edits the field.
const inputNumber = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 2,
  useGrouping: false,
});
export function quantityInputValue(value) {
  if (value == null) return '';
  return value > 0 && value < 0.005
    ? value.toExponential(2)
    : inputNumber.format(value);
}

export function amount({ quantity, unit, quantityText, note, sourceType }) {
  // API snapshots and resync comparisons stay in base units.
  if (
    sourceType !== 'manual' &&
    !quantityText &&
    quantity >= 1000 &&
    (unit === 'g' || unit === 'ml')
  ) {
    quantity /= 1000;
    unit = unit === 'g' ? 'kg' : 'lít';
  }
  return [formatQuantity(quantity), unit, quantityText, note]
    .filter(Boolean)
    .join(' ');
}
