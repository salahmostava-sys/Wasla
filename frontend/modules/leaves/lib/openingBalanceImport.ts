/**
 * تحليل ملف الأرصدة الافتتاحية.
 *
 * الرصيد الافتتاحي يُدخل مرة واحدة عند بدء استخدام النظام ليغطي سنوات الخدمة
 * السابقة له. الدفتر يمنع أكثر من رصيد افتتاحي واحد لكل موظف بفهرس فريد، فأي
 * خطأ هنا يُرفض على مستوى قاعدة البيانات — لكن رفض الدفعة كاملة بخطأ مبهم
 * أسوأ بكثير من بيان واضح بما يجب تصحيحه، ولذلك يُفحص الملف هنا أولاً.
 */

import type { LeaveTranslator } from '@modules/leaves/types/leave.types';
import { leaveText } from './leaveMessages';

export type ParsedOpeningBalanceRow = {
  name: string;
  days: number;
  /** رقم الصف في الملف كما يراه المستخدم في Excel — للإشارة إليه في الأخطاء. */
  row: number;
};

export type ParsedOpeningBalances = {
  rows: ParsedOpeningBalanceRow[];
  errors: string[];
};

export const OPENING_BALANCE_HEADERS = ['اسم الموظف', 'الرصيد الافتتاحي (يوم)'];

/**
 * حد أعلى للمعقولية. 400 يوم تعادل نحو 13 سنة تراكم بلا أي إجازة مأخوذة —
 * الوصول إليه يعني خانة عشرية في غير موضعها أو عموداً خاطئاً، لا رصيداً حقيقياً.
 */
const MAX_PLAUSIBLE_DAYS = 400;

const NAME_HEADERS = new Set([
  'اسم الموظف', 'اسم المندوب', 'الموظف', 'المندوب', 'الاسم', 'اسم', 'name', 'employee', 'employee name',
]);

const DAYS_HEADERS = new Set([
  'الرصيد الافتتاحي (يوم)', 'الرصيد الافتتاحي', 'الرصيد', 'رصيد الإجازات',
  'الأيام', 'أيام', 'عدد الأيام', 'balance', 'days', 'opening balance', 'opening balance (days)',
]);

function cleanCell(value: unknown): string {
  return String(value ?? '').trim().normalize('NFKC').replace(/\s+/g, ' ');
}

type HeaderLocation = { headerRowIdx: number; nameColIdx: number; daysColIdx: number };

/**
 * يبحث عن صف العناوين في أول عشرة صفوف بدل افتراض أنه الأول — ملفات الإدارة
 * تبدأ عادةً بعنوان أو شعار أو سطر فارغ، وافتراض الصف الأول يجعل الملف يُرفض
 * كاملاً بينما بياناته سليمة.
 */
function locateHeaders(matrix: unknown[][]): HeaderLocation | null {
  const scanLimit = Math.min(matrix.length, 10);
  for (let r = 0; r < scanLimit; r++) {
    const row = matrix[r];
    if (!Array.isArray(row)) continue;

    let nameColIdx = -1;
    let daysColIdx = -1;
    row.forEach((cell, idx) => {
      const header = cleanCell(cell).toLowerCase();
      if (nameColIdx === -1 && NAME_HEADERS.has(header)) nameColIdx = idx;
      else if (daysColIdx === -1 && DAYS_HEADERS.has(header)) daysColIdx = idx;
    });

    if (nameColIdx !== -1 && daysColIdx !== -1) {
      return { headerRowIdx: r, nameColIdx, daysColIdx };
    }
  }
  return null;
}

