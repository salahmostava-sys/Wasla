import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { AppSettingsPage } from './AppSettingsPage';

const remote = vi.hoisted(() => ({ update: vi.fn(), getAll: vi.fn() }));
vi.mock('@services/appService', () => ({ appService: remote }));
vi.mock('@shared/hooks/usePermissions', () => ({ usePermissions: () => ({ permissions: { can_edit: true } }) }));
vi.mock('@shared/hooks/useAuthQueryGate', () => ({ authQueryUserId: () => 'user', useAuthQueryGate: () => ({ enabled: true, userId: 'user' }) }));
vi.mock('@app/providers/LanguageContext', () => ({ useLanguage: () => ({ isRTL: true }) }));
vi.mock('@modules/settings/components/AppWorkTypeSettings', () => ({ AppWorkTypeSettings: ({ onWorkTypeChange }: { onWorkTypeChange: (type: 'hybrid') => Promise<void> }) => {
  const [result, setResult] = useState('pending');
  return <><button onClick={() => void onWorkTypeChange('hybrid').then(() => { remote.update('rule-saved'); setResult('saved'); }).catch(() => setResult('failed'))}>احفظ القاعدة</button><span>{result}</span></>;
} }));

describe('AppSettingsPage work type', () => {
  it('rejects failed work-type updates so the hybrid rule is not saved', async () => {
    remote.getAll.mockResolvedValue([{ id: 'app-1', name: 'Test', brand_color: '#fff', text_color: '#000', work_type: 'orders' }]);
    remote.update.mockRejectedValueOnce(new Error('update failed'));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><AppSettingsPage /></QueryClientProvider>);
    fireEvent.click(await screen.findByRole('button', { name: /Test/ }));
    fireEvent.click(screen.getByRole('button', { name: 'احفظ القاعدة' }));
    expect(await screen.findByText('failed')).toBeInTheDocument();
    expect(remote.update).toHaveBeenCalledTimes(1);
  });
});
