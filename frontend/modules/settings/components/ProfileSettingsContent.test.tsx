import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import ProfileSettingsContent from './ProfileSettingsContent';

vi.mock('@app/providers/AuthContext', () => ({ useAuth: () => ({ user: { id: 'fixture-user' } }) }));
vi.mock('@app/providers/LanguageContext', () => ({ useLanguage: () => ({ isRTL: true }) }));
vi.mock('@shared/hooks/useAuthQueryGate', () => ({ useAuthQueryGate: () => ({ userId: 'fixture-user' }), authQueryUserId: (id: string) => id }));
vi.mock('@services/settingsHubService', () => ({ settingsHubService: { getProfileByUserId: vi.fn().mockResolvedValue({ name: 'مستخدم الفحص', avatar_url: null }) } }));

describe('profile accessibility', () => {
  it('identifies each password toggle and changes only its associated field', async () => {
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ProfileSettingsContent /></QueryClientProvider>);
    const next = await screen.findByLabelText('كلمة المرور الجديدة');
    const confirm = screen.getByLabelText('تأكيد كلمة المرور');
    const toggle = screen.getByRole('button', { name: 'إظهار كلمة المرور الجديدة' });
    expect(next).toHaveAttribute('type', 'password');
    fireEvent.click(toggle);
    expect(next).toHaveAttribute('type', 'text');
    expect(confirm).toHaveAttribute('type', 'password');
    expect(screen.getByRole('button', { name: 'إخفاء كلمة المرور الجديدة' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByRole('button', { name: 'تغيير الصورة' })).toHaveLength(2);
  });
});
