import { createContext, useContext, useState } from 'react';

// Only applied list controls survive navigation within a confirmed session.
export const FilterContext = createContext(null);
export function useAdminFilter(key, initial) {
  const cache = useContext(FilterContext);
  const [value, setValue] = useState(() => cache?.get(key) ?? initial);
  function change(next) {
    cache?.set(key, next);
    setValue(next);
  }
  return [value, change];
}