function readDaysCell(raw: unknown, rowNumber: number, errors: string[], translate?: LeaveTranslator): number | null {
  const text = cleanCell(raw);
  if (text === '') {
    errors.push(leaveText(translate, 'leaveImportEmptyBalance', `صف ${rowNumber}: الرصيد فارغ`, { row: rowNumber }));
    return null;
  }
  const value = Number(text);
  if (Number.isNaN(value)) {
    errors.push(leaveText(translate, 'leaveImportNonNumeric', `صف ${rowNumber}: قيمة غير رقمية "${text}"`, { row: rowNumber, value: text }));
    return null;
  }
  if (Math.abs(value) > MAX_PLAUSIBLE_DAYS) {
    errors.push(
      leaveText(translate, 'leaveImportOutOfRange', `صف ${rowNumber}: الرصيد ${value} يوماً يتجاوز الحد المعقول (${MAX_PLAUSIBLE_DAYS}) — راجع الخانة`, { row: rowNumber, value, max: MAX_PLAUSIBLE_DAYS }),
    );
    return null;
  }
  return value;
}

/**
 * يحلّل مصفوفة الملف إلى صفوف صالحة وقائمة أخطاء.
 *
 * الرصيد السالب مقبول عمداً: موظف أخذ إجازة سلفاً قبل دخول النظام رصيده فعلاً
 * سالب، وتصفيره هنا يمحو ديناً حقيقياً على الشركة أو عليه.
 */
export function parseOpeningBalanceMatrix(matrix: unknown[][], translate?: LeaveTranslator): ParsedOpeningBalances {
  if (!matrix || matrix.length < 2) {
    return { rows: [], errors: [leaveText(translate, 'leaveImportEmptyFile', 'الملف فارغ أو لا يحتوي على صف بيانات واحد على الأقل')] };
  }

  const location = locateHeaders(matrix);
  if (!location) {
    return {
      rows: [],
      errors: [
        leaveText(translate, 'leaveImportMissingColumns', `تعذّر التعرف على الأعمدة. يجب أن يحتوي الملف على عمودي "${OPENING_BALANCE_HEADERS[0]}" و"${OPENING_BALANCE_HEADERS[1]}"`),
      ],
    };
  }

  const { headerRowIdx, nameColIdx, daysColIdx } = location;
  const errors: string[] = [];
  const rows: ParsedOpeningBalanceRow[] = [];
  const seenNames = new Map<string, number>();

  matrix.slice(headerRowIdx + 1).forEach((rawRow, idx) => {
    const line = Array.isArray(rawRow) ? rawRow : [];
    const name = cleanCell(line[nameColIdx]);
    const rowNumber = headerRowIdx + idx + 2;

    if (!name) return;

    // الاسم المكرر ينتج رصيدين افتتاحيين لموظف واحد، والفهرس الفريد في الدفتر
    // يرفض الدفعة كاملة. الإمساك به هنا يوضّح أي صف يجب حذفه.
    const firstSeenAt = seenNames.get(name);
    if (firstSeenAt !== undefined) {
      errors.push(leaveText(translate, 'leaveImportDuplicateName', `صف ${rowNumber}: الاسم "${name}" مكرر — ورد سابقاً في صف ${firstSeenAt}`, { row: rowNumber, name, first: firstSeenAt }));
      return;
    }

    const days = readDaysCell(line[daysColIdx], rowNumber, errors, translate);
    if (days === null) return;

    seenNames.set(name, rowNumber);
    rows.push({ name, days, row: rowNumber });
  });

  reportMissingOpeningRows(rows, errors, translate);

  return { rows, errors };
}

function reportMissingOpeningRows(rows: ParsedOpeningBalanceRow[], errors: string[], translate?: LeaveTranslator) {
  if (rows.length === 0 && errors.length === 0) {
    errors.push(leaveText(translate, 'leaveImportNoNames', 'لا توجد صفوف تحتوي على أسماء موظفين'));
  }
}

/** صفوف قالب الاستيراد: العناوين ثم اسم كل موظف بخانة رصيد فارغة. */
export function buildOpeningBalanceTemplateRows(
  employees: { name: string }[],
  translate?: LeaveTranslator,
): Array<Array<string | number>> {
  const headers = translate
    ? [translate('leaveImportEmployeeHeader'), translate('leaveImportDaysHeader')]
    : OPENING_BALANCE_HEADERS;
  return [headers, ...employees.map((employee) => [employee.name, ''])];
}
