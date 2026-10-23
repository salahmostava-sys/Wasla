/**
 * Arabic number–noun agreement for UI text.
 *
 * Copy is written as «{{count}} مندوب» / «{{count}} أيام» and filled with any
 * number, which produces phrases such as «10 مندوب» or «2 أيام». Arabic picks the
 * noun form from the number: 1 → «مندوب واحد», 2 → «مندوبَين», 3–10 → «مناديب»,
 * 11–99 → «مندوباً», hundreds → «مندوب». The dual uses the form that also reads
 * correctly after a preposition («من مندوبَين», «خلال يومين»). This rewrites those phrases after
 * interpolation so every string gets it without a plural key per message.
 *
 * Only integers written with ASCII digits directly followed by one of the nouns
 * below are touched; a noun used as a unit («طلب/يوم», «12.5 يوم») is left alone.
 */
type NounForms = { one: string; two: string; few: string; many: string; hundred: string };

const RIDER: NounForms = { one: 'مندوب واحد', two: 'مندوبَين', few: 'مناديب', many: 'مندوباً', hundred: 'مندوب' };
const DAY: NounForms = { one: 'يوم واحد', two: 'يومين', few: 'أيام', many: 'يوماً', hundred: 'يوم' };

const HOUR: NounForms = { one: 'ساعة واحدة', two: 'ساعتين', few: 'ساعات', many: 'ساعة', hundred: 'ساعة' };

const NOUNS: Record<string, NounForms> = {
  'ساعة': HOUR,
  'ساعات': HOUR,
  'مندوب': RIDER,
  'مندوباً': RIDER,
  'مناديب': RIDER,
  'يوم': DAY,
  'يوماً': DAY,
  'أيام': DAY,
};

export function arabicCountedNoun(count: number, forms: NounForms): string {
  const n = Math.abs(Math.trunc(count));
  if (n === 1) return forms.one;
  if (n === 2) return forms.two;
  const lastTwo = n % 100;
  if (lastTwo >= 3 && lastTwo <= 10) return `${n} ${forms.few}`;
  if (lastTwo >= 11) return `${n} ${forms.many}`;
  return `${n} ${forms.hundred}`;
}

// (^|non-digit-or-dot) N space noun, closing the phrase: end of text, punctuation,
// or a space followed by something that is not an Arabic word. A following word
// («12 يوم عمل», «5 مندوب نشط») would also need its own agreement, so those are
// left exactly as written.
const COUNTED_NOUN = /(^|[^\d.,٫])(\d+) (مندوباً|مندوب|مناديب|يوماً|يوم|أيام|ساعات|ساعة)(?=$|[^؀-ۿ\s/]|\s+(?:[^؀-ۿ\s]|$))/gu;

export function fixArabicCounts(text: string): string {
  if (!text || !/\d/.test(text)) return text;
  return text.replace(COUNTED_NOUN, (match, prefix: string, digits: string, noun: string) => {
    const forms = NOUNS[noun];
    if (!forms || digits.length > 6) return match;
    return `${prefix}${arabicCountedNoun(Number(digits), forms)}`;
  });
}
