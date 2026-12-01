import { useCallback, useEffect, useState } from 'react';

// Open / folded state of a card, remembered in the browser per key (e.g. per
// project). Open by default. Folding is a view choice, so it is not saved in
// the project.
export const useStoredOpen = (key, defaultOpen = true) => {
  const read = useCallback(() => {
    try {
      const saved = localStorage.getItem(key);
      return saved === null ? defaultOpen : saved !== 'false';
    } catch {
      return defaultOpen;
    }
  }, [key, defaultOpen]);
  const [open, setOpenState] = useState(read);
  useEffect(() => { setOpenState(read()); }, [read]);
  const setOpen = useCallback((value) => {
    setOpenState(value);
    try {
      localStorage.setItem(key, value ? 'true' : 'false');
    } catch {
      // Storage full or blocked: folding still works for this visit.
    }
  }, [key]);
  return [open, setOpen];
};

export default useStoredOpen;
