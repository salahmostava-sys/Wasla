import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LetterRow } from '@services/letterService';
import LettersPage from './LettersPage';

const mocks = vi.hoisted(() => ({
  permissions: { can_view: true, can_edit: true, can_delete: false, can_approve: false },
  letterService: {
    list: vi.fn(),
    get: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    markPrinted: vi.fn(),
    cancel: vi.fn(),
    restore: vi.fn(),
    remove: vi.fn(),
    stats: vi.fn(),
    getEmployeeAutofill: vi.fn(),
    listApprovers: vi.fn(),
    requestStamp: vi.fn(),
    cancelStampRequest: vi.fn(),
    approveStamp: vi.fn(),
    rejectStamp: vi.fn(),
  },
  getLetterhead: vi.fn(),
  getLetterheadImageDataUrl: vi.fn(),
  getActiveEmployees: vi.fn(),
}));

vi.mock('@shared/hooks/useAuthQueryGate', () => ({
  useAuthQueryGate: () => ({ enabled: true, authReady: true, userId: 'u1', authLoading: false }),
  authQueryUserId: (id: string | null | undefined) => id ?? '__none__',
}));
vi.mock('@app/providers/LanguageContext', () => ({ useLanguage: () => ({ isRTL: true, lang: 'ar' }) }));
vi.mock('@shared/hooks/usePermissions', () => ({
  usePermissions: () => ({ permissions: mocks.permissions, loading: false, error: null }),
}));
vi.mock('@shared/hooks/useCompanyBranding', () => ({
  useCompanyBranding: () => ({
    branding: { nameAr: 'شركة التوصيل السريع', nameEn: '', crNumber: '1010101010', logoUrl: 'data:image/png;base64,AA==' },
    loading: false,
  }),
}));
vi.mock('@services/letterService', () => ({ letterService: mocks.letterService }));
vi.mock('@services/letterheadService', () => ({
  letterheadService: {
    getLetterhead: mocks.getLetterhead,
    getLetterheadImageDataUrl: mocks.getLetterheadImageDataUrl,
  },
}));
vi.mock('@services/employeeService', () => ({
  employeeService: { getActiveEmployees: mocks.getActiveEmployees },
}));

const COMPLETE_LETTERHEAD = {
  managerName: 'خالد العتيبي',
  managerTitle: 'المدير العام',
  stampPath: 'stamp-1.png',
  signaturePath: 'signature-1.png',
};

const printedLetter: LetterRow = {
  id: 'l1',
  letter_number: '2026/0007',
  letter_date: '2026-12-01',
  template_key: 'return_to_work',
  employee_id: 'e1',
  recipient: 'لمن يهمه الأمر',
  salutation: 'السلام عليكم ورحمة الله وبركاته',
  subject: 'مباشرة عمل',
  body: 'نفيدكم بأن الموظف باشر عمله.',
  fields: { employee: { name: 'أحمد علي' }, returnDate: '2026-12-01' },
  letterhead: COMPLETE_LETTERHEAD,
  status: 'active',
  printed_at: '2026-12-01T09:00:00Z',
  source_letter_id: null,
  created_at: '2026-12-01T09:00:00Z',
  created_by: 'u1',
  created_by_name: 'سارة المحررة',
  stamp_status: 'none',
};

