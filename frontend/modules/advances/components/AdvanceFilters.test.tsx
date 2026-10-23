import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import i18n from '@app/i18n';
import { AdvanceFilters } from './AdvanceFilters';

function Filters() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [writtenOff, setWrittenOff] = useState(false);
  return <AdvanceFilters writtenOffTotals={{ count: 2, remaining: 100 }} showWrittenOff={writtenOff} setShowWrittenOff={setWrittenOff} search={search} setSearch={setSearch} statusFilter={status} setStatusFilter={setStatus} />;
}

describe('advance filters', () => {
  beforeEach(async () => { await i18n.changeLanguage('ar'); });

  it.each([
    ['ar', 'بحث بالاسم أو رقم الإقامة', 'عليه متبقي', 'الكل', /الديون المعدومة: مندوبَين/],
    ['en', 'Search by name or residency number', 'Has remaining debt', 'All', /Written-off debts: 2 riders/],
  ])('names the search and announces selected filters in %s', async (lang, searchLabel, debtLabel, allLabel, writtenOffLabel) => {
    await i18n.changeLanguage(lang);
    render(<Filters />);
    const search = screen.getByRole('textbox', { name: searchLabel });
    fireEvent.change(search, { target: { value: 'محمد' } });
    expect(search).toHaveValue('محمد');
    expect(screen.getByRole('button', { name: allLabel })).toHaveAttribute('aria-pressed', 'true');
    const debt = screen.getByRole('button', { name: debtLabel });
    fireEvent.click(debt);
    expect(debt).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: allLabel })).toHaveAttribute('aria-pressed', 'false');
    const writtenOff = screen.getByRole('button', { name: writtenOffLabel });
    expect(writtenOff).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(writtenOff);
    expect(writtenOff).toHaveAttribute('aria-expanded', 'true');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    fireEvent.click(writtenOff);
    expect(screen.getByRole('textbox', { name: searchLabel })).toHaveValue('محمد');
    expect(screen.getByRole('button', { name: debtLabel })).toHaveAttribute('aria-pressed', 'true');
  });
});
