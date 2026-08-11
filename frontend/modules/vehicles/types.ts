export type VehicleStatus = 'active' | 'maintenance' | 'breakdown' | 'rental' | 'ended' | 'inactive';

export type Vehicle = {
  id: string;
  plate_number: string;
  plate_number_en?: string | null;
  type: 'motorcycle' | 'car';
  brand: string | null;
  model: string | null;
  year: number | null;
  status: VehicleStatus;
  has_fuel_chip: boolean;
  insurance_expiry: string | null;
  registration_expiry: string | null;
  authorization_expiry: string | null;
  chassis_number?: string | null;
  serial_number?: string | null;
  notes: string | null;
  current_rider?: string | null;
  rental_start_date?: string | null;
  rental_monthly_amount?: number | null;
  rental_lessor_name?: string | null;
};

export const statusLabels: Record<VehicleStatus, string> = {
  active: 'متاح',
  breakdown: 'عاطل',
  maintenance: 'صيانة',
  ended: 'تشليح',
  rental: 'إيجار',
  inactive: 'غير نشط',
};

export const typeLabels: Record<Vehicle['type'], string> = {
  motorcycle: 'دباب',
  car: 'سيارة',
};

export const ALL_STATUSES: VehicleStatus[] = ['active', 'breakdown', 'maintenance', 'ended', 'rental'];
