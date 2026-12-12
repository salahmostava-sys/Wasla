import type React from 'react';
import { Edit, Plus, Power, PowerOff, Trash2, Package, Clock, RefreshCw, Timer } from 'lucide-react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@shared/components/ui/select';
import type { AppData } from '@modules/apps/types';
import { getHoursWorkTypeLabel, getWorkTypeChoice, type WorkTypeChoice } from '@shared/lib/workType';
import { useTranslation } from 'react-i18next';
import { Button } from '@shared/components/ui/button';
import { Card } from '@shared/components/ui/card';
import { readablePlatformText } from '@shared/lib/colorContrast';

interface AppCardProps {
  app: AppData;
  selected: boolean;
  canEdit: boolean;
  onSelect: (app: AppData) => void;
  onEdit: (app: AppData) => void;
  onToggleActive: (app: AppData, event: React.MouseEvent) => void;
  onDelete: (app: AppData, event: React.MouseEvent) => void;
  onWorkTypeChange?: (app: AppData, workType: WorkTypeChoice) => void;
}

export const AppCard = ({
  app,
  selected,
  canEdit,
  onSelect,
  onEdit,
  onToggleActive,
  onDelete,
  onWorkTypeChange,
}: Readonly<AppCardProps>) => {
  const isActiveInMonth = app.is_active_this_month;
  const { t } = useTranslation();
  const workTypeChoice = getWorkTypeChoice(app);
  const hoursLabel = getHoursWorkTypeLabel(workTypeChoice === 'shift_hours' ? app.monthly_hours_target : null);
  let workTypeLabel: string;
  if (workTypeChoice === 'shift_hours') {
    workTypeLabel = hoursLabel;
  } else if (app.work_type === 'shift') {
    workTypeLabel = t('workTypeShift');
  } else if (app.work_type === 'hybrid') {
    workTypeLabel = t('workTypeHybrid');
  } else {
    workTypeLabel = t('workTypeOrders');
  }

  // DB text_color is used only when readable on the brand colour (shared/lib/colorContrast.ts).
  const ink = readablePlatformText(app.brand_color, app.text_color);

  return (
    <Card
      className={`group relative cursor-pointer overflow-hidden rounded-lg border text-center transition-[transform,box-shadow,filter,opacity,border-color] ${
        isActiveInMonth
          ? 'border-white/20 shadow-sm hover:shadow-card-hover'
          : 'border-white/20 opacity-50 grayscale hover:grayscale-0'
      } ${selected ? 'ring-2 ring-primary border-primary' : ''}`}
      style={{ backgroundColor: app.brand_color, color: ink }}
    >
      <Button
        type="button"
        variant="ghost"
        aria-label={app.name}
        disabled={!isActiveInMonth}
        onClick={() => onSelect(app)}
        className="absolute inset-0 z-0 h-full w-full rounded-lg bg-transparent p-0 hover:bg-white/5"
      />
      <div className="pointer-events-none relative z-10 h-full p-5">
        {canEdit && (
          <div
            className="pointer-events-auto absolute end-2 top-2 z-10 flex gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity"
          >
            <Button variant="ghost"
              onClick={(event) => {
                event.stopPropagation();
                onEdit(app);
              }}
              className="flex h-7 w-7 items-center justify-center rounded-full bg-white/20 text-white backdrop-blur-sm transition-colors hover:bg-white hover:text-black"
              title={t('edit')}
              type="button"
            >
              <Edit size={12} />
            </Button>
            <Button variant="ghost"
              onClick={(event) => onToggleActive(app, event)}
              className={`flex h-7 w-7 items-center justify-center rounded-full backdrop-blur-sm transition-colors ${
                isActiveInMonth
                  ? 'bg-white/20 hover:bg-destructive hover:text-destructive-foreground'
                  : 'bg-white/20 hover:bg-success hover:text-success-foreground'
              }`}
              title={isActiveInMonth ? t('disablePlatformForMonth') : t('enablePlatformForMonth')}
              type="button"
            >
              {isActiveInMonth ? <PowerOff size={12} /> : <Power size={12} />}
            </Button>
            <Button variant="ghost"
              onClick={(event) => onDelete(app, event)}
              className="flex h-7 w-7 items-center justify-center rounded-full bg-white/20 text-white backdrop-blur-sm transition-colors hover:bg-destructive hover:text-destructive-foreground"
              title={t('archivePermanently')}
              type="button"
            >
              <Trash2 size={12} className="text-destructive" />
            </Button>
          </div>
        )}

        <div className={`mx-auto mb-3 flex h-20 w-20 items-center justify-center rounded-lg ${app.logo_url ? 'bg-white' : 'bg-white/20'} text-3xl font-bold shadow-sm overflow-hidden`}>
          {app.logo_url ? (
            <img src={app.logo_url} alt={app.name} width={80} height={80} className="w-full h-full object-contain p-1" />
          ) : (
            app.name.charAt(0)
          )}
        </div>

        <h3 className="truncate text-sm font-bold" style={{ color: ink }}>
          {app.name}
        </h3>
        <div className="mt-1 flex justify-center">
          {canEdit && onWorkTypeChange ? (
            /* The whole card is clickable, so interacting with the select must not reach
               it. The handlers sit on this wrapper rather than on SelectTrigger because
               the React Aria Select filters unknown props off its trigger — only ids, aria-*
               and data-* survive — so a DOM handler passed there would be dropped. */
            <div
              className="pointer-events-auto"
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.stopPropagation();
                }
              }}
            >
            <Select
              value={workTypeChoice}
              onValueChange={(v) => onWorkTypeChange(app, v as WorkTypeChoice)}
            >
              <SelectTrigger aria-label={t('workType')} className="h-7 w-auto min-w-[96px] border border-border bg-card text-foreground text-xs font-semibold px-2.5 py-0.5 gap-1.5 rounded-full hover:bg-muted focus:ring-0 focus:ring-offset-0 whitespace-nowrap">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="orders" className="flex flex-row items-center gap-2 text-start justify-start"><Package size={14} className="shrink-0" aria-hidden /> <span>{t('workTypeOrders')}</span></SelectItem>
                <SelectItem value="shift" className="flex flex-row items-center gap-2 text-start justify-start"><Clock size={14} className="shrink-0" aria-hidden /> <span>{t('workTypeShift')}</span></SelectItem>
                <SelectItem value="shift_hours" className="flex flex-row items-center gap-2 text-start justify-start"><Timer size={14} className="shrink-0" aria-hidden /> <span>{hoursLabel}</span></SelectItem>
                <SelectItem value="hybrid" className="flex flex-row items-center gap-2 text-start justify-start"><RefreshCw size={14} className="shrink-0" aria-hidden /> <span>{t('workTypeHybrid')}</span></SelectItem>
              </SelectContent>
            </Select>
            </div>
          ) : (
            <span
              className="rounded-full px-2 py-0.5 text-xs font-semibold"
              style={{ backgroundColor: 'rgba(255,255,255,0.18)', color: ink }}
            >
              {workTypeLabel}
            </span>
          )}
        </div>

        <div className="mt-3 space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span style={{ color: ink }}>{t('workingRiders')}</span>
            <span className="font-semibold text-[15px]" style={{ color: ink }}>
              {app.employeeCount.toLocaleString('en-US')}
            </span>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span style={{ color: ink }}>{t('totalOrders')}</span>
            <span className="font-semibold text-[15px]" style={{ color: ink }}>
              {app.ordersCount.toLocaleString('en-US')}
            </span>
          </div>
        </div>

        {!isActiveInMonth && (
          <div className="absolute inset-0 flex items-center justify-center bg-secondary/30 backdrop-blur-[1px]">
            <span className="rounded-lg border border-secondary-foreground/20 bg-secondary/80 px-2 py-1 text-xs font-bold text-secondary-foreground">
              {t('platformInactiveForMonth')}
            </span>
          </div>
        )}
      </div>
    </Card>
  );
};

export const AddAppCard = ({ onClick }: { onClick: () => void }) => {
  const { t } = useTranslation();

  return (
    <Button variant="ghost"
      onClick={onClick}
      className="group flex min-h-[160px] flex-col items-center justify-center rounded-lg border-2 border-dashed border-border p-5 text-center transition-colors hover:border-primary/50 hover:bg-primary/5"
      type="button"
    >
      <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-muted transition-colors group-hover:bg-primary/10">
        <Plus size={20} className="text-muted-foreground group-hover:text-primary" />
      </div>
      <p className="text-sm font-medium text-muted-foreground group-hover:text-primary">{t('addNewPlatform')}</p>
    </Button>
  );
};
