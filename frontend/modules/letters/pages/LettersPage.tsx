import { PageHeader } from '@shared/components/layout/PageScaffold';
import { useCallback, useMemo, useReducer, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Ban, CalendarClock, Eye, EyeOff, FileSignature, Files, Stamp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { employeeService } from '@services/employeeService';
import { useLanguage } from '@app/providers/LanguageContext';
import { PageAccessDeniedState } from '@shared/components/PageAccessState';
import { SummaryMetricCard } from '@shared/components/SummaryMetricCard';
import { Button } from '@shared/components/ui/button';
import { Card, CardContent } from '@shared/components/ui/card';
import { SkeletonPage } from '@shared/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@shared/components/ui/tabs';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { usePermissions } from '@shared/hooks/usePermissions';
import { useUrlTab } from '@shared/hooks/useUrlTab';
import { defaultQueryRetry } from '@shared/lib/query';
import { LetterEditorForm, LetterToolbar, type LetterEditor } from '../components/LetterEditorForm';
import { LetterheadWarning } from '../components/LetterheadWarning';
import { LetterPreview } from '../components/LetterPreview';
import { SavedLettersTable } from '../components/SavedLettersTable';
import { TemplatePicker } from '../components/TemplatePicker';
import { useLetterEditor, type LetterEditorInit } from '../hooks/useLetterEditor';
import { useLetterStats } from '../hooks/useLettersList';
import { lettersQueryKeys } from '../lib/queryKeys';
import { LETTER_TEMPLATE_KEYS, type LetterTemplateKey } from '../types/letter.types';

type PageTab = 'new' | 'saved' | 'approvals';
const isLettersTab = (value: string | null): value is PageTab =>
  value === 'new' || value === 'saved' || value === 'approvals';
const isTemplateKey = (value: string | null): value is LetterTemplateKey =>
  value !== null && (LETTER_TEMPLATE_KEYS as readonly string[]).includes(value);

/** Deep-link params: `?employee=<id>&template=<key>` or `?letter=<id>`. */
const LINK_PARAMS = ['letter', 'employee', 'template'] as const;

function useEmployeeOptions(enabled: boolean) {
  const { enabled: authEnabled, userId } = useAuthQueryGate();
  const query = useQuery({
    queryKey: lettersQueryKeys.employees(authQueryUserId(userId)),
    queryFn: () => employeeService.getActiveEmployees(),
    enabled: authEnabled && enabled,
    retry: defaultQueryRetry,
    staleTime: 300_000,
  });
  return useMemo(() => (query.data ?? []).map((employee) => ({ value: employee.id, label: employee.name })), [query.data]);
}

/** The letterhead notice, once the letterhead has loaded without an error. */
function LetterheadNotice({ letterhead }: Readonly<{ letterhead: LetterEditor['letterhead'] }>) {
  if (letterhead.loading || letterhead.error) return null;
  return <LetterheadWarning missing={letterhead.missing} failedImages={letterhead.failedImages} />;
}

const togglePreviewState = (open: boolean) => !open;

/** The live preview: always shown from `lg`, behind a show/hide button on smaller screens. */
function PreviewPanel({ html }: Readonly<{ html: string }>) {
  const { t } = useTranslation();
  const [previewOpen, togglePreview] = useReducer(togglePreviewState, false);
  const toggle = previewOpen
    ? { Icon: EyeOff, label: t('letterHidePreview'), frameClass: 'block' }
    : { Icon: Eye, label: t('letterPreview'), frameClass: 'hidden lg:block' };
  return (
    <>
      <Button type="button" variant="outline" className="gap-1.5 lg:hidden" aria-expanded={previewOpen} onClick={togglePreview}>
        <toggle.Icon size={16} aria-hidden />
        {toggle.label}
      </Button>
      <div className={toggle.frameClass}>
        <LetterPreview html={html} />
      </div>
    </>
  );
}

interface WorkspaceProps {
  editor: LetterEditor;
  canEdit: boolean;
  canApprove: boolean;
  onNewLetter: () => void;
}

/** The toolbar row above the live preview, in one card. */
function ToolbarCard({ editor, canEdit, canApprove, onNewLetter, employeeOptions }: Readonly<WorkspaceProps & { employeeOptions: ReturnType<typeof useEmployeeOptions> }>) {
  return (
    <Card className="ds-section">
      <CardContent className="flex flex-col gap-4 p-4 sm:p-5">
        <LetterToolbar editor={editor} canEdit={canEdit} canApprove={canApprove} employeeOptions={employeeOptions} onNewLetter={onNewLetter} />
        <PreviewPanel html={editor.html} />
      </CardContent>
    </Card>
  );
}

/** The letter's fields, under the preview. */
function FieldsCard({ editor, canEdit, employeeOptions }: Readonly<Omit<WorkspaceProps, 'onNewLetter' | 'canApprove'> & { employeeOptions: ReturnType<typeof useEmployeeOptions> }>) {
  return (
    <Card className="ds-section">
      <CardContent className="p-4 sm:p-5">
        <LetterEditorForm editor={editor} canEdit={canEdit} employeeOptions={employeeOptions} />
      </CardContent>
    </Card>
  );
}

/**
 * The template cards sit in a column at the inline end (the left in Arabic) beside
 * the letter: the letterhead notice, a card with the toolbar and the live preview,
 * then the letter's fields. Below `xl` the cards stack above the letter.
 */
function LetterWorkspace({ editor, canEdit, canApprove, onNewLetter }: Readonly<WorkspaceProps>) {
  const employeeOptions = useEmployeeOptions(true);
  const pickerDisabled = !canEdit || editor.state.locked || editor.state.busy;
  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_310px] 2xl:grid-cols-[minmax(0,1fr)_360px]">
      <TemplatePicker
        className="xl:col-start-2 xl:row-start-1"
        value={editor.state.templateKey}
        onChange={editor.setTemplate}
        disabled={pickerDisabled}
      />
      <div className="flex min-w-0 flex-col gap-4 xl:col-start-1 xl:row-start-1">
        <LetterheadNotice letterhead={editor.letterhead} />
        <ToolbarCard editor={editor} canEdit={canEdit} canApprove={canApprove} onNewLetter={onNewLetter} employeeOptions={employeeOptions} />
        <FieldsCard editor={editor} canEdit={canEdit} employeeOptions={employeeOptions} />
      </div>
    </div>
  );
}

