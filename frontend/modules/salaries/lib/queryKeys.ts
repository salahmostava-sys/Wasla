export const salaryQueryKeys = {
  all: (uid: string) => ['salaries', uid] as const,
  context: (uid: string, month: string) => ['salaries', uid, 'context', month] as const,
  preparation: (uid: string, month: string, contextUpdatedAt: number) =>
    ['salaries', uid, 'preparation', month, contextUpdatedAt] as const,
  preview: (uid: string, month: string) => ['salaries', uid, 'preview', month] as const,
  fullData: ({
    uid,
    month,
    contextUpdatedAt,
    previewUpdatedAt,
    activeEmployeeIds,
  }: SalaryFullDataKeyParts) => [
    'salaries',
    uid,
    'full-data',
    month,
    contextUpdatedAt,
    previewUpdatedAt,
    [...(activeEmployeeIds ?? [])].sort((a, b) => a.localeCompare(b)),
  ] as const,
};

type SalaryFullDataKeyParts = Readonly<{
  uid: string;
  month: string;
  contextUpdatedAt: number;
  previewUpdatedAt: number;
  activeEmployeeIds: ReadonlySet<string> | undefined;
}>;
