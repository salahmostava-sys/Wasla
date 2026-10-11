import { describe, expect, it } from 'vitest';
import i18n from '@app/i18n';
import { buildOpeningBalanceTemplateRows, parseOpeningBalanceMatrix } from './openingBalanceImport';

describe('opening balances retain their meaning across file languages', () => {
  it.each(['ar', 'en'] as const)('imports the %s template with negative and fractional balances intact', (language) => {
    const translate = i18n.getFixedT(language);
    const template = buildOpeningBalanceTemplateRows([{ name: 'Sam' }, { name: 'Lee' }], translate);
    template[1][1] = -2.5;
    template[2][1] = 21.75;

    expect(parseOpeningBalanceMatrix(template, translate)).toEqual({
      rows: [{ name: 'Sam', days: -2.5, row: 2 }, { name: 'Lee', days: 21.75, row: 3 }], errors: [],
    });
  });

  it('reports invalid and duplicate English rows while retaining only valid balances', () => {
    const parsed = parseOpeningBalanceMatrix([
      ['Employee name', 'Opening balance (days)'],
      ['Sam', -3.5], ['Sam', 12], ['Lee', 'bad'], ['Pat', 401], ['Jo', ''],
    ], i18n.getFixedT('en'));

    expect(parsed.rows).toEqual([{ name: 'Sam', days: -3.5, row: 2 }]);
    expect(parsed.errors).toHaveLength(4);
    expect(parsed.errors.join(' ')).toMatch(/Row 3: duplicate name "Sam"/);
    expect(parsed.errors.join(' ')).toMatch(/Row 4: non-numeric value/);
    expect(parsed.errors.join(' ')).toMatch(/Row 5: balance 401/);
    expect(parsed.errors.join(' ')).toMatch(/Row 6: balance is empty/);
    expect(parsed.errors.join(' ')).not.toMatch(/[\u0600-\u06ff]/u);
  });
});
