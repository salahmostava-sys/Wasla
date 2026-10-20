import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ProfileSettingsContent from './ProfileSettingsContent';

const { authState, getProfile } = vi.hoisted(() => ({ authState: { id: 'fixture-user' }, getProfile: vi.fn() }));
vi.mock('@app/providers/AuthContext', () => ({ useAuth: () => ({ user: { id: authState.id } }) }));
vi.mock('@app/providers/LanguageContext', () => ({ useLanguage: () => ({ isRTL: true }) }));
vi.mock('@shared/hooks/useAuthQueryGate', () => ({ useAuthQueryGate: () => ({ userId: authState.id }), authQueryUserId: (id: string) => id }));
vi.mock('@services/settingsHubService', () => ({ settingsHubService: { getProfileByUserId: getProfile } }));

describe('profile accessibility', () => {
  beforeEach(() => {
    authState.id = 'fixture-user';
    getProfile.mockReset();
    getProfile.mockImplementation(async (id: string) => ({ name: id === 'fixture-user' ? 'مستخدم الفحص' : 'حساب آخر', avatar_url: null }));
  });
  it('resynchronizes after account changes without overwriting unsaved edits on the current account', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const view = render(<QueryClientProvider client={client}><ProfileSettingsContent /></QueryClientProvider>);
    const name = await screen.findByPlaceholderText('أدخل اسمك');
    await waitFor(() => expect(name).toHaveValue('مستخدم الفحص'));
    fireEvent.change(name, { target: { value: 'تعديل لم يُحفظ' } });
    getProfile.mockResolvedValueOnce({ name: 'اسم محدث من الخادم', avatar_url: null });
    await client.invalidateQueries();
    await waitFor(() => expect(getProfile).toHaveBeenCalledTimes(2));
    expect(name).toHaveValue('تعديل لم يُحفظ');
    authState.id = 'different-user';
    view.rerender(<QueryClientProvider client={client}><ProfileSettingsContent /></QueryClientProvider>);
    await waitFor(() => expect(screen.getByPlaceholderText('أدخل اسمك')).toHaveValue('حساب آخر'));
  });

  it('P22 applies a refreshed profile when the form has no unsaved edits', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><ProfileSettingsContent /></QueryClientProvider>);
    const name = await screen.findByPlaceholderText('أدخل اسمك');
    await waitFor(() => expect(name).toHaveValue('مستخدم الفحص'));
    getProfile.mockResolvedValueOnce({ name: 'اسم محدث من الخادم', avatar_url: null });
    await client.invalidateQueries();
    await waitFor(() => expect(name).toHaveValue('اسم محدث من الخادم'));
  });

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
