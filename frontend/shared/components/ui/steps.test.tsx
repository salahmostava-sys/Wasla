import { render, screen, fireEvent, within } from '@testing-library/react';
import { afterAll, beforeEach, describe, it, expect } from 'vitest';
import { CheckoutSteps } from './steps';
import i18n from '@app/i18n';

describe('Steps / Stepper Audit & Debugging Tests', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
  });

  afterAll(async () => {
    await i18n.changeLanguage('ar');
  });

  it('rule 1: guarantees exactly ONE stage carries aria-current="step"', () => {
    render(<CheckoutSteps activeStep={2} />);
    const currentSteps = screen.getAllByRole('listitem').filter(
      (el) => el.getAttribute('aria-current') === 'step'
    );
    expect(currentSteps).toHaveLength(1);
    expect(currentSteps[0]).toHaveAttribute('data-step-index', '2');
  });

  it('rule 2: converts 0-based activeStep (2) to 1-based display number ("3") in exactly one place', () => {
    render(<CheckoutSteps activeStep={2} />);
    const items = screen.getAllByRole('listitem');

    // Current step (activeStep = 2) renders "3"
    expect(items[2]).toHaveTextContent('3');
    // Future step (index = 3) renders "4"
    expect(items[3]).toHaveTextContent('4');
  });

  it('rule 3: derives completed state strictly from index < activeStep without flag drift', () => {
    render(<CheckoutSteps activeStep={2} />);
    const items = screen.getAllByRole('listitem');

    // Steps 0 and 1 must be completed
    expect(items[0]).toHaveAttribute('data-state', 'completed');
    expect(items[1]).toHaveAttribute('data-state', 'completed');
    // Step 2 must be current
    expect(items[2]).toHaveAttribute('data-state', 'current');
    // Step 3 must be upcoming
    expect(items[3]).toHaveAttribute('data-state', 'upcoming');

    // Checkmarks present only on completed steps 0 and 1
    expect(items[0].querySelector('svg')).toBeInTheDocument();
    expect(items[1].querySelector('svg')).toBeInTheDocument();
    expect(items[2].querySelector('svg')).not.toBeInTheDocument();
    expect(items[3].querySelector('svg')).not.toBeInTheDocument();
  });

  it('rule 4: connector fill/tinting tracks stepIndex < activeStep so no line extends into upcoming step', () => {
    const { container } = render(<CheckoutSteps activeStep={2} />);
    const separators = container.querySelectorAll('[aria-label="Step Connector"], div[class*="h-0.5"]');

    // With 4 steps, there are 3 separators (index 0, 1, 2)
    expect(separators.length).toBeGreaterThanOrEqual(3);

    // Separators 0 (between 0 & 1) and 1 (between 1 & 2) must be filled (bg-primary)
    expect(separators[0]).toHaveClass('bg-primary');
    expect(separators[1]).toHaveClass('bg-primary');

    // Separator 2 (between 2 & 3) must be MUTED (bg-muted/40), NOT tinted into step 3
    expect(separators[2]).not.toHaveClass('bg-primary');
  });

  it('rule 5: enforces ordered-list <ol> and <li> semantics with full accessible labels', () => {
    render(<CheckoutSteps activeStep={2} />);
    const list = screen.getByRole('list');
    expect(list.tagName.toLowerCase()).toBe('ol');

    const items = screen.getAllByRole('listitem');
    expect(items[2]).toHaveAttribute('aria-label', expect.stringContaining('Payment'));
    expect(items[2]).toHaveAttribute('aria-label', expect.stringContaining(i18n.t('stepOf', { step: 3, total: 4 })));
    expect(items[2]).toHaveAttribute('aria-label', expect.stringContaining(i18n.t('currentStep')));
  });

  it('rule 6: validation-gating prevents jumping ahead to unreached upcoming steps when allowJumpAhead=false', () => {
    const handleClick = vi.fn();
    render(<CheckoutSteps activeStep={2} onStepClick={handleClick} allowJumpAhead={false} />);

    const items = screen.getAllByRole('listitem');

    // Clicking completed step 1 IS allowed (for editing previous info)
    fireEvent.click(within(items[1]).getByRole('button'));
    expect(handleClick).toHaveBeenCalledWith(1);

    handleClick.mockClear();

    // Clicking upcoming step 3 is BLOCKED when allowJumpAhead=false
    fireEvent.click(items[3]);
    expect(handleClick).not.toHaveBeenCalled();
  });

  it('rule 7: allows jumping ahead when allowJumpAhead=true', () => {
    const handleClick = vi.fn();
    render(<CheckoutSteps activeStep={2} onStepClick={handleClick} allowJumpAhead={true} />);

    const items = screen.getAllByRole('listitem');
    fireEvent.click(within(items[3]).getByRole('button'));
    expect(handleClick).toHaveBeenCalledWith(3);
  });
});
