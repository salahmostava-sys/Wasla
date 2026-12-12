/**
 * The letter templates (approach A: templates live in code).
 *
 * Titles and field labels are `t()` keys (UI chrome is bilingual); the letter
 * text itself is Arabic. Each `buildBody` is pure: missing values render as a
 * visible placeholder so gaps are obvious in the preview before printing.
 */

import { formatIsoDateNumeric } from './letterDates';
import { paymentAmountInWords } from './paymentAmountInWords';
import type {
  LetterCompanyData,
  LetterEmployeeData,
  LetterFieldDef,
  LetterFieldValues,
  LetterTemplateDef,
  LetterTemplateKey,
} from '../types/letter.types';

export const LETTER_PLACEHOLDER = '………';
export const DEFAULT_SALUTATION = 'السلام عليكم ورحمة الله وبركاته';

const TO_WHOM_IT_MAY_CONCERN = 'لمن يهمه الأمر';

const PAYMENT_METHOD_OPTIONS = [
  { value: 'نقداً', labelKey: 'letterPaymentMethodCash' },
  { value: 'بتحويل بنكي', labelKey: 'letterPaymentMethodBankTransfer' },
  { value: 'بشيك', labelKey: 'letterPaymentMethodCheque' },
] as const;

const PAYMENT_METHOD_FIELD: LetterFieldDef = {
  key: 'paymentMethod',
  labelKey: 'letterFieldPaymentMethod',
  kind: 'select',
  options: PAYMENT_METHOD_OPTIONS,
  defaultValue: PAYMENT_METHOD_OPTIONS[0].value,
};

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

/** The traffic and absconding letters name the vehicle only when a plate was given. */
const vehicleClause = (plate: string | undefined): string =>
  plate?.trim() ? '، فيما يخص المركبة ذات اللوحة رقم (' + plate.trim() + ')' : '';

/** A promissory note with no maturity date is payable at sight (Commercial Papers Law, art. 88). */
const dueClause = (dueDate: string | undefined): string =>
  dueDate?.trim() ? `في تاريخ ${d(dueDate)}` : 'لدى الاطلاع';

