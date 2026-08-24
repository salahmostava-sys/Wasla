import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PageHeader, PageSection } from './PageScaffold';

describe('PageScaffold', () => {
  it('exposes page hierarchy and actions through semantic landmarks', () => {
    render(
      <PageHeader
        breadcrumbs={['Ø§Ù„Ø±Ø¦ÙŠØ³ÙŠØ©', 'Ø§Ù„Ù…ÙˆØ¸ÙÙˆÙ†']}
        breadcrumbLabel="Ù…Ø³Ø§Ø± Ø§Ù„ØµÙØ­Ø©"
        title="Ø§Ù„Ù…ÙˆØ¸ÙÙˆÙ†"
        description="Ø¥Ø¯Ø§Ø±Ø© Ø¨ÙŠØ§Ù†Ø§Øª Ø§Ù„Ù…ÙˆØ¸ÙÙŠÙ†"
        actions={<button type="button">Ø¥Ø¶Ø§ÙØ© Ù…ÙˆØ¸Ù</button>}
      />,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Ø§Ù„Ù…ÙˆØ¸ÙÙˆÙ†' })).toBeVisible();
    expect(screen.getByRole('navigation', { name: 'Ù…Ø³Ø§Ø± Ø§Ù„ØµÙØ­Ø©' })).toBeVisible();
    expect(screen.getByText('Ø§Ù„Ù…ÙˆØ¸ÙÙˆÙ†', { selector: '[aria-current="page"]' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Ø¥Ø¶Ø§ÙØ© Ù…ÙˆØ¸Ù' })).toBeVisible();
  });

  it('renders a section heading for nested page content', () => {
    render(<PageSection title="Ø§Ù„Ù…Ù†ØµØ§Øª"><div>Ø§Ù„Ù…Ø­ØªÙˆÙ‰</div></PageSection>);

    expect(screen.getByRole('heading', { level: 2, name: 'Ø§Ù„Ù…Ù†ØµØ§Øª' })).toBeVisible();
  });

  it('keeps compact page metadata beside the title and actions in the same header', () => {
    render(
      <PageHeader
        title="Employees"
        breadcrumbs={['Human Resources', 'Employees']}
        meta={<output>56 of 56 results</output>}
        actions={<button type="button">Employee table</button>}
      />,
    );

    const heading = screen.getByRole('heading', { level: 1, name: 'Employees' });
    expect(heading.parentElement).toContainElement(screen.getByText('56 of 56 results'));
    expect(screen.getByRole('button', { name: 'Employee table' })).toBeVisible();
  });
});
