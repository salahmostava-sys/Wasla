/**
 * The six letter templates (approach A: templates live in code).
 *
 * Titles and field labels are `t()` keys (UI chrome is bilingual); the letter
 * text itself is Arabic. Each `buildBody` is pure: missing values render as a
 * visible placeholder so gaps are obvious in the preview before printing.
 */

import { formatIsoDateNumeric } from './letterDates';
import type {
  LetterCompanyData,
  LetterEmployeeData,
  LetterFieldValues,
  LetterTemplateDef,
  LetterTemplateKey,
} from '../types/letter.types';

export const LETTER_PLACEHOLDER = '………';
export const DEFAULT_SALUTATION = 'السلام عليكم ورحمة الله وبركاته';

const TO_WHOM_IT_MAY_CONCERN = 'لمن يهمه الأمر';

/** Trimmed value, or the placeholder when empty. */
const v = (value: string | undefined | null): string => value?.trim() || LETTER_PLACEHOLDER;

/** A `yyyy-MM-dd` field as `dd/MM/yyyy`; free text passes through. */
const d = (value: string | undefined | null): string => {
  const raw = value?.trim();
  if (!raw) return LETTER_PLACEHOLDER;
  return formatIsoDateNumeric(raw) || raw;
};

const companyName = (company: LetterCompanyData) => v(company.nameAr);

/** Third person, written by the company: «السيد/ … الجنسية، … ويعمل لدينا بمهنة …». */
const identity = (emp: LetterEmployeeData): string =>
  `السيد/ ${v(emp.name)}، ${v(emp.nationality)} الجنسية، بموجب هوية/إقامة رقم (${v(emp.idNumber)})، ويعمل لدينا بمهنة ${v(emp.jobTitle)}`;

/** First person, an acknowledgement signed by the employee. */
const selfIdentity = (emp: LetterEmployeeData, company: LetterCompanyData): string =>
  `${v(emp.name)}، ${v(emp.nationality)} الجنسية، بموجب هوية/إقامة رقم (${v(emp.idNumber)})، وأعمل لدى ${companyName(company)} بمهنة ${v(emp.jobTitle)}`;

/** The traffic letter names the vehicle only when a plate was given. */
const vehicleClause = (plate: string | undefined): string =>
  plate?.trim() ? '، فيما يخص المركبة ذات اللوحة رقم (' + plate.trim() + ')' : '';

