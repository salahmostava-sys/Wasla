import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useLetterEditor } from './useLetterEditor';

const { svc, printInIframe, generateLetterPdfBlob, downloadBlob, letterheadState } = vi.hoisted(() => ({
  letterheadState: { ready: true },
  svc: {
    create: vi.fn(),
    update: vi.fn(),
    markPrinted: vi.fn(),
    get: vi.fn(),
    cancel: vi.fn(),
    getEmployeeAutofill: vi.fn(),
  },
  printInIframe: vi.fn(),
  generateLetterPdfBlob: vi.fn(),
  downloadBlob: vi.fn(),
}));

vi.mock('@services/letterService', () => ({ letterService: svc }));
vi.mock('@shared/lib/printing', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@shared/lib/printing')>()),
  printInIframe,
}));
vi.mock('../lib/letterPdf', async (importOriginal) => ({
  ...await importOriginal<typeof import('../lib/letterPdf')>(),
  generateLetterPdfBlob,
  downloadBlob,
}));
vi.mock('@shared/hooks/useAuthQueryGate', () => ({ useAuthQueryGate: () => ({ enabled: true, userId: 'u1' }), authQueryUserId: (id: string) => id }));
vi.mock('./useLetterhead', () => ({
  useLetterhead: (snapshot?: unknown) => ({
    branding: { nameAr: 'شركة النخبة', nameEn: 'Elite', unifiedNumber: '', crNumber: '1', taxNumber: '', address: '', logoUrl: null },
    letterhead: snapshot ?? { managerName: 'خالد', managerTitle: 'المدير العام', stampPath: 's.png', signaturePath: null },
    images: { stamp: null, signature: null },
    missing: [],
    failedImages: [],
    loading: !letterheadState.ready,
    ready: letterheadState.ready,
    error: false,
  }),
}));

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const row = (over: Record<string, unknown> = {}) => ({
  id: 'l1',
  letter_number: '2026/0007',
  letter_date: '2026-12-08',
  template_key: 'email_approval',
  employee_id: null,
  recipient: 'لمن يهمه الأمر',
  salutation: 'تحية',
  subject: 'اعتماد بريد إلكتروني',
  body: 'نص محفوظ',
  fields: { email: 'x@y.test', employee: { name: 'سالم' } },
  letterhead: { managerName: 'مدير قديم', managerTitle: 'المدير', stampPath: 'old.png', signaturePath: null },
  status: 'active',
  printed_at: null,
  source_letter_id: null,
  created_at: '2026-12-08T00:00:00Z',
  created_by: 'u1',
  ...over,
});

async function manualEmailLetter() {
  const hook = renderHook(() => useLetterEditor(), { wrapper });
  act(() => {
    hook.result.current.setTemplate('email_approval');
    hook.result.current.setManual(true);
    hook.result.current.setEmployeeField('name', 'سالم');
    hook.result.current.setField('email', 'a@b.test');
  });
  return hook;
}

