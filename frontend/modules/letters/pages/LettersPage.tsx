import { useCallback, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Ban, CalendarClock, Eye, EyeOff, FileSignature, Files } from 'lucide-react';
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

type PageTab = 'new' | 'saved';
const isLettersTab = (value: string | null): value is PageTab => value === 'new' || value === 'saved';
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

/**
 * The template cards sit in a column at the inline end (the left in Arabic) beside
 * the letter: the letterhead notice, a card with the toolbar and the live preview,
 * then the letter's fields. Below `xl` the cards stack above the letter.
 */
function LetterWorkspace({
  editor,
  canEdit,
  onNewLetter,
}: Readonly<{ editor: LetterEditor; canEdit: boolean; onNewLetter: () => void }>) {
  const { t } = useTranslation();
  const employeeOptions = useEmployeeOptions(true);
  const [previewOpen, setPreviewOpen] = useState(false);

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px] 2xl:grid-cols-[minmax(0,1fr)_420px]">
      <TemplatePicker
        className="xl:col-start-2 xl:row-start-1"
        value={editor.state.templateKey}
        onChange={editor.setTemplate}
        disabled={!canEdit || editor.state.locked}
      />
      <div className="flex min-w-0 flex-col gap-4 xl:col-start-1 xl:row-start-1">
        {editor.letterhead.loading || editor.letterhead.error ? null : (
          <LetterheadWarning missing={editor.letterhead.missing} failedImages={editor.letterhead.failedImages} />
        )}
        <Card className="ds-section">
          <CardContent className="flex flex-col gap-4 p-4 sm:p-5">
            <LetterToolbar editor={editor} canEdit={canEdit} employeeOptions={employeeOptions} onNewLetter={onNewLetter} />
            <Button
              type="button"
              variant="outline"
              className="gap-1.5 lg:hidden"
              aria-expanded={previewOpen}
              onClick={() => setPreviewOpen((open) => !open)}
            >
              {previewOpen ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
              {previewOpen ? t('letterHidePreview') : t('letterPreview')}
            </Button>
            <div className={previewOpen ? 'block' : 'hidden lg:block'}>
              <LetterPreview html={editor.html} />
            </div>
          </CardContent>
        </Card>
        <Card className="ds-section">
          <CardContent className="p-4 sm:p-5">
            <LetterEditorForm editor={editor} canEdit={canEdit} />
          </CardContent>
        </Card>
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
  onNewLetter: () => void;
  onOpenLetter: (letterId: string) => void;
}

/**
 * Owns the editor above the tabs: TabsContent unmounts inactive panels, so a draft
 * kept inside the «خطاب جديد» panel would be lost on a visit to «المحفوظة».
 */
function LettersTabs({ init, tab, onTabChange, canView, canEdit, onNewLetter, onOpenLetter }: Readonly<LettersTabsProps>) {
  const { t } = useTranslation();
  const editor = useLetterEditor(init);
  return (
    <Tabs value={tab} onValueChange={onTabChange}>
      <TabsList>
        <TabsTrigger value="new">{t('lettersTabNew')}</TabsTrigger>
        <TabsTrigger value="saved">{t('lettersTabSaved')}</TabsTrigger>
      </TabsList>

      <TabsContent value="new">
        <LetterWorkspace editor={editor} canEdit={canEdit} onNewLetter={onNewLetter} />
      </TabsContent>

      <TabsContent value="saved">
        <Card className="ds-section overflow-hidden">
          <CardContent className="p-0">
            <SavedLettersTable canView={canView} canEdit={canEdit} onOpen={onOpenLetter} />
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
    <div className="flex w-full max-w-[1400px] flex-col gap-4" dir={isRTL ? 'rtl' : 'ltr'}>
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <FileSignature size={20} aria-hidden />
        </div>
        <div>
          <h1 className="page-title">{t('lettersTitle')}</h1>
          <p className="page-subtitle">{t('lettersSubtitle')}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <SummaryMetricCard icon={CalendarClock} label={t('lettersStatMonth')} value={metric(stats.data?.thisMonth)} tone="primary" loading={stats.isLoading} />
        <SummaryMetricCard icon={Files} label={t('lettersStatTotal')} value={metric(stats.data?.total)} tone="info" loading={stats.isLoading} />
        <SummaryMetricCard icon={Ban} label={t('lettersStatCancelled')} value={metric(stats.data?.cancelled)} tone="destructive" loading={stats.isLoading} />
      </div>

      <LettersTabs
        key={`${letterId ?? 'draft'}:${resetCount}`}
        init={init}
        tab={tab}
        onTabChange={onTabChange}
        canView={permissions.can_view}
        canEdit={permissions.can_edit}
        onNewLetter={newLetter}
        onOpenLetter={openLetter}
      />
    </div>
  );
}
