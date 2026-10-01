import {
  differenceInDays,
  differenceInYears,
  endOfMonth,
  isWithinInterval,
  parseISO,
  startOfMonth,
} from 'date-fns';
import type { Employee } from '@modules/employees/types/employee.types';
import { getEmployeeCities } from './employeeUtils';

function daysDifference(dateValue: string | null | undefined, referenceDate: Date): number | null {
  if (!dateValue) return null;
  try {
    return differenceInDays(parseISO(dateValue), referenceDate);
  } catch {
    return null;
  }
}

function isExcludedFromOperationalStats(employee: Employee) {
  if (employee.status === 'ended' || employee.status === 'inactive') return true;
  return employee.sponsorship_status === 'absconded' || employee.sponsorship_status === 'terminated';
}

function countBy(values: Array<string | null | undefined>) {
  return values.reduce<Record<string, number>>((counts, value) => {
    if (value) counts[value] = (counts[value] ?? 0) + 1;
    return counts;
  }, {});
}

export function buildEmployeeKpiStats(allEmployees: Employee[], referenceDate = new Date()) {
  const activeRaw = allEmployees.filter((employee) => employee.status === 'active');
  const inactive = allEmployees.filter((employee) => employee.status === 'inactive');
  const ended = allEmployees.filter((employee) => employee.status === 'ended');
  const sponsoredRaw = allEmployees.filter((employee) => employee.sponsorship_status === 'sponsored');
  const notSponsoredRaw = allEmployees.filter((employee) => employee.sponsorship_status === 'not_sponsored');
  const absconded = allEmployees.filter((employee) => employee.sponsorship_status === 'absconded');
  const terminated = allEmployees.filter((employee) => employee.sponsorship_status === 'terminated');
  const active = allEmployees.filter((employee) => !isExcludedFromOperationalStats(employee));
  const sponsored = active.filter((employee) => employee.sponsorship_status === 'sponsored');
  const notSponsored = active.filter((employee) => employee.sponsorship_status === 'not_sponsored');
  const hasLicense = active.filter((employee) => employee.license_status === 'has_license');
  const noLicense = active.filter((employee) => employee.license_status === 'no_license');
  const applied = active.filter((employee) => employee.license_status === 'applied');

  const residencyExpired = active.filter((employee) => {
    const days = daysDifference(employee.residency_expiry, referenceDate);
    return days !== null && days < 0;
  });
  const residencyExpiring30 = active.filter((employee) => {
    const days = daysDifference(employee.residency_expiry, referenceDate);
    return days !== null && days >= 0 && days <= 30;
  });
  const residencyExpiring60 = active.filter((employee) => {
    const days = daysDifference(employee.residency_expiry, referenceDate);
    return days !== null && days > 30 && days <= 60;
  });
  const insuranceExpired = active.filter((employee) => {
    const days = daysDifference(employee.health_insurance_expiry, referenceDate);
    return days !== null && days < 0;
  });
  const insuranceExpiring30 = active.filter((employee) => {
    const days = daysDifference(employee.health_insurance_expiry, referenceDate);
    return days !== null && days >= 0 && days <= 30;
  });
  const licenseExpired = active.filter((employee) => {
    const days = daysDifference(employee.license_expiry, referenceDate);
    return days !== null && days < 0;
  });
  const licenseExpiring30 = active.filter((employee) => {
    const days = daysDifference(employee.license_expiry, referenceDate);
    return days !== null && days >= 0 && days <= 30;
  });
  const probationExpiring7 = active.filter((employee) => {
    const days = daysDifference(employee.probation_end_date, referenceDate);
    return days !== null && days >= 0 && days <= 7;
  });
  const probationExpiring30 = active.filter((employee) => {
    const days = daysDifference(employee.probation_end_date, referenceDate);
    return days !== null && days >= 0 && days <= 30;
  });

  const currentMonth = { start: startOfMonth(referenceDate), end: endOfMonth(referenceDate) };
  const newThisMonth = active.filter((employee) => {
    if (!employee.join_date) return false;
    try {
      return isWithinInterval(parseISO(employee.join_date), currentMonth);
    } catch {
      return false;
    }
  });
  const ages = active.flatMap((employee) => {
    if (!employee.birth_date) return [];
    try {
      const age = differenceInYears(referenceDate, parseISO(employee.birth_date));
      return age > 10 && age < 80 ? [age] : [];
    } catch {
      return [];
    }
  });
  const cityCount = countBy(active.flatMap((employee) => getEmployeeCities(employee)));
  const natCount = countBy(active.map((employee) => employee.nationality));
  const jobCount = countBy(active.map((employee) => employee.job_title));

  return {
    lists: {
      all: allEmployees,
      activeRaw,
      active,
      inactive,
      ended,
      sponsoredRaw,
      notSponsoredRaw,
      sponsored,
      notSponsored,
      absconded,
      terminated,
      hasLicense,
      noLicense,
      applied,
      residencyExpired,
      residencyExpiring30,
      residencyExpiring60,
      insuranceExpired,
      insuranceExpiring30,
      licenseExpired,
      licenseExpiring30,
      probationExpiring7,
      probationExpiring30,
      newThisMonth,
    },
    total: allEmployees.length,
    active: activeRaw.length,
    inactive: inactive.length,
    ended: ended.length,
    sponsoredRawCount: sponsoredRaw.length,
    notSponsoredRawCount: notSponsoredRaw.length,
    sponsored: sponsored.length,
    notSponsored: notSponsored.length,
    absconded: absconded.length,
    terminated: terminated.length,
    hasLicense: hasLicense.length,
    noLicense: noLicense.length,
    applied: applied.length,
    residencyExpired: residencyExpired.length,
    residencyExpiring30: residencyExpiring30.length,
    residencyExpiring60: residencyExpiring60.length,
    insuranceExpired: insuranceExpired.length,
    insuranceExpiring30: insuranceExpiring30.length,
    licenseExpired: licenseExpired.length,
    licenseExpiring30: licenseExpiring30.length,
    probationExpiring7: probationExpiring7.length,
    probationExpiring30: probationExpiring30.length,
    newThisMonth: newThisMonth.length,
    avgAge: ages.length ? Math.round(ages.reduce((sum, age) => sum + age, 0) / ages.length) : null,
    cityCount,
    natCount,
    jobCount,
    activeCount: active.length,
  };
}

export type EmployeeKpiStats = ReturnType<typeof buildEmployeeKpiStats>;
