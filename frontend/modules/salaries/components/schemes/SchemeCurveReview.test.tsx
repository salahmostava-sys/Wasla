import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SchemeCurveReview } from './SchemeCurveReview';
import { checkSchemeCurve } from '@modules/salaries/lib/schemeCurveCheck';
import type { Tier } from '@modules/salaries/types/scheme.ui.types';

const brokenTiers: Tier[] = [
  { from: 476, to: 480, pricePerOrder: 2500, tierType: 'fixed_amount' },
  { from: 481, to: 699, pricePerOrder: 2500, tierType: 'base_plus_incremental', incrementalThreshold: 481, incrementalPrice: 7 },
  { from: 700, to: 1649, pricePerOrder: 2500, tierType: 'base_plus_incremental', incrementalThreshold: 700, incrementalPrice: 8 },
];

const healthyTiers: Tier[] = [
  { from: 476, to: 480, pricePerOrder: 2500, tierType: 'fixed_amount' },
  { from: 481, to: 699, pricePerOrder: 2500, tierType: 'base_plus_incremental', incrementalThreshold: 480, incrementalPrice: 7 },
  { from: 700, to: 1649, pricePerOrder: 2500, tierType: 'base_plus_incremental', incrementalThreshold: 480, incrementalPrice: 8 },
];

describe('SchemeCurveReview', () => {
  it('يعرض ملاحظة الهبوط ويبرز نقطة 700', () => {
    render(<SchemeCurveReview report={checkSchemeCurve(brokenTiers, null, null)} />);

    expect(screen.getByText(/مراجعة المنحنى — 1 ملاحظة/)).toBeInTheDocument();
    expect(screen.getByText(/هبوط عند 700 طلب/)).toBeInTheDocument();
    expect(screen.getByTitle('700 طلب = 2500 ر.س')).toBeInTheDocument();
  });

  it('يعلن سلامة المنحنى بعد تثبيت العتبة', () => {
    render(<SchemeCurveReview report={checkSchemeCurve(healthyTiers, null, null)} />);

    expect(screen.getByText(/مراجعة المنحنى — سليم/)).toBeInTheDocument();
    expect(screen.queryByText(/هبوط عند/)).not.toBeInTheDocument();
    expect(screen.getByTitle('700 طلب = 4260 ر.س')).toBeInTheDocument();
  });

  it('لا يعرض شيئاً بلا شرائح', () => {
    const { container } = render(<SchemeCurveReview report={{ points: [], issues: [] }} />);

    expect(container).toBeEmptyDOMElement();
  });
});
