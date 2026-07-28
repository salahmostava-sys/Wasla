import type { ReactNode } from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { CalendarDate } from '@internationalized/date';
import { DatePicker, NumberInput } from '@heroui/react';
import { HeroUiRootProvider } from './HeroUiProvider';
import { LanguageProvider } from './LanguageContext';

/**
 * A HeroUI component only works if the whole chain is wired: the react-aria
 * locale, framer-motion, and the provider being under a router. DatePicker is
 * the strictest case in the additive set — it needs `createCalendar` and the
 * locale's numbering system — so if it renders, the cheaper components will.
 */
const renderInApp = (ui: ReactNode) =>
  render(
    <MemoryRouter>
      <LanguageProvider>
        <HeroUiRootProvider>{ui}</HeroUiRootProvider>
      </LanguageProvider>
    </MemoryRouter>,
  );

// A fixed date, so the assertions below are about exact rendered output rather
// than about placeholder text that happens to contain no Arabic digits.
const FIXED_DATE = new CalendarDate(2026, 7, 28);

const segmentTexts = () =>
  screen.getAllByRole('spinbutton').map((segment) => segment.textContent ?? '');

describe('HeroUiRootProvider', () => {
  it('renders a HeroUI DatePicker without a provider or locale error', () => {
    renderInApp(<DatePicker label="تاريخ السلفة" />);

    expect(screen.getByText('تاريخ السلفة')).toBeInTheDocument();
    // react-aria splits a date field into labelled spinbutton segments.
    expect(screen.getAllByRole('spinbutton').length).toBeGreaterThan(0);
  });

  it('renders a fixed date as ASCII 0-9 digits in day/month/year order', () => {
    renderInApp(<DatePicker label="التاريخ" defaultValue={FIXED_DATE} />);

    // This equality IS the 0-9 proof — no separate digit-range assertion adds
    // anything, because Arabic-Indic output would read ٢٨ / ٠٧ / ٢٠٢٦ and an
    // Islamic calendar would give a different date entirely (1447-ish). So one
    // comparison pins locale, calendar and numbering system at once.
    expect(segmentTexts()).toEqual(['28', '07', '2026']);
  });

  it('still applies the Arabic locale — Latin digits are not a fallback to English', () => {
    renderInApp(<DatePicker label="التاريخ" defaultValue={FIXED_DATE} />);

    // Kept separate on purpose: the assertion above would also pass if the
    // locale silently fell back to en-US, since that renders Latin digits too.
    // The segment labels come from react-aria's own localisation, so Arabic here
    // proves the locale took effect and the digits are the explicit `-nu-latn`
    // choice rather than an accident.
    const labels = screen
      .getAllByRole('spinbutton')
      .map((segment) => segment.getAttribute('aria-label') ?? '');

    expect(labels.join(' ')).toMatch(/[؀-ۿ]/);
  });

  it('applies the app direction so HeroUI agrees with the RTL layout', () => {
    renderInApp(<DatePicker label="التاريخ" defaultValue={FIXED_DATE} />);

    expect(document.documentElement.dir).toBe('rtl');
  });
});

/**
 * The behavioural half of the foreground-ramp fix.
 *
 * tailwind.heroui.test.ts proves the `--heroui-foreground-*` variables are
 * emitted and that `text-foreground-400/500` resolve to declared variables. That
 * is the stylesheet side. This is the component side: it proves real components
 * genuinely render those class names, so the variables are not a theoretical
 * requirement. Together they close the loop component → class → variable.
 *
 * Asserted as a set membership rather than an exact list, so HeroUI adding or
 * dropping one internal shade does not fail the suite — what matters is that the
 * shades in use are ones the bridge defines.
 */
const SHADES_DEFINED_BY_THE_BRIDGE = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900];

const renderedForegroundShades = (container: HTMLElement) => {
  const shades = new Set<number>();

  for (const element of container.querySelectorAll('*')) {
    for (const className of element.className.toString().split(/\s+/)) {
      const match = /foreground-(\d{2,3})/.exec(className);
      if (match) shades.add(Number(match[1]));
    }
  }

  return [...shades].sort((first, second) => first - second);
};

describe('components that depend on the foreground ramp', () => {
  it('renders foreground shade classes that the bridge defines', () => {
    const { container } = renderInApp(
      <>
        <DatePicker label="تاريخ السلفة" description="اختر التاريخ" />
        <NumberInput label="المبلغ" />
      </>,
    );

    const shades = renderedForegroundShades(container);

    // If HeroUI ever stops using the ramp this becomes empty, and the tests that
    // guarantee the ramp would then be guarding nothing — so fail here instead.
    expect(shades.length).toBeGreaterThan(0);
    expect(shades.filter((shade) => !SHADES_DEFINED_BY_THE_BRIDGE.includes(shade))).toEqual([]);
  });

  it('uses foreground-500 for placeholder text specifically', () => {
    const { container } = renderInApp(<DatePicker label="التاريخ" />);

    // The placeholder segments are exactly what regressed: with the ramp missing
    // this class resolved to an undefined variable and the "dd/mm/yyyy" hint
    // rendered at full body-text strength.
    const usesPlaceholderShade = [...container.querySelectorAll('*')].some((element) =>
      element.className.toString().includes('placeholder=true]:text-foreground-500'),
    );

    expect(usesPlaceholderShade).toBe(true);
  });
});