describe('useLetterEditor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    letterheadState.ready = true;
    svc.create.mockImplementation(async (input: Record<string, unknown>, opts: { printed: boolean }) =>
      row({ ...input, printed_at: opts.printed ? '2026-12-08T10:00:00Z' : null }));
    svc.update.mockImplementation(async (_id: string, input: Record<string, unknown>) => row(input));
    svc.markPrinted.mockResolvedValue(row({ printed_at: '2026-12-08T10:00:00Z' }));
  });

  it('regenerates the body from the data until the user edits it', async () => {
    const { result } = await manualEmailLetter();
    expect(result.current.state.body).toContain('a@b.test');
    act(() => result.current.setBody('نص خاص'));
    act(() => result.current.setField('email', 'c@d.test'));
    expect(result.current.state.body).toBe('نص خاص');
    act(() => result.current.regenerateBody());
    expect(result.current.state.body).toContain('c@d.test');
  });

  it('uses the template defaults for subject and recipient', async () => {
    const { result } = await manualEmailLetter();
    expect(result.current.state.recipient).toBe('لمن يهمه الأمر');
    expect(result.current.state.subject).toBe('اعتماد بريد إلكتروني');
  });

  it('requires a valid amount and prints a payment voucher for a manually named recipient', async () => {
    const { result } = renderHook(() => useLetterEditor({ templateKey: 'payment_voucher' }), { wrapper });
    act(() => {
      result.current.setField('payee', 'سالم محمد');
      result.current.setField('purpose', 'سلفة');
      result.current.setField('amount', '-10');
    });
    await act(async () => { await result.current.print(); });
    expect(svc.create).not.toHaveBeenCalled();

    act(() => result.current.setField('amount', '250.50'));
    await act(async () => { await result.current.print(); });
    expect(svc.create).toHaveBeenCalledWith(expect.objectContaining({
      template_key: 'payment_voucher',
      employee_id: null,
      fields: expect.objectContaining({ payee: 'سالم محمد', purpose: 'سلفة', amount: '250.50' }),
    }), { printed: true });
    const doc = document.implementation.createHTMLDocument('');
    printInIframe.mock.calls[0][0].render(doc);
    expect(doc.body.textContent).toContain('سالم محمد');
    expect(doc.body.textContent).toContain('250.50');
    expect(doc.body.textContent).toContain('مائتان وخمسون ريال وخمسون هللة فقط لا غير');
    expect(doc.body.textContent).toContain('توقيع المستلم');
  });

  it('fills a voucher with the selected employee name and ID and preserves the amount', async () => {
    const { result } = renderHook(() => useLetterEditor({ templateKey: 'payment_voucher' }), { wrapper });
    svc.getEmployeeAutofill.mockResolvedValue({ employee: { name: 'سالم', idNumber: '1234567890' }, plate: null, latestApprovedLeave: null });
    act(() => result.current.setField('amount', '100'));
    await act(async () => { await result.current.selectEmployee('employee-1'); });
    expect(result.current.state.fields).toMatchObject({ payee: 'سالم', payeeId: '1234567890', amount: '100' });
    expect(result.current.state.body).toContain('مائة ريال فقط لا غير');
  });

  it('allows editing and regenerating the body of a payment voucher and prints the edited body', async () => {
    const { result } = renderHook(() => useLetterEditor({ templateKey: 'payment_voucher' }), { wrapper });
    act(() => {
      result.current.setField('payee', 'سالم محمد');
      result.current.setField('purpose', 'سلفة');
      result.current.setField('amount', '150');
    });
    expect(result.current.state.body).toContain('مائة وخمسون ريال فقط لا غير');

    act(() => result.current.setBody('نص سند صرف معدل مع ملاحظة إضافية'));
    expect(result.current.state.body).toBe('نص سند صرف معدل مع ملاحظة إضافية');
    expect(result.current.state.bodyEdited).toBe(true);

    await act(async () => { await result.current.print(); });
    expect(svc.create).toHaveBeenCalledWith(expect.objectContaining({
      template_key: 'payment_voucher',
      body: 'نص سند صرف معدل مع ملاحظة إضافية',
    }), { printed: true });

    const { result: regenerated } = renderHook(() => useLetterEditor({ templateKey: 'payment_voucher' }), { wrapper });
    act(() => {
      regenerated.current.setField('payee', 'خالد');
      regenerated.current.setBody('نص يدوي');
    });
    expect(regenerated.current.state.body).toBe('نص يدوي');
    act(() => regenerated.current.regenerateBody());
    expect(regenerated.current.state.body).toContain('اسم المستلم: خالد');
  });

  it('updates the signer in a saved promissory note when a different rider is selected', async () => {
    const { result } = renderHook(() => useLetterEditor({ templateKey: 'promissory_note' }), { wrapper });
    svc.getEmployeeAutofill
      .mockResolvedValueOnce({ employee: { name: 'سالم', idNumber: '1000000001' }, plate: null, latestApprovedLeave: null })
      .mockResolvedValueOnce({ employee: { name: 'خالد', idNumber: '1000000002' }, plate: null, latestApprovedLeave: null });
    await act(async () => { await result.current.selectEmployee('employee-1'); });
    await act(async () => { await result.current.save(); });
    await act(async () => { await result.current.selectEmployee('employee-2'); });
    expect(result.current.state.body).toContain('1000000002');
    expect(result.current.state.body).not.toContain('1000000001');
  });

  it('clears manual employee state when switching to a promissory note and clears voucher employeeId when payee is overwritten', async () => {
    const { result } = renderHook(() => useLetterEditor(), { wrapper });
    act(() => {
      result.current.setManual(true);
      result.current.setEmployeeField('name', 'موظف يدوي');
      result.current.setTemplate('promissory_note');
    });
    expect(result.current.state.manual).toBe(false);
    expect(result.current.state.employee.name).toBe('');

    svc.getEmployeeAutofill.mockResolvedValueOnce({
      employee: { name: 'سالم', idNumber: '1234567890' },
      plate: null,
      latestApprovedLeave: null,
    });
    act(() => result.current.setTemplate('payment_voucher'));
    await act(async () => { await result.current.selectEmployee('employee-1'); });
    expect(result.current.state.employeeId).toBe('employee-1');

    act(() => result.current.setField('payee', 'شخص خارجي'));
    expect(result.current.state.employeeId).toBeNull();
  });

  it('keeps an unedited draft body reactive to field changes after saving', async () => {
    const { result } = await manualEmailLetter();
    await act(async () => { await result.current.save(); });
    act(() => result.current.setField('email', 'updated@b.test'));
    expect(result.current.state.body).toContain('updated@b.test');
  });

  it('creates exactly one letter when print is pressed twice quickly', async () => {
    const { result } = await manualEmailLetter();
    await act(async () => {
      await Promise.all([result.current.print(), result.current.print()]);
    });
    expect(svc.create).toHaveBeenCalledTimes(1);
    expect(svc.create.mock.calls[0][1]).toEqual({ printed: true });
    expect(printInIframe).toHaveBeenCalledTimes(1);
  });

  it('prints with the number the database allocated', async () => {
    const { result } = await manualEmailLetter();
    await act(async () => { await result.current.print(); });
    expect(printInIframe.mock.calls[0][0].title).toBeTruthy();
    const doc = document.implementation.createHTMLDocument('');
    printInIframe.mock.calls[0][0].render(doc);
    expect(doc.body.innerHTML).toContain('2026/0007');
    expect(result.current.state.locked).toBe(true);
  });

  it('keeps the same draft editable when PDF generation fails and downloads it on retry', async () => {
    const { result } = await manualEmailLetter();
    const pdf = new Blob(['%PDF'], { type: 'application/pdf' });
    generateLetterPdfBlob.mockRejectedValueOnce(new Error('PDF conversion failed')).mockResolvedValueOnce(pdf);

    await act(async () => { await result.current.downloadPdf(); });
    expect(result.current.state.saved?.letter_number).toBe('2026/0007');
    expect(result.current.state.locked).toBe(false);
    expect(svc.markPrinted).not.toHaveBeenCalled();
    expect(downloadBlob).not.toHaveBeenCalled();

    await act(async () => { await result.current.downloadPdf(); });
    expect(svc.create).toHaveBeenCalledTimes(1);
    expect(svc.markPrinted).toHaveBeenCalledWith('l1');
    expect(downloadBlob).toHaveBeenCalledWith(pdf, 'letter-2026-0007.pdf');
  });

  it('saves an unprinted letter and then updates it in place', async () => {
    const { result } = await manualEmailLetter();
    await act(async () => { await result.current.save(); });
    expect(svc.create).toHaveBeenCalledWith(expect.objectContaining({ template_key: 'email_approval' }), { printed: false });
    act(() => result.current.setMeta({ subject: 'موضوع معدل' }));
    await act(async () => { await result.current.save(); });
    expect(svc.update).toHaveBeenCalledWith('l1', expect.objectContaining({ subject: 'موضوع معدل' }));
    expect(result.current.state.locked).toBe(false);
  });

  it('marks a saved letter printed on its first print', async () => {
    const { result } = await manualEmailLetter();
    await act(async () => { await result.current.save(); });
    await act(async () => { await result.current.print(); });
    expect(svc.markPrinted).toHaveBeenCalledWith('l1');
    expect(svc.create).toHaveBeenCalledTimes(1);
  });

  it('re-prints a printed letter without writing anything', async () => {
    svc.get.mockResolvedValue(row({ printed_at: '2026-12-01T00:00:00Z' }));
    const { result } = renderHook(() => useLetterEditor({ letterId: 'l1' }), { wrapper });
    await waitFor(() => expect(result.current.state.saved?.id).toBe('l1'));
    expect(result.current.state.locked).toBe(true);
    expect(result.current.state.body).toBe('نص محفوظ');
    await act(async () => { await result.current.print(); });
    expect(svc.create).not.toHaveBeenCalled();
    expect(svc.update).not.toHaveBeenCalled();
    expect(svc.markPrinted).not.toHaveBeenCalled();
    expect(printInIframe).toHaveBeenCalledTimes(1);
  });

  it('ignores edits to a locked letter', async () => {
    svc.get.mockResolvedValue(row({ printed_at: '2026-12-01T00:00:00Z' }));
    const { result } = renderHook(() => useLetterEditor({ letterId: 'l1' }), { wrapper });
    await waitFor(() => expect(result.current.state.locked).toBe(true));
    act(() => result.current.setBody('تعديل'));
    expect(result.current.state.body).toBe('نص محفوظ');
  });

  it('prints an old letter with its frozen letterhead', async () => {
    svc.get.mockResolvedValue(row({ printed_at: '2026-12-01T00:00:00Z' }));
    const { result } = renderHook(() => useLetterEditor({ letterId: 'l1' }), { wrapper });
    await waitFor(() => expect(result.current.state.locked).toBe(true));
    expect(result.current.html).toContain('مدير قديم');
  });

  it('duplicates a printed letter into an unsaved draft that points back to it', async () => {
    svc.get.mockResolvedValue(row({ printed_at: '2026-12-01T00:00:00Z' }));
    const { result } = renderHook(() => useLetterEditor({ letterId: 'l1' }), { wrapper });
    await waitFor(() => expect(result.current.state.locked).toBe(true));
    act(() => result.current.duplicateAsNew());
    expect(result.current.state.saved).toBeNull();
    expect(result.current.state.locked).toBe(false);
    expect(result.current.state.body).toBe('نص محفوظ');
    await act(async () => { await result.current.save(); });
    expect(svc.create).toHaveBeenCalledWith(expect.objectContaining({ source_letter_id: 'l1' }), { printed: false });
    expect(svc.create.mock.calls[0][0].letterhead.managerName).toBe('خالد');
  });

  it('fills template fields from the employee autofill', async () => {
    svc.getEmployeeAutofill.mockResolvedValue({
      employee: { name: 'محمد', idNumber: '24' },
      plate: 'أ ب ج 123',
      latestApprovedLeave: { start: '2026-11-01', end: '2026-11-20' },
    });
    const { result } = renderHook(() => useLetterEditor(), { wrapper });
    act(() => result.current.setTemplate('traffic_authorization'));
    await act(async () => { await result.current.selectEmployee('e1'); });
    expect(result.current.state.fields.plate).toBe('أ ب ج 123');
    expect(result.current.state.body).toContain('محمد');
    act(() => result.current.setTemplate('leave_start'));
    expect(result.current.state.fields).toMatchObject({ leaveStart: '2026-11-01', expectedReturn: '2026-11-20', custody: 'أ ب ج 123' });
    act(() => result.current.setTemplate('absconding_report'));
    expect(result.current.state.fields).toEqual({ plate: 'أ ب ج 123' });
    expect(result.current.state.body.match(/أ ب ج 123/g)).toHaveLength(1);
  });

  it('drops the greeting for a promissory note and restores it for a letter', () => {
    const { result } = renderHook(() => useLetterEditor(), { wrapper });
    act(() => result.current.setTemplate('promissory_note'));
    expect(result.current.state.salutation).toBe('');
    expect(result.current.state.recipient).toBe('');
    act(() => result.current.setTemplate('email_approval'));
    expect(result.current.state.salutation).toBe('السلام عليكم ورحمة الله وبركاته');
  });

  it('keeps the draft when printing fails to save', async () => {
    svc.create.mockRejectedValueOnce(new Error('denied'));
    const { result } = await manualEmailLetter();
    await act(async () => { await result.current.print(); });
    expect(printInIframe).not.toHaveBeenCalled();
    expect(result.current.state.saved).toBeNull();
    expect(result.current.state.busy).toBe(false);
  });

  it('does not save, print or download while the letterhead is still loading', async () => {
    letterheadState.ready = false;
    const { result } = await manualEmailLetter();
    await act(async () => {
      await result.current.print();
      await result.current.downloadPdf();
      await result.current.save();
    });
    expect(svc.create).not.toHaveBeenCalled();
    expect(printInIframe).not.toHaveBeenCalled();
    expect(generateLetterPdfBlob).not.toHaveBeenCalled();
  });

  it('refreshes the letterhead of an unprinted draft on its next save', async () => {
    svc.create.mockImplementationOnce(async (input: Record<string, unknown>) =>
      row({ ...input, letterhead: { managerName: 'مدير قديم', managerTitle: 'م', stampPath: null, signaturePath: null } }));
    const { result } = await manualEmailLetter();
    await act(async () => { await result.current.save(); });
    await act(async () => { await result.current.save(); });
    expect(svc.update.mock.calls[0][1].letterhead.managerName).toBe('خالد');
    expect(result.current.html).toContain('خالد');
  });
});