export const LETTER_TEMPLATES: Record<LetterTemplateKey, LetterTemplateDef> = {
  traffic_authorization: {
    key: 'traffic_authorization',
    titleKey: 'letterTemplateTrafficAuthorization',
    descriptionKey: 'letterTemplateTrafficAuthorizationDescription',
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
    descriptionKey: 'letterTemplateDuesReceiptDescription',
    defaultSubject: 'إقرار استلام مستحقات',
    defaultRecipient: TO_WHOM_IT_MAY_CONCERN,
    fields: [
      { key: 'amount', labelKey: 'letterFieldAmount', kind: 'number', required: true },
      { key: 'description', labelKey: 'letterFieldDuesDescription', kind: 'textarea', required: true },
      PAYMENT_METHOD_FIELD,
    ],
    buildBody: (emp, f, company) =>
      [
        `أقر أنا ${selfIdentity(emp, company)}، بأنني استلمت من ${companyName(company)} مبلغاً وقدره (${v(f.amount)}) ريال سعودي، وذلك عن: ${v(f.description)}.`,
        `وقد تم الاستلام ${v(f.paymentMethod)}، وبذلك أبرئ ذمة المؤسسة من المبلغ المذكور أعلاه، ولا يحق لي المطالبة به مستقبلاً.`,
        'وهذا إقرار مني بذلك، والله على ما أقول شهيد.',
        `الاسم: ${v(emp.name)}\nالتوقيع: ....................\nالبصمة: ....................`,
      ].join('\n\n'),
  },

  final_settlement: {
    key: 'final_settlement',
    titleKey: 'letterTemplateFinalSettlement',
    descriptionKey: 'letterTemplateFinalSettlementDescription',
    defaultSubject: 'مخالصة نهائية وإبراء ذمة',
    defaultRecipient: TO_WHOM_IT_MAY_CONCERN,
    fields: [
      { key: 'lastWorkDay', labelKey: 'letterFieldLastWorkDay', kind: 'date' },
      { key: 'amount', labelKey: 'letterFieldFinalSettlementAmount', kind: 'number' },
      PAYMENT_METHOD_FIELD,
      { key: 'notes', labelKey: 'letterFieldNotes', kind: 'textarea' },
    ],
    buildBody: (emp, f, company) => {
      const amount = f.amount?.trim();
      const amountClause = amount
        ? `، بما في ذلك مبلغ المخالصة النهائية وقدره (${amount}) ريال سعودي وقد تم استلامه ${v(f.paymentMethod)}`
        : '';
      const notes = f.notes?.trim();
      return [
        `أقر أنا ${selfIdentity(emp, company)}، وبكامل أهليتي الشرعية والنظامية، بأنني قد استلمت من ${companyName(company)} جميع مستحقاتي المالية والنظامية كاملةً غير منقوصة عن كامل فترة عملي لديها حتى تاريخ ${d(f.lastWorkDay)}، وتشمل كافة الرواتب والأجور والعمولات والبدلات ومكافأة نهاية الخدمة ورصيد الإجازات وأي مستحقات أو تعويضات أخرى مهما كان نوعها أو مسماها${amountClause}.`,
        `وبموجب هذا الإقرار أُبرئ ذمة ${companyName(company)} إبراءً نهائياً وشاملاً ولا رجعة فيه من أي حق أو مطالبة مالية أو عمالية أو تعويضية، وأقرّ بأنه لم يعد لي في ذمة الشركة أي مستحقات أخرى حاضرة أو مستقبلة، ولا يحق لي المطالبة بأي مبالغ إضافية أمام أي جهة إدارية أو قضائية.`,
        ...(notes ? [`ملاحظات إضافية: ${notes}.`] : []),
        'وهذا إقرار ومخالصة نهائية مني بذلك عن طواعية ورضا تام، والله على ما أقول شهيد.',
        `الاسم: ${v(emp.name)}\nرقم الهوية/الإقامة: ${v(emp.idNumber)}\nالتوقيع: ....................\nالبصمة: ....................`,
      ].join('\n\n');
    },
  },

  waiver_release: {
    key: 'waiver_release',
    titleKey: 'letterTemplateWaiverRelease',
    descriptionKey: 'letterTemplateWaiverReleaseDescription',
    defaultSubject: 'إقرار تنازل وإبراء ذمة',
    defaultRecipient: '',
    defaultSalutation: '',
    companySigned: false,
    fields: [
      {
        key: 'waiverReason',
        labelKey: 'letterFieldWaiverReason',
        kind: 'textarea',
        defaultValue:
          'يأتي هذا التنازل تعويضاً وإبراءً للذمة وتسويةً ودية شاملة مقابل الأخطاء الصادرة مني تجاه الشركة، والتي تسببت في أضرار مادية ومعنوية.',
      },
    ],
    buildBody: (emp, f, company) =>
      [
        `• الاسم: ${v(emp.name)}\n• رقم الهوية / الإقامة: ${v(emp.idNumber)}\n• الجنسية: ${v(emp.nationality)}`,
        `موضوع التنازل:\nبموجب هذه الوثيقة، وبمحض إرادتي الحرة المعتبرة شرعاً وقانوناً، أعلن تنازلي النهائي والقطعي وغير القابل للرجوع عنه عن كافة حقوقي (المالية، والقانونية، والمدنية) تجاه ${companyName(company)}.`,
        `أسباب التنازل:\n${v(f.waiverReason)}`,
        [
          'بنود الإقرار:',
          '1. إبراء الذمة: يُعد هذا الإقرار إبراءً كاملاً ونهائياً لذمة الشركة من أي مطالبات حالية أو مستقبلية تتعلق بالعلاقة بيننا حتى تاريخه.',
          '2. عدم الملاحقة: أتعهد بعدم رفع أي دعوى قضائية أو مطالبة حقوقية أمام أي جهة رسمية أو قضائية بخصوص الحقوق المتنازل عنها.',
          '3. يسري هذا التنازل من تاريخ توقيعه، ويُعد ملزماً لي ولخلفي العام والخاص.',
        ].join('\n'),
        `المقر بما فيه: ${v(emp.name)}\nالتوقيع: ....................\nالبصمة: ....................`,
      ].join('\n\n'),
  },

  policy_violation_pledge: {
    key: 'policy_violation_pledge',
    titleKey: 'letterTemplatePolicyViolationPledge',
    descriptionKey: 'letterTemplatePolicyViolationPledgeDescription',
    defaultSubject: 'تعهد وإقرار بمخالفة أنظمة العمل',
    defaultRecipient: '',
    defaultSalutation: '',
    companySigned: false,
    fields: [
      { key: 'email', labelKey: 'letterFieldEmail', kind: 'text' },
      {
        key: 'violationDetails',
        labelKey: 'letterFieldViolationDetails',
        kind: 'textarea',
        defaultValue: 'عدم المحافظة على ممتلكات الشركة',
      },
    ],
    buildBody: (emp, f, company) =>
      [
        `الاسم: ${v(emp.name)}\nالبريد الإلكتروني: ${v(f.email)}\nالجنسية: ${v(emp.nationality)}\nرقم الهوية / الإقامة: ${v(emp.idNumber)}\nالمهنة: ${v(emp.jobTitle)}\nأعمل لدى: ${companyName(company)}`,
        `أعتذر أنا: ${v(emp.name)} عن ما صدر مني من أفعال أو أقوال في حق الشركة، وعلى علم بما صدر مني في ${v(f.violationDetails)}.`,
        [
          'أقرّ وأتعهد بالآتي:',
          '1. الالتزام بكافة بنود عقد العمل الموقّع مع المنشأة وبما نص عليه نظام العمل السعودي.',
          '2. المحافظة على أوقات العمل الرسمية وعدم التأخر أو الانصراف إلا بإذن خطي مسبق.',
          '3. الإقرار بأن الانقطاع عن العمل لمدة (15) يوماً متصلة أو (30) يوماً متقطعة خلال السنة العقدية دون عذر شرعي يمنح صاحب العمل الحق في إنهاء التعاقد ورفع بلاغ «انقطاع عن عمل» عبر المنصات الرسمية.',
          '4. أتحمل كافة المسؤولية القانونية والمادية في حال تركي للعمل دون إتمام فترة الإشعار المتفق عليها في العقد.',
          '5. الإقرار بأن كافة مراسلات المنشأة عبر (البريد الإلكتروني / الواتساب / العنوان الوطني) تُعد وسيلة تبليغ رسمية ومعتمدة.',
        ].join('\n'),
        `الاسم: ${v(emp.name)}\nالتوقيع: ....................\nالبصمة: ....................`,
      ].join('\n\n'),
  },

  payment_voucher: {
    key: 'payment_voucher',
    titleKey: 'letterTemplatePaymentVoucher',
    descriptionKey: 'letterTemplatePaymentVoucherDescription',
    defaultSubject: 'سند صرف',
    defaultRecipient: '',
    defaultSalutation: '',
    fields: [
      { key: 'payee', labelKey: 'letterVoucherPayee', kind: 'text', required: true },
      { key: 'payeeId', labelKey: 'letterVoucherPayeeId', kind: 'text' },
      { key: 'amount', labelKey: 'letterFieldAmount', kind: 'number', required: true },
      { key: 'purpose', labelKey: 'letterVoucherPurpose', kind: 'text', required: true },
      PAYMENT_METHOD_FIELD,
    ],
    buildBody: (_employee, fields) => [
      `اسم المستلم: ${v(fields.payee)}`,
      `رقم الإقامة / الهوية: ${v(fields.payeeId)}`,
      `المبلغ: ${v(fields.amount)} ريال سعودي`,
      `مبلغ وقدره: ${v(paymentAmountInWords(fields.amount))}`,
      `طريقة الاستلام: ${v(fields.paymentMethod)}`,
      `سبب الصرف: ${v(fields.purpose)}`,
    ].join('\n\n'),
  },

  leave_start: {
    key: 'leave_start',
    titleKey: 'letterTemplateLeaveStart',
    descriptionKey: 'letterTemplateLeaveStartDescription',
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
    descriptionKey: 'letterTemplateReturnToWorkDescription',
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
    descriptionKey: 'letterTemplateEmailApprovalDescription',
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

  absence_warning: {
    key: 'absence_warning',
    titleKey: 'letterTemplateAbsenceWarning',
    descriptionKey: 'letterTemplateAbsenceWarningDescription',
    defaultSubject: 'إنذار انقطاع عن العمل',
    defaultRecipient: 'إلى الموظف المذكور أدناه',
    fields: [
      { key: 'absenceStart', labelKey: 'letterFieldAbsenceStart', kind: 'date', required: true },
      { key: 'absenceDays', labelKey: 'letterFieldAbsenceDays', kind: 'number', required: true },
      { key: 'returnDeadline', labelKey: 'letterFieldReturnDeadline', kind: 'date', required: true },
    ],
    buildBody: (emp, f, company) =>
      [
        `تُنذر ${companyName(company)} ${identity(emp)}، بأنه قد انقطع عن العمل دون عذر مشروع اعتباراً من تاريخ ${d(f.absenceStart)}، ولمدة (${v(f.absenceDays)}) يوماً حتى تاريخ هذا الخطاب.`,
        `وعليه، يُطلب منه العودة لمباشرة عمله وتقديم ما يبرر غيابه في موعد أقصاه ${d(f.returnDeadline)}، وفي حال عدم عودته خلال المهلة المحددة ستتخذ المؤسسة الإجراءات النظامية بحقه وفقاً لأحكام المادة (الثمانين) من نظام العمل.`,
        'ويُعد هذا الخطاب إنذاراً كتابياً رسمياً له.',
        `اسم الموظف: ${v(emp.name)}\nالتوقيع بالاستلام: ....................\nتاريخ الاستلام: ....................`,
      ].join('\n\n'),
  },

  absconding_report: {
    key: 'absconding_report',
    titleKey: 'letterTemplateAbscondingReport',
    descriptionKey: 'letterTemplateAbscondingReportDescription',
    defaultSubject: 'بلاغ تغيب عن العمل (هروب مندوب)',
    defaultRecipient: 'سعادة مدير إدارة الجوازات',
    fields: [
      { key: 'lastWorkDay', labelKey: 'letterFieldLastWorkDay', kind: 'date', required: true },
      { key: 'city', labelKey: 'letterFieldCity', kind: 'text', required: true },
      // Not `custody`: that key is prefilled with the plate, which `plate` already prints.
      { key: 'unreturnedItems', labelKey: 'letterFieldCustodyNotReturned', kind: 'textarea' },
      { key: 'plate', labelKey: 'letterFieldPlate', kind: 'text' },
    ],
    buildBody: (emp, f, company) =>
      [
        `تفيد ${companyName(company)} بأن ${identity(emp)}، قد تغيب عن العمل وانقطع عن التواصل مع المؤسسة منذ تاريخ ${d(f.lastWorkDay)} بمدينة ${v(f.city)}، وقد استنفدت المؤسسة جميع وسائل التواصل معه دون جدوى، ولا يُعرف مكان وجوده حالياً.`,
        `وبحوزته عهدة تخص المؤسسة لم يقم بتسليمها، وهي: ${v(f.unreturnedItems)}${vehicleClause(f.plate)}.`,
        'وعليه، نأمل من سعادتكم اتخاذ ما يلزم نظاماً، مع إخلاء مسؤولية المؤسسة عن أي تصرفات تصدر منه اعتباراً من التاريخ المذكور.',
        'شاكرين لكم حسن تعاونكم.',
      ].join('\n\n'),
  },

  // The mandatory particulars of a promissory note under the Saudi Commercial
  // Papers Law (art. 87): the words «سند لأمر», an unconditional promise to pay a
  // fixed sum, maturity, place of payment, payee, date and place of issue, and
  // the maker's signature. The issue date is the letter date printed above.
  promissory_note: {
    key: 'promissory_note',
    titleKey: 'letterTemplatePromissoryNote',
    descriptionKey: 'letterTemplatePromissoryNoteDescription',
    defaultSubject: 'سند لأمر',
    defaultRecipient: '',
    defaultSalutation: '',
    // Signed by the employee (the maker); the company is the payee and does not sign.
    companySigned: false,
    fields: [
      { key: 'amount', labelKey: 'letterFieldAmount', kind: 'number', required: true },
      { key: 'amountWords', labelKey: 'letterFieldAmountWords', kind: 'text', required: true },
      { key: 'dueDate', labelKey: 'letterFieldDueDate', kind: 'date' },
      { key: 'paymentPlace', labelKey: 'letterFieldPaymentPlace', kind: 'text', required: true },
      { key: 'issuePlace', labelKey: 'letterFieldIssuePlace', kind: 'text', required: true },
      { key: 'reason', labelKey: 'letterFieldNoteReason', kind: 'textarea' },
    ],
    buildBody: (emp, f, company) =>
      [
        `المبلغ: (${v(f.amount)}) ريال سعودي\nفقط ${v(f.amountWords)} ريال سعودي لا غير`,
        `أتعهد أنا الموقّع أدناه ${selfIdentity(emp, company)}، بأن أدفع بموجب هذا السند لأمر ${companyName(company)} مبلغاً وقدره (${v(f.amount)}) ريال سعودي، (فقط ${v(f.amountWords)} ريال سعودي لا غير)، تعهداً غير معلق على أي شرط، وذلك ${dueClause(f.dueDate)} في مدينة ${v(f.paymentPlace)}.`,
        `والقيمة وصلتني، وذلك مقابل: ${v(f.reason)}.`,
        'ويحق لحامل هذا السند المطالبة بقيمته عند حلول ميعاد استحقاقه، ويُعفى حامله من عمل الاحتجاج (البروتستو) لعدم الوفاء.',
        `حُرر هذا السند في مدينة ${v(f.issuePlace)} بالتاريخ المبيّن أعلاه.`,
        `المحرر (المدين): ${v(emp.name)}\nرقم الهوية/الإقامة: ${v(emp.idNumber)}\nرقم الجوال: ${v(emp.phone)}\nالتوقيع: ....................\nالبصمة: ....................`,
      ].join('\n\n'),
  },

  blank: {
    key: 'blank',
    titleKey: 'letterTemplateBlank',
    descriptionKey: 'letterTemplateBlankDescription',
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