interface LettersTabsProps {
  init: LetterEditorInit;
  tab: PageTab;
  onTabChange: (tab: string) => void;
  canView: boolean;
  canEdit: boolean;
  canApprove: boolean;
  pendingStampCount: number;
  onNewLetter: () => void;
  onOpenLetter: (letterId: string) => void;
}

/**
 * Owns the editor above the tabs: TabsContent unmounts inactive panels, so a draft
 * kept inside the «خطاب جديد» panel would be lost on a visit to «المحفوظة».
 */
function LettersTabs({
  init,
  tab,
  onTabChange,
  canView,
  canEdit,
  canApprove,
  pendingStampCount,
  onNewLetter,
  onOpenLetter,
}: Readonly<LettersTabsProps>) {
  const { t } = useTranslation();
  const editor = useLetterEditor(init);
  return (
    <Tabs value={tab} onValueChange={onTabChange}>
      <TabsList>
        <TabsTrigger value="new">{t('lettersTabNew')}</TabsTrigger>
        <TabsTrigger value="saved">{t('lettersTabSaved')}</TabsTrigger>
        <TabsTrigger value="approvals" className="gap-1.5">
          <span>{t('lettersTabApprovals')}</span>
          {pendingStampCount > 0 ? (
            <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-warning/20 px-1.5 text-xs font-semibold tabular-nums text-warning">
              {pendingStampCount}
            </span>
          ) : null}
        </TabsTrigger>
      </TabsList>

      <TabsContent value="new">
        <LetterWorkspace editor={editor} canEdit={canEdit} canApprove={canApprove} onNewLetter={onNewLetter} />
      </TabsContent>

      <TabsContent value="saved">
        <Card className="ds-section overflow-hidden">
          <CardContent className="p-0">
            <SavedLettersTable
              canView={canView}
              canEdit={canEdit}
              canApprove={canApprove}
              onOpen={onOpenLetter}
              onStatusChanged={editor.refreshSavedIfMatches}
            />
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="approvals">
        <Card className="ds-section overflow-hidden">
          <CardContent className="p-0">
            <SavedLettersTable
              canView={canView}
              canEdit={canEdit}
              canApprove={canApprove}
              mode="pending_stamp"
              onOpen={onOpenLetter}
              onStatusChanged={editor.refreshSavedIfMatches}
            />
          </CardContent>
        </Card>
      </TabsContent>
    </Tabs>
  );
}

