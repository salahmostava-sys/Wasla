import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { letterService, type LetterDraftInput, type LetterEmployeeAutofill, type LetterRow } from '@services/letterService';
import { useAuthQueryGate, authQueryUserId } from '@shared/hooks/useAuthQueryGate';
import { useToast } from '@shared/hooks/use-toast';
import { getErrorMessage } from '@shared/lib/query';
import { logError } from '@shared/lib/logger';
import { printInIframe } from '@shared/lib/printing';
import { buildLetterHTML, buildLetterPrintParts } from '../lib/buildLetterHTML';
import { formatIsoDateNumeric } from '../lib/letterDates';
import { downloadBlob, generateLetterPdfBlob, letterPdfFileName } from '../lib/letterPdf';
import { buildLetterBody, DEFAULT_SALUTATION, LETTER_TEMPLATES } from '../lib/letterTemplates';
import { paymentAmountInWords } from '../lib/paymentAmountInWords';
import { lettersQueryKeys } from '../lib/queryKeys';
import type {
  LetterDocument,
  LetterEmployeeData,
  LetterFieldValues,
  LetterheadSnapshot,
  LetterTemplateKey,
} from '../types/letter.types';
import { asLetterheadSnapshot } from '../lib/letterheadStatus';
import { letterErrorKey } from '../lib/letterErrors';
import { useLetterhead, type UseLetterheadResult } from './useLetterhead';

export interface LetterEditorInit {
  employeeId?: string | null;
  templateKey?: LetterTemplateKey | null;
  letterId?: string | null;
}

export interface LetterEditorState {
  templateKey: LetterTemplateKey;
  employeeId: string | null;
  manual: boolean;
  employee: LetterEmployeeData;
  fields: LetterFieldValues;
  date: string;
  recipient: string;
  salutation: string;
  subject: string;
  body: string;
  bodyEdited: boolean;
  saved: LetterRow | null;
  sourceLetterId: string | null;
  /** Printed or cancelled: read-only, re-print only. */
  locked: boolean;
  busy: boolean;
  autofillLoading: boolean;
}

type MetaPatch = Partial<Pick<LetterEditorState, 'date' | 'recipient' | 'salutation' | 'subject'>>;

interface Draft {
  templateKey: LetterTemplateKey;
  employeeId: string | null;
  manual: boolean;
  manualEmployee: LetterEmployeeData;
  autofill: LetterEmployeeAutofill | null;
  fieldEdits: LetterFieldValues;
  date: string;
  recipient: string;
  salutation: string;
  subject: string;
  bodyDraft: string;
  bodyEdited: boolean;
  saved: LetterRow | null;
  sourceLetterId: string | null;
}

const DEFAULT_TEMPLATE: LetterTemplateKey = 'traffic_authorization';
const EMPTY_EMPLOYEE: LetterEmployeeData = { name: '' };

const today = () => format(new Date(), 'yyyy-MM-dd');

function defaultFieldValues(templateKey: LetterTemplateKey): LetterFieldValues {
  const out: LetterFieldValues = {};
  for (const field of LETTER_TEMPLATES[templateKey].fields) {
    if (field.defaultValue !== undefined) out[field.key] = field.defaultValue;
  }
  return out;
}

function initialDraft(templateKey: LetterTemplateKey = DEFAULT_TEMPLATE): Draft {
  const template = LETTER_TEMPLATES[templateKey];
  return {
    templateKey,
    employeeId: null,
    manual: false,
    manualEmployee: EMPTY_EMPLOYEE,
    autofill: null,
    fieldEdits: defaultFieldValues(templateKey),
    date: today(),
    recipient: template.defaultRecipient,
    salutation: template.defaultSalutation ?? DEFAULT_SALUTATION,
    subject: template.defaultSubject,
    bodyDraft: '',
    bodyEdited: false,
    saved: null,
    sourceLetterId: null,
  };
}

const isLocked = (d: Draft) => Boolean(d.saved && (d.saved.printed_at || d.saved.status === 'cancelled'));

