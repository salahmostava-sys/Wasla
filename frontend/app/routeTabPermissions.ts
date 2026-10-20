export const guardedTabPermission = (page: 'orders' | 'settings', search: string) => {
  const tab = new URLSearchParams(search).get('tab');
  if (page === 'orders' && tab === 'wallet') return 'wallet';
  if (page === 'settings' && tab === 'schemes') return 'salary_schemes';
  return page;
};
