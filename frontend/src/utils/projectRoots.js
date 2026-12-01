// Projects folders the user added on the Projects page (kept in the browser).
export const readProjectRoots = () => {
  try {
    const saved = JSON.parse(localStorage.getItem('projectsFoldersList') || '[]');
    return (Array.isArray(saved) ? saved : [])
      .map((item) => (typeof item === 'string' ? { path: item, mode: 'root' } : item))
      .filter((item) => item?.path && (item.mode || 'root') === 'root')
      .map((item) => item.path);
  } catch {
    return [];
  }
};