/** Field values Wasla can fill for a template from the employee's records. */
function prefillFields(key: LetterTemplateKey, autofill: LetterEmployeeAutofill | null): LetterFieldValues {
  if (!autofill) return {};
  const has = (field: string) => LETTER_TEMPLATES[key].fields.some((f) => f.key === field);
  const out: LetterFieldValues = {};
  const { plate, latestApprovedLeave: leave, employee } = autofill;
  if (key === 'payment_voucher') return { payee: employee.name, payeeId: employee.idNumber ?? '' };
  if (plate && has('plate')) out.plate = plate;
  if (plate && has('custody')) out.custody = plate;
  if (leave && has('leaveStart')) out.leaveStart = leave.start;
  if (leave && has('expectedReturn')) out.expectedReturn = leave.end;
  if (leave && has('leavePeriod')) {
    out.leavePeriod = `من ${formatIsoDateNumeric(leave.start)} إلى ${formatIsoDateNumeric(leave.end)}`;
  }
  if (employee.email && has('email')) out.email = employee.email;
  return out;
}

/** Template field values stored in a letter row (everything but the employee snapshot). */
function storedFieldValues(fields: Record<string, unknown>): LetterFieldValues {
  const out: LetterFieldValues = {};
  for (const [key, value] of Object.entries(fields)) {
    if (key !== 'employee' && typeof value === 'string') out[key] = value;
  }
  return out;
}

function storedEmployee(fields: Record<string, unknown>): LetterEmployeeData {
  const employee = fields.employee;
  if (employee && typeof employee === 'object' && typeof (employee as LetterEmployeeData).name === 'string') {
    return employee as LetterEmployeeData;
  }
  return EMPTY_EMPLOYEE;
}

function draftFromRow(row: LetterRow): Draft {
  return {
    templateKey: row.template_key,
    employeeId: row.employee_id,
    manual: row.template_key !== 'payment_voucher',
    manualEmployee: storedEmployee(row.fields),
    autofill: null,
    fieldEdits: storedFieldValues(row.fields),
    date: row.letter_date,
    recipient: row.recipient ?? '',
    salutation: row.salutation ?? '',
    subject: row.subject,
    bodyDraft: row.body,
    bodyEdited: true,
    saved: row,
    sourceLetterId: row.source_letter_id,
  };
}

function documentFromRow(row: LetterRow): LetterDocument {
  return {
    number: row.letter_number,
    date: row.letter_date,
    recipient: row.recipient ?? '',
    salutation: row.salutation ?? '',
    subject: row.subject,
    body: row.body,
    cancelled: row.status === 'cancelled',
    companySigned: isCompanySigned(row.template_key),
    templateKey: row.template_key,
  };
}

/** Unknown keys (a template removed from code) stay company-signed. */
function isCompanySigned(key: string): boolean {
  return LETTER_TEMPLATES[key as LetterTemplateKey]?.companySigned !== false;
}

const EMPTY_SNAPSHOT: LetterheadSnapshot = { managerName: '', managerTitle: '', stampPath: null, signaturePath: null };

