type SchemeWithStatus = { status: string };

export function partitionSalarySchemes<T extends SchemeWithStatus>(schemes: readonly T[]) {
  return {
    active: schemes.filter((scheme) => scheme.status !== 'archived'),
    archived: schemes.filter((scheme) => scheme.status === 'archived'),
  };
}