export default function LettersPage() {
  const { t } = useTranslation();
  const { isRTL } = useLanguage();
  const { authLoading } = useAuthQueryGate();
  const { permissions, loading: permissionsLoading } = usePermissions('letters');
  const { tab, onTabChange } = useUrlTab(isLettersTab, 'new', { replace: false });
  const [searchParams, setSearchParams] = useSearchParams();
  const [resetCount, setResetCount] = useState(0);
  const stats = useLetterStats(permissions.can_view);

  const letterId = searchParams.get('letter');
  const employeeId = searchParams.get('employee');
  const templateParam = searchParams.get('template');
  const init = useMemo<LetterEditorInit>(
    () => ({ letterId, employeeId, templateKey: isTemplateKey(templateParam) ? templateParam : null }),
    [letterId, employeeId, templateParam],
  );

  const openLetter = useCallback(
    (id: string) =>
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const key of LINK_PARAMS) next.delete(key);
          next.delete('tab');
          next.set('letter', id);
          return next;
        },
        { replace: false },
      ),
    [setSearchParams],
  );

  const newLetter = useCallback(() => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const key of LINK_PARAMS) next.delete(key);
        return next;
      },
      { replace: false },
    );
    setResetCount((count) => count + 1);
  }, [setSearchParams]);

  if (authLoading || permissionsLoading) return <SkeletonPage label={t('loading')} />;
  if (!permissions.can_view) return <PageAccessDeniedState message={t('lettersAccessDenied')} />;

  const metric = (value: number | undefined) => (value ?? 0).toLocaleString('en-US');

  return (
    <div className="ds-page-stack w-full" dir={isRTL ? 'rtl' : 'ltr'}>
      <PageHeader
        title={<><FileSignature aria-hidden />{t('lettersTitle')}</>}
        description={t('lettersSubtitle')}
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryMetricCard icon={CalendarClock} label={t('lettersStatMonth')} value={metric(stats.data?.thisMonth)} tone="primary" loading={stats.isLoading} />
        <SummaryMetricCard icon={Files} label={t('lettersStatTotal')} value={metric(stats.data?.total)} tone="info" loading={stats.isLoading} />
        <SummaryMetricCard icon={Stamp} label={t('lettersStatPendingStamp')} value={metric(stats.data?.pendingStamp)} tone="warning" loading={stats.isLoading} />
        <SummaryMetricCard icon={Ban} label={t('lettersStatCancelled')} value={metric(stats.data?.cancelled)} tone="destructive" loading={stats.isLoading} />
      </div>

      <LettersTabs
        key={`${letterId ?? 'draft'}:${resetCount}`}
        init={init}
        tab={tab}
        onTabChange={onTabChange}
        canView={permissions.can_view}
        canEdit={permissions.can_edit}
        canApprove={Boolean(permissions.can_approve)}
        pendingStampCount={stats.data?.pendingStamp ?? 0}
        onNewLetter={newLetter}
        onOpenLetter={openLetter}
      />
    </div>
  );
}
