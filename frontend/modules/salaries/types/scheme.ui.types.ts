import type { SchemeType } from '@services/types/salaryScheme';

export type { SchemeType } from '@services/types/salaryScheme';

export type TierType = 'total_multiplier' | 'fixed_amount' | 'base_plus_incremental' | 'per_order_band';

export type Tier = {
  from: number;
  to: number;
  pricePerOrder: number;
  tierType: TierType;
  incrementalThreshold?: number;
  incrementalPrice?: number;
};

type TargetSalaryRule = {
  targetSalary: number;
  extraRate: number;
  shortfallMode: 'prorate' | 'deduct';
  shortfallRate?: number;
};

type RevenueShareRule = {
  platformRate: number;
  shareMode: 'percentage' | 'fixed';
  companyShare: number;
};

export type HoursContractRule = {
  targetSalary: number;
  extraRate: number;
  shortfallMode: 'prorate' | 'deduct' | 'hourly' | 'none';
  shortfallRate?: number;
};

export type SchemeContractRule = TargetSalaryRule | RevenueShareRule | HoursContractRule;

export type Scheme = {
  id: string;
  name: string;
  name_en?: string;
  status: 'active' | 'archived';
  scheme_type: SchemeType;
  contract_rule?: SchemeContractRule | null;
  monthly_amount?: number | null;
  target_orders?: number;
  target_bonus?: number;
  tiers?: Tier[];
};

export type Snapshot = { month_year: string };
export type AppItem = { id: string; name: string; scheme_id: string | null; monthly_hours_target?: number | null };
export type SalarySchemeTierRow = {
  scheme_id: string;
  from_orders: number;
  to_orders: number | null;
  price_per_order: number;
  tier_type?: TierType;
  incremental_threshold?: number | null;
  incremental_price?: number | null;
};
