import { useEffect, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@shared/components/ui/popover';
import { Checkbox } from '@shared/components/ui/checkbox';
import { useToast } from '@shared/hooks/use-toast';
import { employeeService } from '@services/employeeService';
import { getErrorMessage } from '@services/serviceError';
import { useTranslation } from 'react-i18next';
import { useLanguage } from '@app/providers/LanguageContext';
import { getContrastTextColor } from './table/EmployeeTableFilters';

type PlatformApp = {
  id: string;
  name: string;
  brand_color?: string | null;
};

type PlatformAppsEditorProps = {
  employeeId: string;
  employeeName: string;
  currentApps: PlatformApp[];
  availableApps: PlatformApp[];
  onSuccess: () => void;
};

export function PlatformAppsEditor({
  employeeId,
  employeeName,
  currentApps,
  availableApps,
  onSuccess,
}: Readonly<PlatformAppsEditorProps>) {
  const { t } = useTranslation();
  const { isRTL } = useLanguage();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [selectedAppIds, setSelectedAppIds] = useState<Set<string>>(
    new Set(currentApps.map(app => app.id))
  );
  const [saving, setSaving] = useState(false);

  // Sync selectedAppIds with currentApps when popover opens or currentApps change
  useEffect(() => {
    if (!open) {
      setSelectedAppIds(new Set(currentApps.map(app => app.id)));
    }
  }, [open, currentApps]);

  const handleToggleApp = (appId: string) => {
    setSelectedAppIds(prev => {
      const next = new Set(prev);
      if (next.has(appId)) {
        next.delete(appId);
      } else {
        next.add(appId);
      }
      return next;
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await employeeService.replaceEmployeeApps(employeeId, Array.from(selectedAppIds));
      toast({
        title: t('applicationsUpdated'),
        description: t('employeeApplicationsUpdated', { name: employeeName }),
      });
      onSuccess();
      setOpen(false);
    } catch (error) {
      toast({
        title: t('error'),
        description: getErrorMessage(error, t('applicationsUpdateFailed')),
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  const hasChanges = () => {
    const current = new Set(currentApps.map(app => app.id));
    if (current.size !== selectedAppIds.size) return true;
    for (const id of selectedAppIds) {
      if (!current.has(id)) return true;
    }
    return false;
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" type="button" aria-label={t('manageEmployeeApps')} aria-haspopup="dialog" aria-expanded={open} className="mx-auto flex w-full items-center justify-center gap-1 flex-wrap transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 rounded">
          {currentApps.length > 0 ? (
            currentApps.map(app => (
              <span
                key={app.id}
                className="inline-flex items-center px-1.5 py-[1px] rounded text-[9px] font-medium leading-tight"
                style={{
                  backgroundColor: app.brand_color || '#1f54ad',
                  color: getContrastTextColor(app.brand_color || '#1f54ad')
                }}
              >
                {app.name}
              </span>
            ))
          ) : (
            <span className="text-muted-foreground/40 text-xs">•</span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-64" align="start" dir={isRTL ? 'rtl' : 'ltr'}>
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="font-medium text-sm">{t('selectApplications')}</h4>
            {hasChanges() && (
              <Button
                size="sm"
                onClick={handleSave}
                disabled={saving}
                className="h-7 px-2 text-xs"
              >
                {saving ? (
                  <Loader2 size={12} className="animate-spin me-1" />
                ) : (
                  <Check size={12} className="me-1" />
                )}
                {t('save')}
              </Button>
            )}
          </div>

          <div className="space-y-2 max-h-[300px] overflow-y-auto">
            {availableApps.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-4">
                {t('noApplicationsAvailable')}
              </p>
            ) : (
              availableApps.map(app => (
                <Checkbox
                  key={app.id}
                  className="flex w-full max-w-none items-center gap-2 p-1.5 rounded hover:bg-muted/50 cursor-pointer transition-colors"
                  checked={selectedAppIds.has(app.id)}
                  onCheckedChange={() => handleToggleApp(app.id)}
                >
                  <span
                    className="inline-flex items-center px-1.5 py-0 rounded text-[10px] font-medium"
                    style={{
                      backgroundColor: app.brand_color || '#1f54ad',
                      color: getContrastTextColor(app.brand_color || '#1f54ad')
                    }}
                  >
                    {app.name}
                  </span>
                </Checkbox>
              ))
            )}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

