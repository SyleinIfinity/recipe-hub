const dayMs = 86400000;
export function shiftDate(date, days) {
  const value = new Date(date + 'T00:00:00Z');
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !Number.isFinite(+value) ||
    value.toISOString().slice(0, 10) !== date
  )
    throw new RangeError('Invalid calendar date');
  return new Date(+value + days * dayMs).toISOString().slice(0, 10);
}
export function monday(date) {
  const day = new Date(date + 'T00:00:00Z').getUTCDay();
  return shiftDate(date, -((day + 6) % 7));
}
export function localDate(timeZone, instant = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instant);
}

export function validWeek(date) {
  if (typeof date !== 'string' || date < '1900-01-01' || date >= '2200-01-01')
    return false;
  try {
    return monday(date) === date;
  } catch {
    return false;
  }
}
