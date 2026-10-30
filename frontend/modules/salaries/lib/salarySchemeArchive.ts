type SchemeWithStatus = { status: string };

export function partitionSalarySchemes<T extends SchemeWithStatus>(schemes: readonly T[]) {
  return {
    active: schemes.filter((scheme) => scheme.status !== 'archived'),
    archived: schemes.filter((scheme) => scheme.status === 'archived'),
  };
}

/**
 * What ties a scheme to payroll, as far as this page can see: the platforms priced by it
 * and the months pinned to it. Archiving a scheme while either is non-empty would change
 * salaries already calculated with it, so the page refuses and names both.
 */
export function salarySchemeUsage(
  schemeId: string,
  apps: readonly { name: string; scheme_id?: string | null }[],
  pinnedMonths: readonly { month_year: string }[] | undefined,
) {
  const appNames = apps.filter((app) => app.scheme_id === schemeId).map((app) => app.name);
  const months = [...new Set((pinnedMonths ?? []).map((snapshot) => snapshot.month_year))]
    .sort((a, b) => a.localeCompare(b));
  return { appNames, months, inUse: appNames.length > 0 || months.length > 0 };
}
