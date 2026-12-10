import { normalizeArabicDigits } from '@shared/lib/formatters';

const ONES = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة'];
const TEENS = ['عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
const TENS = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
const HUNDREDS = ['', 'مائة', 'مائتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة'];
const SCALES = [
  ['ألف', 'ألفان', 'آلاف'],
  ['مليون', 'مليونان', 'ملايين'],
  ['مليار', 'ملياران', 'مليارات'],
];

function underThousand(value: number, feminine: boolean): string {
  const rest = value % 100;
  const digit = rest % 10;
  const ones = feminine
    ? ['', 'واحدة', 'اثنتان', 'ثلاث', 'أربع', 'خمس', 'ست', 'سبع', 'ثمان', 'تسع']
    : ONES;
  let subHundred = '';
  if (rest > 0 && rest < 10) subHundred = ones[digit];
  else if (rest >= 10 && rest < 20) {
    subHundred = feminine
      ? ['عشر', 'إحدى عشرة', 'اثنتا عشرة'][digit] ?? (ones[digit] + ' عشرة')
      : TEENS[digit];
  } else if (rest >= 20) {
    subHundred = [ones[digit], TENS[Math.floor(rest / 10)]].filter(Boolean).join(' و');
  }
  return [HUNDREDS[Math.floor(value / 100)], subHundred].filter(Boolean).join(' و');
}

function wholeWords(value: number, feminine: boolean): string {
  const groups: string[] = [];
  const last = value % 1000;
  if (last) groups.push(underThousand(last, feminine));
  let remaining = Math.floor(value / 1000);
  for (const [singular, dual, plural] of SCALES) {
    const group = remaining % 1000;
    if (group === 1) groups.unshift(singular);
    else if (group === 2) groups.unshift(dual);
    else if (group > 0) groups.unshift(underThousand(group, false) + ' ' + (group <= 10 ? plural : singular));
    remaining = Math.floor(remaining / 1000);
  }
  return groups.join(' و');
}

function currencyWords(value: number, singular: string, dual: string, plural: string, feminine = false): string {
  if (value === 1) return singular + ' ' + (feminine ? 'واحدة' : 'واحد');
  if (value === 2) return dual;
  const ending = value % 100;
  return wholeWords(value, feminine) + ' ' + (ending >= 3 && ending <= 10 ? plural : singular);
}

export function paymentAmountInWords(amount: string | undefined): string {
  const normalized = normalizeArabicDigits(amount?.trim() ?? '').replace('٫', '.');
  const match = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(normalized);
  if (!match) return '';
  const riyals = Number(match[1]);
  const halalas = Number((match[2] ?? '').padEnd(2, '0'));
  const parts = [];
  if (riyals) parts.push(currencyWords(riyals, 'ريال', 'ريالان', 'ريالات'));
  if (halalas) parts.push(currencyWords(halalas, 'هللة', 'هللتان', 'هللات', true));
  return parts.length ? parts.join(' و') + ' فقط لا غير' : '';
}
