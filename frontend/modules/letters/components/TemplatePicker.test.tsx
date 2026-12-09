import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TemplatePicker } from './TemplatePicker';

describe('TemplatePicker', () => {
  it('names each card by its title and describes it by its one-line description', () => {
    render(<TemplatePicker value="traffic_authorization" onChange={vi.fn()} />);
    const card = screen.getByRole('button', { name: 'تفويض مراجعة المرور' });
    expect(card).toHaveAccessibleDescription('تفويض موظف لمراجعة إدارة المرور نيابة عن المنشأة');
    expect(screen.getByRole('button', { name: 'خطاب فارغ' })).toHaveAccessibleDescription('اكتب الموضوع والجهة والنص بنفسك');
  });

  it('marks only the selected template as pressed', () => {
    render(<TemplatePicker value="promissory_note" onChange={vi.fn()} />);
    const group = screen.getByRole('group', { name: 'نوع الخطاب' });
    const pressed = within(group)
      .getAllByRole('button')
      .filter((button) => button.getAttribute('aria-pressed') === 'true');
    expect(pressed).toHaveLength(1);
    expect(pressed[0]).toHaveAccessibleName('سند لأمر');
  });

  it('reports the clicked template', () => {
    const onChange = vi.fn();
    render(<TemplatePicker value="traffic_authorization" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'إنذار انقطاع عن العمل' }));
    expect(onChange).toHaveBeenCalledWith('absence_warning');
  });

  it('keeps the cards reachable by keyboard', () => {
    render(<TemplatePicker value="traffic_authorization" onChange={vi.fn()} />);
    const card = screen.getByRole('button', { name: 'بلاغ هروب مندوب' });
    card.focus();
    expect(card).toHaveFocus();
  });

  it('disables every card when the letter cannot change', () => {
    render(<TemplatePicker value="traffic_authorization" onChange={vi.fn()} disabled />);
    for (const button of within(screen.getByRole('group')).getAllByRole('button')) expect(button).toBeDisabled();
  });
});
