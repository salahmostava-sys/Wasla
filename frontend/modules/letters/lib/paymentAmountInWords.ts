import { normalizeArabicDigits } from '@shared/lib/formatters';

type GrammaticalGender = 'masculine' | 'feminine';

interface CurrencyUnit {
  singular: string;
  dual: string;
  plural: string;
  gender: GrammaticalGender;
}

const RIYAL_UNIT: CurrencyUnit = { singular: 'ريال', dual: 'ريالان', plural: 'ريالات', gender: 'masculine' };
const HALALA_UNIT: CurrencyUnit = { singular: 'هللة', dual: 'هللتان', plural: 'هللات', gender: 'feminine' };

const MASCULINE_ONES = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة'];
const FEMININE_ONES = ['', 'واحدة', 'اثنتان', 'ثلاث', 'أربع', 'خمس', 'ست', 'سبع', 'ثماني', 'تسع'];
const MASCULINE_TEENS = ['عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
const FEMININE_TEENS_SPECIAL = ['عشر', 'إحدى عشرة', 'اثنتا عشرة'];
const TENS = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
const HUNDREDS = ['', 'مائة', 'مائتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة'];
const SCALES = [
  ['ألف', 'ألفان', 'آلاف'],
  ['مليون', 'مليونان', 'ملايين'],
  ['مليار', 'ملياران', 'مليارات'],
] as const;

function subHundredWords(rest: number, gender: GrammaticalGender): string {
  const digit = rest % 10;
  const ones = gender === 'feminine' ? FEMININE_ONES : MASCULINE_ONES;
  if (rest > 0 && rest < 10) return ones[digit];
  if (rest >= 10 && rest < 20) {
    return gender === 'feminine'
      ? FEMININE_TEENS_SPECIAL[digit] ?? `${FEMININE_ONES[digit]} عشرة`
      : MASCULINE_TEENS[digit];
  }
  if (rest >= 20) {
    const unitWord = gender === 'feminine' && digit === 1 ? 'إحدى' : ones[digit];
    return [unitWord, TENS[Math.floor(rest / 10)]].filter(Boolean).join(' و');
  }
  return '';
}

function underThousand(value: number, gender: GrammaticalGender): string {
  return [HUNDREDS[Math.floor(value / 100)], subHundredWords(value % 100, gender)].filter(Boolean).join(' و');
}

function wholeWords(value: number, gender: GrammaticalGender): string {
  const groups: string[] = [];
  const last = value % 1000;
  if (last) groups.push(underThousand(last, gender));
  let remaining = Math.floor(value / 1000);
  for (const [singular, dual, plural] of SCALES) {
    const group = remaining % 1000;
    if (group === 1) groups.unshift(singular);
    else if (group === 2) groups.unshift(dual);
    else if (group > 0) {
      const ending = group % 100;
      const scaleName = ending >= 3 && ending <= 10 ? plural : singular;
      groups.unshift(`${underThousand(group, 'masculine')} ${scaleName}`);
    }
    remaining = Math.floor(remaining / 1000);
  }
  return groups.join(' و');
}

function currencyWords(value: number, unit: CurrencyUnit): string {
  if (value === 1) return `${unit.singular} ${unit.gender === 'feminine' ? 'واحدة' : 'واحد'}`;
  if (value === 2) return unit.dual;
  const ending = value % 100;
  const noun = ending >= 3 && ending <= 10 ? unit.plural : unit.singular;
  return `${wholeWords(value, unit.gender)} ${noun}`;
}

export function paymentAmountInWords(amount: string | undefined): string {
  const normalized = normalizeArabicDigits(amount?.trim() ?? '').replace('٫', '.');
  const match = /^(?:(\d{1,12})(?:\.(\d{1,2}))?|\.(\d{1,2}))$/.exec(normalized);
  if (!match) return '';
  const riyals = Number(match[1] ?? '0');
  const fraction = match[2] ?? match[3] ?? '';
  const halalas = Number(fraction.padEnd(2, '0'));
  const parts: string[] = [];
  if (riyals) parts.push(currencyWords(riyals, RIYAL_UNIT));
  if (halalas) parts.push(currencyWords(halalas, HALALA_UNIT));
  return parts.length ? `${parts.join(' و')} فقط لا غير` : '';
}