export const LETTER_TEMPLATES: Record<LetterTemplateKey, LetterTemplateDef> = {
  traffic_authorization: {
    key: 'traffic_authorization',
    titleKey: 'letterTemplateTrafficAuthorization',
    defaultSubject: 'تفويض بمراجعة إدارة المرور',
    defaultRecipient: 'سعادة مدير إدارة المرور',
    fields: [
      { key: 'trafficDept', labelKey: 'letterFieldTrafficDept', kind: 'text', required: true },
      { key: 'purpose', labelKey: 'letterFieldPurpose', kind: 'text', required: true },
      { key: 'durationDays', labelKey: 'letterFieldDurationDays', kind: 'number', required: true },
      { key: 'plate', labelKey: 'letterFieldPlate', kind: 'text' },
    ],
    buildBody: (emp, f, company) =>
      [
        `تفوّض ${companyName(company)} بموجب هذا الخطاب ${identity(emp)}، بمراجعة إدارة المرور بمنطقة ${v(f.trafficDept)}، وذلك بغرض ${v(f.purpose)}${vehicleClause(f.plate)}.`,
        `ويسري هذا التفويض لمدة (${v(f.durationDays)}) يوماً من تاريخه، ويحق له إنهاء الإجراءات اللازمة والتوقيع نيابةً عن المؤسسة في حدود الغرض المذكور أعلاه.`,
        'شاكرين لكم حسن تعاونكم.',
      ].join('\n\n'),
  },

  dues_receipt: {
    key: 'dues_receipt',
    titleKey: 'letterTemplateDuesReceipt',
    defaultSubject: 'إقرار استلام مستحقات',
    defaultRecipient: TO_WHOM_IT_MAY_CONCERN,
    fields: [
      { key: 'amount', labelKey: 'letterFieldAmount', kind: 'number', required: true },
      { key: 'description', labelKey: 'letterFieldDuesDescription', kind: 'textarea', required: true },
      { key: 'paymentMethod', labelKey: 'letterFieldPaymentMethod', kind: 'text' },
    ],
    buildBody: (emp, f, company) =>
      [
        `أقر أنا ${selfIdentity(emp, company)}، بأنني استلمت من ${companyName(company)} مبلغاً وقدره (${v(f.amount)}) ريال سعودي، وذلك عن: ${v(f.description)}.`,
        `وقد تم الاستلام عن طريق: ${v(f.paymentMethod)}، وبذلك أبرئ ذمة المؤسسة من المبلغ المذكور أعلاه، ولا يحق لي المطالبة به مستقبلاً.`,
        'وهذا إقرار مني بذلك، والله على ما أقول شهيد.',
        `الاسم: ${v(emp.name)}\nالتوقيع: ....................\nالبصمة: ....................`,
      ].join('\n\n'),
  },

  leave_start: {
    key: 'leave_start',
    titleKey: 'letterTemplateLeaveStart',
    defaultSubject: 'إقرار بدء إجازة',
    defaultRecipient: TO_WHOM_IT_MAY_CONCERN,
    fields: [
      { key: 'leaveStart', labelKey: 'letterFieldLeaveStart', kind: 'date', required: true },
      { key: 'expectedReturn', labelKey: 'letterFieldExpectedReturn', kind: 'date', required: true },
      { key: 'custody', labelKey: 'letterFieldCustodyHandedOver', kind: 'textarea' },
      { key: 'undertakings', labelKey: 'letterFieldUndertakings', kind: 'textarea' },
    ],
    buildBody: (emp, f, company) =>
      [
        `أقر أنا ${selfIdentity(emp, company)}، بأنني بدأت إجازتي اعتباراً من تاريخ ${d(f.leaveStart)}، على أن أعود لمباشرة عملي في موعد أقصاه ${d(f.expectedReturn)}.`,
        `وقد قمت بتسليم العهدة التي بحوزتي إلى المؤسسة، وهي: ${v(f.custody)}.`,
        `وأتعهد بما يلي: ${v(f.undertakings)}، كما أتعهد بالعودة في الموعد المحدد، وفي حال تأخري دون عذر مقبول يحق للمؤسسة اتخاذ ما تراه مناسباً وفق نظام العمل.`,
        `الاسم: ${v(emp.name)}\nالتوقيع: ....................`,
      ].join('\n\n'),
  },

  return_to_work: {
    key: 'return_to_work',
    titleKey: 'letterTemplateReturnToWork',
    defaultSubject: 'مباشرة عمل',
    defaultRecipient: TO_WHOM_IT_MAY_CONCERN,
    fields: [
      { key: 'returnDate', labelKey: 'letterFieldReturnDate', kind: 'date', required: true },
      { key: 'leavePeriod', labelKey: 'letterFieldLeavePeriod', kind: 'text' },
      { key: 'custody', labelKey: 'letterFieldCustodyReceived', kind: 'textarea' },
    ],
    buildBody: (emp, f, company) =>
      [
        `تفيد ${companyName(company)} بأن ${identity(emp)}، قد باشر عمله لدينا بتاريخ ${d(f.returnDate)}، وذلك بعد عودته من الإجازة (${v(f.leavePeriod)}).`,
        `وقد استلم العهدة الخاصة بعمله، وهي: ${v(f.custody)}.`,
        'وقد أُعطي هذا الخطاب بناءً على طلبه دون أدنى مسؤولية على المؤسسة.',
      ].join('\n\n'),
  },

  email_approval: {
    key: 'email_approval',
    titleKey: 'letterTemplateEmailApproval',
    defaultSubject: 'اعتماد بريد إلكتروني',
    defaultRecipient: TO_WHOM_IT_MAY_CONCERN,
    fields: [
      { key: 'email', labelKey: 'letterFieldEmail', kind: 'text', required: true },
      { key: 'purpose', labelKey: 'letterFieldPurpose', kind: 'text' },
    ],
    buildBody: (emp, f, company) =>
      [
        `تشهد ${companyName(company)} بأن ${identity(emp)}، وأن البريد الإلكتروني (${v(f.email)}) هو بريده المعتمد لدى المؤسسة للمراسلات الرسمية.`,
        `وقد أُعطي هذا الخطاب بناءً على طلبه لغرض: ${v(f.purpose)}، دون أدنى مسؤولية على المؤسسة.`,
      ].join('\n\n'),
  },

  blank: {
    key: 'blank',
    titleKey: 'letterTemplateBlank',
    defaultSubject: '',
    defaultRecipient: '',
    fields: [],
    buildBody: () => '',
  },
};

export function buildLetterBody(
  key: LetterTemplateKey,
  employee: LetterEmployeeData,
  fields: LetterFieldValues,
  company: LetterCompanyData,
): string {
  return LETTER_TEMPLATES[key].buildBody(employee, fields, company);
}
