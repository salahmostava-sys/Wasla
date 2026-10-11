import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import { NameMappingDialog } from '@modules/orders/components/NameMappingDialog';

const unmatched = [{ name: 'Sam R', bestSimilarity: 70, reason: 'low-confidence' as const,
  rowIndexes: [2, 4], suggestions: [{ id: 'original-employee-id', name: 'Sam Rider', similarity: 70 }] }];

describe('name review follows the current language without changing mappings', () => {
  afterEach(async () => { await i18n.changeLanguage('ar'); });

  it('selects the original employee ID and continues in English', async () => {
    await i18n.changeLanguage('en');
    const onConfirm = vi.fn();
    render(<NameMappingDialog open unmatched={unmatched} onConfirm={onConfirm} onCancel={vi.fn()} />);
    const dialog = screen.getByRole('dialog', { name: 'Review uncertain names' });
    expect(dialog).toHaveAttribute('dir', 'ltr');
    expect(dialog.textContent).not.toMatch(/[\u0600-\u06ff]/u);
    fireEvent.click(screen.getByRole('button', { name: /Choose the correct employee for Sam R/ }));
    fireEvent.click(await screen.findByRole('option', { name: /Sam Rider/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Continue (1 matched, 0 skipped)' }));
    expect(onConfirm).toHaveBeenCalledOnce();
    expect([...onConfirm.mock.calls[0][0]]).toEqual([['Sam R', 'original-employee-id']]);
  });

  it('keeps Arabic cancellation accessible and invokes no import callback', async () => {
    await i18n.changeLanguage('ar');
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<NameMappingDialog open unmatched={unmatched} onConfirm={onConfirm} onCancel={onCancel} />);
    expect(screen.getByRole('dialog', { name: 'مراجعة الأسماء غير المؤكدة' })).toHaveAttribute('dir', 'rtl');
    fireEvent.click(screen.getByRole('button', { name: 'إلغاء الاستيراد' }));
    expect(onCancel).toHaveBeenCalledOnce();
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
