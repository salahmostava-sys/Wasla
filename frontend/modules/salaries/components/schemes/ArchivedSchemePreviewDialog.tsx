import { SchemeContractSummary } from './SchemeContractSummary';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Calendar, Layers3, Package, Target } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@shared/components/ui/dialog';
import type { AppItem, Scheme, Tier } from '@modules/salaries/types/scheme.ui.types';

type ArchivedSchemePreviewDialogProps = Readonly<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scheme: Scheme | null;
  tiers: Tier[];
  apps: AppItem[];
  snapshotCount: number;
}>;

function tierValue(tier: Tier, t: TFunction) {
  if (tier.tierType === 'fixed_amount')
    return t('formUiFixedTierValue', { amount: tier.pricePerOrder });
  if (tier.tierType === 'base_plus_incremental') {
    return t('formUiIncrementalTierValue', {
      amount: tier.pricePerOrder,
      threshold: tier.incrementalThreshold ?? tier.from,
      rate: tier.incrementalPrice ?? 0,
    });
  }
  if (tier.tierType === 'per_order_band')
    return t('formUiSingleTierValue', { rate: tier.pricePerOrder });
  return t('formUiCumulativeTierValue', { rate: tier.pricePerOrder });
}

export function ArchivedSchemePreviewDialog({
  open,
  onOpenChange,
  scheme,
  tiers,
  apps,
  snapshotCount,
}: ArchivedSchemePreviewDialogProps) {
  const { t, i18n } = useTranslation();
  const tierKeys: Record<Tier['tierType'], string> = {
    per_order_band: 'formUiArchivedSingleBand',
    total_multiplier: 'formUiArchivedCumulative',
    fixed_amount: 'formUiArchivedFixed',
    base_plus_incremental: 'formUiBaseIncremental',
  };
  if (!scheme) return null;
  const isFixed = scheme.scheme_type === 'fixed_monthly';

  function renderArchivedSchemeDetails(scheme: Scheme) {
    return (
      <div className="space-y-4">
        <ArchivedSchemeSummary apps={apps} schemeType={scheme.scheme_type} />

        {scheme.contract_rule ? (
          <SchemeContractSummary rule={scheme.contract_rule} targetOrders={scheme.target_orders} schemeType={scheme.scheme_type} />
        ) : isFixed ? (
          <section
            className="rounded-lg border border-border/60 p-4"
            aria-label={t('formUiMonthlySalaryValue')}
          >
            <p className="text-xs text-muted-foreground">{t('formUiFullMonthlySalaryPlain')}</p>
            <p className="mt-1 text-xl font-bold font-mono tabular-nums text-primary">
              {t('formUiCurrencyAmount', {
                amount: (scheme.monthly_amount ?? 0).toLocaleString('en-US'),
              })}
            </p>
          </section>
        ) : (
          <section className="space-y-2" aria-label={t('formUiSchemeTiers')}>
            <h3 className="text-sm font-semibold">{t('formUiTiers')}</h3>
            {tiers.length ? (
              tiers.map((tier) => (
                <div
                  key={`${tier.tierType}-${tier.from}-${tier.to}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 px-3 py-2 text-sm"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                      {t(tierKeys[tier.tierType])}
                    </span>
                    <span>
                      {t('formUiTierRange', {
                        from: tier.from,
                        to: tier.to >= 9999 ? '∞' : tier.to,
                      })}
                    </span>
                  </div>
                  <span className="font-semibold text-primary">{tierValue(tier, t)}</span>
                </div>
              ))
            ) : (
              <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                {t('formUiNoTiers')}
              </p>
            )}
          </section>
        )}

        <ArchivedSchemeTarget scheme={scheme} />
      </div>
    );
  }

  function renderArchiveHeader(scheme: Scheme) {
    return (
      <DialogHeader>
        <DialogTitle>{t('formUiPreviewScheme', { name: scheme.name })}</DialogTitle>
        <div className="flex flex-wrap items-center gap-2 pt-2 text-xs text-muted-foreground">
          <span className="badge-warning">{t('formUiArchivedReadOnly')}</span>
          <span>{t('formUiSnapshotMonths', { months: snapshotCount })}</span>
        </div>
      </DialogHeader>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir={i18n.dir()} className="max-h-[85vh] max-w-2xl overflow-y-auto">
        {renderArchiveHeader(scheme)}

        {renderArchivedSchemeDetails(scheme)}
      </DialogContent>
    </Dialog>
  );
}

function ArchivedSchemeSummary({ apps, schemeType }: Readonly<{ apps: AppItem[]; schemeType: Scheme['scheme_type'] }>) {
  const { t, i18n } = useTranslation();
  const isFixed = schemeType === 'fixed_monthly';
  return (
    <section className="grid gap-3 sm:grid-cols-2" aria-label={t('formUiSchemeSummary')}>
      <div className="rounded-lg border border-border/60 bg-muted/20 p-3">
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          {isFixed ? <Calendar size={14} aria-hidden /> : <Package size={14} aria-hidden />}
          {t('formUiSchemeKind')}
        </p>
        <p className="mt-1 font-semibold">
          {t(({ fixed_monthly: 'formUiFixedSalary', order_based: 'formUiOrderSalary', target_salary: 'formUiPayrollTarget', revenue_share: 'formUiPayrollRevenueShare', hours_target: 'formUiPayrollHoursTarget' })[schemeType])}
        </p>
      </div>
      <div className="rounded-lg border border-border/60 bg-muted/20 p-3">
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Layers3 size={14} aria-hidden />
          {t('formUiLinkedPlatforms')}
        </p>
        <p className="mt-1 font-semibold">
          {apps.length
            ? apps.map((app) => app.name).join(i18n.dir() === 'rtl' ? '، ' : ', ')
            : t('formUiNoPlatforms')}
        </p>
      </div>
    </section>
  );
}

function ArchivedSchemeTarget({ scheme }: Readonly<{ scheme: Scheme }>) {
  const { t } = useTranslation();
  return scheme.target_orders && scheme.target_bonus ? (
    <div className="flex items-center gap-2 rounded-lg bg-success/10 px-3 py-2 text-sm text-success">
      <Target size={15} aria-hidden />{' '}
      {t('formUiTargetBonusValue', {
        orders: scheme.target_orders,
        bonus: scheme.target_bonus,
      })}
    </div>
  ) : null;
}
