import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { withDeviceTimeZone } from '@shared/test/withDeviceTimeZone';
import type { AppData } from '@modules/apps/types';
import { AppEmployeesPanel } from './AppEmployeesPanel';

vi.mock('@app/providers/LanguageContext', () => ({ useLanguage: () => ({ lang: 'en', isRTL: false }) }));

const app = { id: 'a1', name: 'Keeta', brand_color: '#ff6600' } as AppData;

describe('AppEmployeesPanel', () => {
  it('labels the month it was given on a device west of UTC', () => {
    withDeviceTimeZone('America/Los_Angeles', () => {
      render(
        <AppEmployeesPanel app={app} monthYear="2026-04" employees={[]} loading={false} onClose={vi.fn()} />,
      );
    });

    expect(screen.getByText(/April 2026/)).toBeInTheDocument();
  });
});
