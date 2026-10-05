export const normalizeEmployeeEmail = (value: string): string => value.trim().toUpperCase();

export const normalizeEmployeeBankAccount = (value: string): string => value.replace(/\s/g, '').toUpperCase();