function renderPage(url = '/letters') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <LettersPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('LettersPage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-15T10:00:00Z'));
    vi.clearAllMocks();
    mocks.permissions = { can_view: true, can_edit: true, can_delete: false, can_approve: false };
    mocks.getLetterhead.mockResolvedValue(COMPLETE_LETTERHEAD);
    mocks.getLetterheadImageDataUrl.mockResolvedValue('data:image/png;base64,AA==');
    mocks.getActiveEmployees.mockResolvedValue([{ id: 'e1', name: 'أحمد علي' }]);
    mocks.letterService.stats.mockResolvedValue({ thisMonth: 3, total: 42, cancelled: 1, pendingStamp: 0 });
    mocks.letterService.list.mockResolvedValue({ rows: [], total: 0 });
    mocks.letterService.listApprovers.mockResolvedValue([{ id: 'm1', name: 'المدير التنفيذي' }]);
    mocks.letterService.getEmployeeAutofill.mockResolvedValue({
      employee: { name: 'أحمد علي', nationality: 'مصري', idNumber: '2123456789' },
      plate: null,
      latestApprovedLeave: { start: '2026-12-10', end: '2027-01-09' },
    });
    mocks.letterService.get.mockResolvedValue(printedLetter);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the access-denied state without letters view permission', () => {
    mocks.permissions = { can_view: false, can_edit: false, can_delete: false, can_approve: false };
    renderPage();
    expect(screen.getByText('غير مصرح بالوصول')).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'المحفوظة' })).not.toBeInTheDocument();
  });

  it('renders the stats, both tabs and every template', async () => {
    renderPage();
    expect(screen.getByRole('heading', { name: 'نماذج الخطابات' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'خطاب جديد' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'المحفوظة' })).toBeInTheDocument();
    expect(await screen.findByText('42')).toBeInTheDocument();
    for (const name of ['سند صرف', 'تفويض مراجعة المرور', 'إقرار استلام مستحقات', 'مخالصة نهائية وإبراء ذمة', 'إقرار تنازل وإبراء ذمة', 'تعهد وإقرار بمخالفة أنظمة العمل', 'إقرار بدء إجازة', 'مباشرة عمل', 'اعتماد بريد إلكتروني', 'إنذار انقطاع عن العمل', 'بلاغ هروب مندوب', 'سند لأمر', 'خطاب فارغ']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
    expect(screen.getByTitle('معاينة الخطاب')).toHaveAttribute('sandbox', '');
  });

  it('disables print, PDF and save for view-only users and says why', () => {
    mocks.permissions = { can_view: true, can_edit: false, can_delete: false, can_approve: false };
    renderPage();
    expect(screen.getByRole('button', { name: 'طباعة أو حفظ PDF' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'تنزيل PDF كصورة' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'حفظ' })).toBeDisabled();
    expect(screen.getByText(/صلاحية عرض فقط/)).toBeInTheDocument();
  });

  it('preselects the employee and template from the deep link', async () => {
    renderPage('/letters?employee=e1&template=leave_start');
    expect(screen.getByRole('button', { name: 'إقرار بدء إجازة' })).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(mocks.letterService.getEmployeeAutofill).toHaveBeenCalledWith('e1'));
    expect(screen.getAllByLabelText('تاريخ بدء الإجازة').length).toBeGreaterThan(0);
    // The autofilled employee and approved leave reach the letter body.
    await waitFor(() => {
      const html = screen.getByTitle('معاينة الخطاب').getAttribute('srcdoc') ?? '';
      expect(html).toContain('أحمد علي');
      expect(html).toContain('10/12/2026');
    });
  });

  it('switches the letter to the template picked in the side panel', () => {
    renderPage();
    const voucher = screen.getByRole('button', { name: 'سند صرف' });
    expect(voucher).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('اسم المستلم')).toBeInTheDocument();

    const note = screen.getByRole('button', { name: 'سند لأمر' });
    fireEvent.click(note);

    expect(note).toHaveAttribute('aria-pressed', 'true');
    expect(voucher).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByLabelText('المبلغ كتابةً')).toBeInTheDocument();
    expect(screen.queryByLabelText('اسم المستلم')).not.toBeInTheDocument();
    expect(screen.getByLabelText('عنوان الخطاب')).toHaveValue('سند لأمر');
  });

  it('suggests a company rider by name and fills their ID on the promissory note', async () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'سند لأمر' }));
    const search = screen.getByRole('combobox', { name: 'ابحث باسم المندوب' });
    fireEvent.change(search, { target: { value: 'أحمد' } });
    fireEvent.click(await screen.findByRole('option', { name: 'أحمد علي' }));
    expect(await screen.findByText('2123456789')).toBeInTheDocument();
    expect(screen.getByTitle('معاينة الخطاب').getAttribute('srcdoc')).toContain('2123456789');
  });

  it('fills the recipient ID after selecting an employee in the payment voucher', async () => {
    renderPage();
    const payee = screen.getByRole('combobox', { name: 'اسم المستلم' });
    fireEvent.change(payee, { target: { value: 'أحمد' } });
    fireEvent.click(await screen.findByRole('option', { name: 'أحمد علي' }));
    await waitFor(() => expect(screen.getByLabelText('رقم الإقامة / الهوية')).toHaveValue('2123456789'));
    expect(screen.getByTitle('معاينة الخطاب').getAttribute('srcdoc')).toContain('2123456789');
  });

  it('locks the template panel on a printed letter', async () => {
    renderPage('/letters?letter=l1');
    expect(await screen.findByText('مطبوع — لا يمكن التعديل')).toBeInTheDocument();
    const returnToWork = screen.getByRole('button', { name: 'مباشرة عمل' });
    expect(returnToWork).toHaveAttribute('aria-pressed', 'true');
    expect(returnToWork).toBeDisabled();
    expect(screen.getByRole('button', { name: 'خطاب فارغ' })).toBeDisabled();
  });

  it('warns with a settings link when the stamp is missing', async () => {
    mocks.getLetterhead.mockResolvedValue({ ...COMPLETE_LETTERHEAD, stampPath: null });
    renderPage();
    const link = await screen.findByRole('link', { name: 'أكمل بيانات المنشأة' });
    expect(link).toHaveAttribute('href', '/settings?tab=company#letterhead');
    expect(screen.getByText(/ختم الشركة/)).toBeInTheDocument();
  });

  it('opens a printed letter locked, with duplicate and cancel actions', async () => {
    renderPage('/letters?letter=l1');
    expect(await screen.findByText('مطبوع — لا يمكن التعديل')).toBeInTheDocument();
    expect(screen.getByLabelText('عنوان الخطاب')).toBeDisabled();
    expect(screen.getByLabelText('نص الخطاب')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'نسخ كخطاب جديد' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'إلغاء الخطاب' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'طباعة أو حفظ PDF' })).toBeEnabled();
  });

  it('lets a view-only user re-print and download a printed letter, but not save', async () => {
    mocks.permissions = { can_view: true, can_edit: false, can_delete: false, can_approve: false };
    renderPage('/letters?letter=l1');
    expect(await screen.findByText('مطبوع — لا يمكن التعديل')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'طباعة أو حفظ PDF' })).toBeEnabled());
    expect(screen.getByRole('button', { name: 'تنزيل PDF كصورة' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'حفظ' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'نسخ كخطاب جديد' })).toBeDisabled();
  });

  it('warns when a configured stamp image cannot be loaded', async () => {
    mocks.getLetterheadImageDataUrl.mockImplementation(async (path: string) =>
      path === 'stamp-1.png' ? null : 'data:image/png;base64,AA==');
    renderPage();
    expect(await screen.findByText(/تعذر تحميل صورة/)).toHaveTextContent('ختم الشركة');
  });

  it('keeps the draft when switching to the saved tab and back', async () => {
    renderPage();
    const subject = screen.getByLabelText('عنوان الخطاب');
    fireEvent.change(subject, { target: { value: 'موضوع لم يُحفظ' } });
    fireEvent.click(screen.getByRole('tab', { name: 'المحفوظة' }));
    expect(await screen.findByRole('table')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'خطاب جديد' }));
    expect(screen.getByLabelText('عنوان الخطاب')).toHaveValue('موضوع لم يُحفظ');
  });

  it('hides permanent delete from a user without letters delete access', async () => {
    mocks.letterService.list.mockResolvedValue({ rows: [printedLetter], total: 1 });
    renderPage('/letters?tab=saved');
    expect(await screen.findByRole('button', { name: 'فتح 2026/0007' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'حذف نهائي 2026/0007' })).not.toBeInTheDocument();
  });

  it('deletes a printed letter for good after confirming, and closes it in the editor', async () => {
    mocks.permissions = { can_view: true, can_edit: true, can_delete: true, can_approve: false };
    mocks.letterService.list.mockResolvedValue({ rows: [printedLetter], total: 1 });
    mocks.letterService.remove.mockResolvedValue(undefined);
    renderPage('/letters?letter=l1');
    expect(await screen.findByLabelText('عنوان الخطاب')).toHaveValue('مباشرة عمل');

    fireEvent.click(screen.getByRole('tab', { name: 'المحفوظة' }));
    fireEvent.click(await screen.findByRole('button', { name: 'حذف نهائي 2026/0007' }));
    expect(await screen.findByText('حذف الخطاب 2026/0007 نهائياً؟')).toBeInTheDocument();
    expect(mocks.letterService.remove).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'حذف نهائي' }));
    await waitFor(() => expect(mocks.letterService.remove).toHaveBeenCalledWith('l1'));
    await waitFor(() => expect(screen.queryByText('حذف الخطاب 2026/0007 نهائياً؟')).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole('tab', { name: 'خطاب جديد' }));
    expect(screen.getByLabelText('عنوان الخطاب')).not.toHaveValue('مباشرة عمل');
    expect(screen.getByLabelText('عنوان الخطاب')).toBeEnabled();
  });

  it('keeps the confirm dialog open when the delete is refused', async () => {
    mocks.permissions = { can_view: true, can_edit: true, can_delete: true, can_approve: false };
    mocks.letterService.list.mockResolvedValue({ rows: [printedLetter], total: 1 });
    mocks.letterService.remove.mockRejectedValue(new Error('letter_not_deleted'));
    renderPage('/letters?tab=saved');
    fireEvent.click(await screen.findByRole('button', { name: 'حذف نهائي 2026/0007' }));
    fireEvent.click(await screen.findByRole('button', { name: 'حذف نهائي' }));
    await waitFor(() => expect(mocks.letterService.remove).toHaveBeenCalledWith('l1'));
    expect(screen.getByText('حذف الخطاب 2026/0007 نهائياً؟')).toBeInTheDocument();
  });

  it('keeps the editable letter body available across every template including payment voucher', () => {
    renderPage();
    for (const name of ['سند صرف', 'تفويض مراجعة المرور', 'إقرار استلام مستحقات', 'مخالصة نهائية وإبراء ذمة', 'إقرار تنازل وإبراء ذمة', 'تعهد وإقرار بمخالفة أنظمة العمل', 'إقرار بدء إجازة', 'مباشرة عمل', 'اعتماد بريد إلكتروني', 'إنذار انقطاع عن العمل', 'بلاغ هروب مندوب', 'سند لأمر', 'خطاب فارغ']) {
      fireEvent.click(screen.getByRole('button', { name }));
      expect(screen.getByLabelText('نص الخطاب')).toBeEnabled();
    }

    fireEvent.click(screen.getByRole('button', { name: 'سند صرف' }));
    const bodyInput = screen.getByLabelText<HTMLTextAreaElement>('نص الخطاب');
    expect(bodyInput.value).toContain('اسم المستلم:');
    expect(bodyInput.value).toContain('طريقة الاستلام: نقداً');
    fireEvent.change(bodyInput, { target: { value: 'نص سند صرف معدل يدويًا' } });
    expect(bodyInput).toHaveValue('نص سند صرف معدل يدويًا');
    expect(screen.getByTitle('معاينة الخطاب').getAttribute('srcdoc')).toContain('نص سند صرف معدل يدويًا');
    expect(screen.getByRole('button', { name: 'إعادة توليد النص' })).toBeEnabled();
  });

  it('lets the user switch the payment method dropdown between cash, bank transfer, and cheque', async () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'إقرار استلام مستحقات' }));
    expect(screen.getByLabelText<HTMLTextAreaElement>('نص الخطاب').value).toContain('وقد تم الاستلام نقداً');

    fireEvent.click(screen.getByRole('button', { name: /طريقة الاستلام/ }));
    fireEvent.click(await screen.findByRole('option', { name: 'بتحويل بنكي' }));

    expect(screen.getByLabelText<HTMLTextAreaElement>('نص الخطاب').value).toContain('وقد تم الاستلام بتحويل بنكي');
    expect(screen.getByTitle('معاينة الخطاب').getAttribute('srcdoc')).toContain('وقد تم الاستلام بتحويل بنكي');
  });

  it('says the letterhead failed to load instead of loading forever, and blocks printing', async () => {
    mocks.getLetterhead.mockRejectedValue(new Error('network down'));
    renderPage();
    expect(await screen.findByText('تعذر تحميل بيانات الخطابات')).toBeInTheDocument();
    expect(screen.queryByText(/جارٍ تحميل الترويسة/)).not.toBeInTheDocument();
    expect(screen.queryByText('بيانات الترويسة غير مكتملة')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'طباعة أو حفظ PDF' })).toBeDisabled();
  });

  it('restores a cancelled letter from the open letter notice and removes the cancelled mark', async () => {
    const cancelledLetter: LetterRow = { ...printedLetter, status: 'cancelled' };
    mocks.letterService.get
      .mockResolvedValueOnce(cancelledLetter)
      .mockResolvedValueOnce(printedLetter);
    mocks.letterService.restore.mockResolvedValue(undefined);

    renderPage('/letters?letter=l1');
    expect(await screen.findByText(/هذا الخطاب ملغى/)).toBeInTheDocument();
    expect(screen.getByTitle('معاينة الخطاب').getAttribute('srcdoc')).toContain('ملغى');

    fireEvent.click(screen.getByRole('button', { name: 'إلغاء الإلغاء' }));
    expect(await screen.findByText('إلغاء إلغاء الخطاب 2026/0007؟')).toBeInTheDocument();
    expect(mocks.letterService.restore).not.toHaveBeenCalled();

    const buttons = screen.getAllByRole('button', { name: 'إلغاء الإلغاء' });
    fireEvent.click(buttons[buttons.length - 1]);
    await waitFor(() => expect(mocks.letterService.restore).toHaveBeenCalledWith('l1'));
    expect(await screen.findByText('مطبوع — لا يمكن التعديل')).toBeInTheDocument();
    expect(screen.getByTitle('معاينة الخطاب').getAttribute('srcdoc')).not.toContain('ملغى');
  });

  it('restores a cancelled letter from the saved table and hides restore from view-only users', async () => {
    const cancelledLetter: LetterRow = { ...printedLetter, status: 'cancelled' };
    mocks.letterService.list.mockResolvedValue({ rows: [cancelledLetter], total: 1 });
    mocks.letterService.restore.mockResolvedValue(undefined);

    mocks.permissions = { can_view: true, can_edit: false, can_delete: false, can_approve: false };
    const viewOnlyRendered = renderPage('/letters?tab=saved');
    expect(await screen.findByRole('button', { name: 'فتح 2026/0007' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'إلغاء الإلغاء 2026/0007' })).not.toBeInTheDocument();
    viewOnlyRendered.unmount();

    mocks.permissions = { can_view: true, can_edit: true, can_delete: false, can_approve: false };
    renderPage('/letters?tab=saved');
    fireEvent.click(await screen.findByRole('button', { name: 'إلغاء الإلغاء 2026/0007' }));
    expect(await screen.findByText('إلغاء إلغاء الخطاب 2026/0007؟')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'إلغاء الإلغاء' }));
    await waitFor(() => expect(mocks.letterService.restore).toHaveBeenCalledWith('l1'));
    await waitFor(() => expect(screen.queryByText('إلغاء إلغاء الخطاب 2026/0007؟')).not.toBeInTheDocument());
  });

  it('lets an editor toggle manager signature off and request manager stamp approval, and lets an approver approve from the approvals tab', async () => {
    const pendingLetter: LetterRow = {
      ...printedLetter,
      printed_at: null,
      stamp_status: 'pending',
      stamp_requested_to: null,
      stamp_requested_to_name: null,
      stamp_request_note: 'عاجل',
    };
    const approvedLetter: LetterRow = {
      ...pendingLetter,
      stamp_status: 'approved',
      stamp_approved_by: 'm1',
      stamp_approved_by_name: 'المدير التنفيذي',
    };
    mocks.letterService.create.mockResolvedValueOnce({ ...printedLetter, printed_at: null });
    mocks.letterService.requestStamp.mockResolvedValueOnce(pendingLetter);

    const editorView = renderPage('/letters?template=email_approval');
    const requestBtn = await screen.findByRole('button', { name: 'طلب اعتماد الختم' });
    await waitFor(() => expect(requestBtn).toBeEnabled());
    const managerSwitch = screen.getByRole('switch', { name: 'إظهار توقيع المدير' });
    expect(managerSwitch).toBeChecked();
    fireEvent.click(managerSwitch);
    expect(managerSwitch).not.toBeChecked();
    expect(screen.getByTitle('معاينة الخطاب').getAttribute('srcdoc')).not.toContain('المدير العام');

    fireEvent.click(requestBtn);
    expect(await screen.findByText('طلب إذن ختم الخطاب')).toBeInTheDocument();
    const submitBtn = screen.getByRole('button', { name: 'إرسال طلب الختم' });
    await waitFor(() => expect(submitBtn).toBeEnabled());
    fireEvent.click(submitBtn);
    await waitFor(() => expect(mocks.letterService.requestStamp).toHaveBeenCalledWith('l1', null, null));
    expect(await screen.findByText('بانتظار اعتماد الختم من أحد المديرين المخوّلين')).toBeInTheDocument();
    editorView.unmount();

    // Manager opens the Stamp Requests tab and approves directly.
    mocks.permissions = { can_view: true, can_edit: false, can_delete: false, can_approve: true };
    mocks.letterService.stats.mockResolvedValue({ thisMonth: 3, total: 47, cancelled: 1, pendingStamp: 1 });
    mocks.letterService.list.mockResolvedValue({ rows: [pendingLetter], total: 1 });
    mocks.letterService.approveStamp.mockResolvedValueOnce(approvedLetter);

    renderPage('/letters?tab=approvals');
    expect(await screen.findByText('سارة المحررة')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'اعتماد وختم الخطاب 2026/0007' }));
    await waitFor(() => expect(mocks.letterService.approveStamp).toHaveBeenCalledWith('l1'));
  });
});