export function useLetterEditor(init: LetterEditorInit = {}) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);

  const [draft, setDraft] = useState<Draft>(() => initialDraft(init.templateKey ?? DEFAULT_TEMPLATE));
  const [busy, setBusy] = useState(false);
  const [autofillLoading, setAutofillLoading] = useState(false);
  const autofillRequest = useRef(0);
  const outputInFlight = useRef(false);

  const locked = isLocked(draft);
  // Only a printed/cancelled letter is pinned to the letterhead it was issued with;
  // an unprinted draft follows the live letterhead until its first print.
  const lockedSnapshot = locked && draft.saved ? asLetterheadSnapshot(draft.saved.letterhead) : null;
  const letterheadInfo: UseLetterheadResult = useLetterhead(lockedSnapshot);
  const { branding, letterhead, images, ready: letterheadReady } = letterheadInfo;
  const employee = draft.manual ? draft.manualEmployee : (draft.autofill?.employee ?? EMPTY_EMPLOYEE);
  const fields = useMemo(
    () => ({ ...prefillFields(draft.templateKey, draft.autofill), ...draft.fieldEdits }),
    [draft.templateKey, draft.autofill, draft.fieldEdits],
  );
  const generatedBody = useMemo(
    () => buildLetterBody(draft.templateKey, employee, fields, { nameAr: branding.nameAr }),
    [draft.templateKey, employee, fields, branding.nameAr],
  );
  const isPaymentVoucher = draft.templateKey === 'payment_voucher';
  const body = draft.bodyEdited ? draft.bodyDraft : generatedBody;

  const html = useMemo(
    () =>
      buildLetterHTML(
        {
          number: draft.saved?.letter_number ?? null,
          date: draft.date,
          recipient: draft.recipient,
          salutation: draft.salutation,
          subject: draft.subject,
          body,
          cancelled: draft.saved?.status === 'cancelled',
          companySigned: isCompanySigned(draft.templateKey),
          templateKey: draft.templateKey,
        },
        branding,
        letterhead,
        images,
      ),
    [draft.saved, draft.date, draft.recipient, draft.salutation, draft.subject, body, draft.templateKey, branding, letterhead, images],
  );

  /** Applies an edit unless the letter is locked. */
  const edit = useCallback((fn: (d: Draft) => Draft) => {
    if (!outputInFlight.current) setDraft((d) => (isLocked(d) ? d : fn(d)));
  }, []);

  const invalidateLetters = useCallback(
    () => queryClient.invalidateQueries({ queryKey: lettersQueryKeys.all(uid) }),
    [queryClient, uid],
  );

  const fail = useCallback(
    (titleKey: string, error: unknown) => {
      logError(`[letters] ${titleKey}`, error);
      const known = letterErrorKey(error);
      toast({ title: t(titleKey), description: known ? t(known) : getErrorMessage(error), variant: 'destructive' });
    },
    [t, toast],
  );

  // ── Loading a saved letter / preselected employee ─────────────────────────
  const loadedLetterId = useRef<string | null>(null);
  useEffect(() => {
    const id = init.letterId;
    if (!id || loadedLetterId.current === id) return;
    loadedLetterId.current = id;
    letterService
      .get(id)
      .then((row) => setDraft(draftFromRow(row)))
      .catch((error: unknown) => fail('letterLoadError', error));
  }, [init.letterId, fail]);

  const selectEmployee = useCallback(
    async (employeeId: string | null) => {
      if (locked || outputInFlight.current) return;
      const request = ++autofillRequest.current;
      setDraft((d) => {
        if (isLocked(d)) return d;
        if (d.templateKey === 'promissory_note') {
          return { ...d, employeeId, manual: false, autofill: null, bodyEdited: d.employeeId === employeeId && d.bodyEdited };
        }
        if (d.templateKey !== 'payment_voucher') return { ...d, employeeId, manual: false, autofill: null };
        if (employeeId !== null) return { ...d, employeeId, manual: false, autofill: null };
        const fieldEdits = { ...d.fieldEdits };
        delete fieldEdits.payee;
        delete fieldEdits.payeeId;
        return { ...d, employeeId: null, manual: false, autofill: null, fieldEdits };
      });
      setAutofillLoading(Boolean(employeeId));
      if (!employeeId) return;
      try {
        const autofill = await letterService.getEmployeeAutofill(employeeId);
        if (request !== autofillRequest.current) return;
        setDraft((d) => {
          if (isLocked(d) || d.employeeId !== employeeId) return d;
          if (d.templateKey !== 'payment_voucher') return { ...d, autofill };
          const fieldEdits = { ...d.fieldEdits };
          delete fieldEdits.payee;
          delete fieldEdits.payeeId;
          return { ...d, autofill, fieldEdits };
        });
      } catch (error) {
        if (request === autofillRequest.current) fail('letterAutofillError', error);
      } finally {
        if (request === autofillRequest.current) setAutofillLoading(false);
      }
    },
    [locked, fail],
  );

  const preselectedEmployee = useRef(false);
  useEffect(() => {
    if (preselectedEmployee.current || init.letterId || !init.employeeId) return;
    preselectedEmployee.current = true;
    void selectEmployee(init.employeeId);
  }, [init.employeeId, init.letterId, selectEmployee]);

  // ── Editing ───────────────────────────────────────────────────────────────
  const setTemplate = useCallback(
    (templateKey: LetterTemplateKey) =>
      edit((d) => {
        const clearUnloadedEmployee = Boolean(d.employeeId && !d.autofill);
        const disallowsManual = templateKey === 'payment_voucher' || templateKey === 'promissory_note';
        return {
          ...d,
          templateKey,
          employeeId: clearUnloadedEmployee ? null : d.employeeId,
          manual: disallowsManual ? false : d.manual,
          fieldEdits: defaultFieldValues(templateKey),
          recipient: LETTER_TEMPLATES[templateKey].defaultRecipient,
          salutation: LETTER_TEMPLATES[templateKey].defaultSalutation ?? DEFAULT_SALUTATION,
          subject: LETTER_TEMPLATES[templateKey].defaultSubject,
          bodyEdited: false,
        };
      }),
    [edit],
  );

  const setManual = useCallback(
    (manual: boolean) =>
      edit((d) => ({
        ...d,
        manual,
        employeeId: manual ? null : d.employeeId,
        manualEmployee: manual && d.autofill ? d.autofill.employee : d.manualEmployee,
      })),
    [edit],
  );

  const setEmployeeField = useCallback(
    (key: keyof LetterEmployeeData, value: string) =>
      edit((d) => ({ ...d, manualEmployee: { ...d.manualEmployee, [key]: value } })),
    [edit],
  );

  const setField = useCallback(
    (key: string, value: string) =>
      edit((d) => ({
        ...d,
        employeeId: d.templateKey === 'payment_voucher' && (key === 'payee' || key === 'payeeId') ? null : d.employeeId,
        fieldEdits: { ...d.fieldEdits, [key]: value },
      })),
    [edit],
  );

  const setMeta = useCallback((patch: MetaPatch) => edit((d) => ({ ...d, ...patch })), [edit]);

  const setBody = useCallback(
    (value: string) => edit((d) => ({ ...d, bodyDraft: value, bodyEdited: true })),
    [edit],
  );

  const regenerateBody = useCallback(() => edit((d) => ({ ...d, bodyEdited: false })), [edit]);

  // ── Persisting ────────────────────────────────────────────────────────────
  const draftInput = (): LetterDraftInput => ({
    template_key: draft.templateKey,
    employee_id: draft.employeeId,
    letter_date: draft.date,
    recipient: draft.recipient,
    salutation: draft.salutation,
    subject: draft.subject,
    body,
    fields: { ...fields, employee: isPaymentVoucher ? EMPTY_EMPLOYEE : employee },
    // Only reached once the letterhead query settled; null there means none is set up.
    letterhead: letterhead ?? EMPTY_SNAPSHOT,
    source_letter_id: draft.sourceLetterId,
  });

  const storeRow = (row: LetterRow) => {
    setDraft((d) => ({ ...d, saved: row, bodyDraft: row.body }));
    void invalidateLetters();
  };

  const persistDraft = () => draft.saved
    ? letterService.update(draft.saved.id, draftInput())
    : letterService.create(draftInput(), { printed: false });

  const canPersistVoucher = () => {
    if (!isPaymentVoucher || locked) return true;
    if (fields.payee?.trim() && fields.purpose?.trim() && draft.date && paymentAmountInWords(fields.amount)) {
      return true;
    }
    toast({ title: t('letterVoucherRequired'), variant: 'destructive' });
    return false;
  };

  const save = async () => {
    if (locked || !letterheadReady || autofillLoading || outputInFlight.current || !canPersistVoucher()) return;
    outputInFlight.current = true;
    setBusy(true);
    try {
      const row = await persistDraft();
      storeRow(row);
      toast({ title: t('letterSaved'), description: row.letter_number });
    } catch (error) {
      fail('letterSaveError', error);
    } finally {
      outputInFlight.current = false;
      setBusy(false);
    }
  };

  /** Saves pending changes and marks the letter printed; returns the row to render. */
  const persistForOutput = async (): Promise<LetterRow> => {
    if (locked && draft.saved) return draft.saved;
    const input = draftInput();
    let row: LetterRow;
    if (draft.saved) {
      row = await letterService.update(draft.saved.id, input);
      if (!row.printed_at) row = await letterService.markPrinted(draft.saved.id);
    } else {
      row = await letterService.create(input, { printed: true });
    }
    storeRow(row);
    return row;
  };

  const renderArgs = (row: LetterRow) =>
    [documentFromRow(row), branding, asLetterheadSnapshot(row.letterhead) ?? letterhead, images] as const;

  /** Runs one print/PDF at a time; a second press while one is pending is ignored. */
  const output = async (errorKey: string, run: () => Promise<void>) => {
    if (!letterheadReady || autofillLoading || outputInFlight.current || !canPersistVoucher()) return;
    outputInFlight.current = true;
    setBusy(true);
    try {
      await run();
    } catch (error) {
      fail(errorKey, error);
    } finally {
      outputInFlight.current = false;
      setBusy(false);
    }
  };

  const print = () =>
    output('letterPrintError', async () => {
      const row = await persistForOutput();
      const { title, css, bodyHtml } = buildLetterPrintParts(...renderArgs(row));
      printInIframe({
        title,
        css,
        render: (doc) => {
          doc.body.innerHTML = bodyHtml;
        },
      });
    });

  const downloadPdf = () =>
    output('letterPdfError', async () => {
      const saved = draft.saved;
      const row = locked && saved ? saved : await persistDraft();
      if (!locked) storeRow(row);
      const blob = await generateLetterPdfBlob(buildLetterHTML(...renderArgs(row)));
      if (!locked && !row.printed_at) storeRow(await letterService.markPrinted(row.id));
      downloadBlob(blob, letterPdfFileName(row.letter_number));
    });

  const cancelLetter = async (): Promise<boolean> => {
    const saved = draft.saved;
    if (!saved || saved.status === 'cancelled' || outputInFlight.current) return false;
    outputInFlight.current = true;
    setBusy(true);
    try {
      await letterService.cancel(saved.id);
      const row = await letterService.get(saved.id);
      setDraft((d) => ({ ...d, saved: row }));
      void invalidateLetters();
      toast({ title: t('letterCancelled'), description: row.letter_number });
      return true;
    } catch (error) {
      fail('letterCancelError', error);
      return false;
    } finally {
      outputInFlight.current = false;
      setBusy(false);
    }
  };

  const duplicateAsNew = useCallback(() => {
    if (outputInFlight.current) return;
    setDraft((d) => ({
      ...d,
      saved: null,
      sourceLetterId: d.saved?.id ?? d.sourceLetterId,
      date: today(),
      bodyDraft: d.bodyEdited ? d.bodyDraft : d.saved?.body ?? d.bodyDraft,
      bodyEdited: true,
    }));
  }, []);

  const reset = useCallback(() => {
    if (outputInFlight.current) return;
    autofillRequest.current += 1;
    setAutofillLoading(false);
    setDraft(initialDraft(DEFAULT_TEMPLATE));
  }, []);

  const state: LetterEditorState = {
    templateKey: draft.templateKey,
    employeeId: draft.employeeId,
    manual: draft.manual,
    employee,
    fields,
    date: draft.date,
    recipient: draft.recipient,
    salutation: draft.salutation,
    subject: draft.subject,
    body,
    bodyEdited: draft.bodyEdited,
    saved: draft.saved,
    sourceLetterId: draft.sourceLetterId,
    locked,
    busy,
    autofillLoading,
  };

  return {
    state,
    html,
    letterhead: letterheadInfo,
    setTemplate,
    selectEmployee,
    setManual,
    setEmployeeField,
    setField,
    setMeta,
    setBody,
    regenerateBody,
    save,
    print,
    downloadPdf,
    cancelLetter,
    duplicateAsNew,
    reset,
  };
}
