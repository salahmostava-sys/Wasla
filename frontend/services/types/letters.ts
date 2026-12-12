export type LetterTemplateKey =
  | 'traffic_authorization'
  | 'dues_receipt'
  | 'final_settlement'
  | 'waiver_release'
  | 'policy_violation_pledge'
  | 'payment_voucher'
  | 'leave_start'
  | 'return_to_work'
  | 'email_approval'
  | 'absence_warning'
  | 'absconding_report'
  | 'promissory_note'
  | 'blank';

export const LETTER_TEMPLATE_KEYS: readonly LetterTemplateKey[] = [
  'payment_voucher',
  'promissory_note',
  'absence_warning',
  'absconding_report',
  'policy_violation_pledge',
  'return_to_work',
  'traffic_authorization',
  'dues_receipt',
  'final_settlement',
  'waiver_release',
  'leave_start',
  'email_approval',
  'blank',
];

/** Employee data a letter is filled from: the `employees` row, or typed by hand. */
export interface LetterEmployeeData {
  name: string;
  nameEn?: string;
  /** Iqama or national ID number (`employees.national_id`). */
  idNumber?: string;
  nationality?: string;
  jobTitle?: string;
  phone?: string;
  email?: string;
  joinDate?: string;
}

/** Template-specific values, keyed by `LetterFieldDef.key`. */
export type LetterFieldValues = Record<string, string>;

export interface LetterFieldOption {
  /** Arabic wording stored in `fields` and inserted into the letter body. */
  value: string;
  /** `t()` key for the UI dropdown label. */
  labelKey: string;
}

export interface LetterFieldDef {
  key: string;
  /** `t()` key for the field label. */
  labelKey: string;
  kind: 'text' | 'date' | 'number' | 'textarea' | 'select';
  required?: boolean;
  options?: readonly LetterFieldOption[];
  defaultValue?: string;
}

export interface LetterCompanyData {
  nameAr: string;
}

export interface LetterTemplateDef {
  key: LetterTemplateKey;
  /** `t()` key for the template title shown in the UI. */
  titleKey: string;
  /** `t()` key for the one-line description under the title in the template panel. */
  descriptionKey: string;
  /** Arabic subject printed on the letter (editable per letter). */
  defaultSubject: string;
  /** Arabic addressee printed on the letter (editable per letter). */
  defaultRecipient: string;
  /** Opening greeting (editable per letter); the formal greeting when omitted. */
  defaultSalutation?: string;
  /**
   * `false` for a document the employee alone signs (a promissory note): no courtesy
   * closing and no company manager signature/stamp block. Company-signed when omitted.
   */
  companySigned?: boolean;
  fields: LetterFieldDef[];
  buildBody(employee: LetterEmployeeData, fields: LetterFieldValues, company: LetterCompanyData): string;
}

/** Manager and image references frozen into a letter when it is first saved. */
export interface LetterheadSnapshot {
  managerName: string;
  managerTitle: string;
  stampPath: string | null;
  signaturePath: string | null;
}

/** What the printed page shows (besides letterhead and images). */
export interface LetterDocument {
  templateKey?: LetterTemplateKey;
  /** `YYYY/NNNN`, or null before the first save. */
  number: string | null;
  /** ISO `yyyy-MM-dd`. */
  date: string;
  recipient: string;
  salutation: string;
  subject: string;
  body: string;
  cancelled?: boolean;
  /** Prints the courtesy closing and the manager signature block; true when omitted. */
  companySigned?: boolean;
  /** Prints the company stamp image only when stamp approval has been granted. */
  stampApproved?: boolean;
  /** Optional preparer display name printed above the company footer when enabled. */
  preparedByName?: string | null;
}

/** Stamp and signature as `data:` URLs (never remote URLs). */
export interface LetterImages {
  stamp: string | null;
  signature: string | null;
}

export type LetterStatus = 'active' | 'cancelled';

export type LetterStampStatus = 'none' | 'pending' | 'approved' | 'rejected';

export interface LetterApprover {
  id: string;
  name: string;
}
