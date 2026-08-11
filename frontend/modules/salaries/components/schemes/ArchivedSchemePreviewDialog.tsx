import { Calendar, Layers3, Package, Target } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@shared/components/ui/dialog';
import type { AppItem, Scheme, Tier } from '@modules/salaries/types/scheme.ui.types';
import { tierTypeLabels } from './SchemeSnapshotPinPanel';

type ArchivedSchemePreviewDialogProps = Readonly<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scheme: Scheme | null;
  tiers: Tier[];
  apps: AppItem[];
  snapshotCount: number;
}>;

function tierValue(tier: Tier) {
  if (tier.tierType === 'fixed_amount') return `${tier.pricePerOrder} ر.س ثابت`;
  if (tier.tierType === 'base_plus_incremental') {
    return `${tier.pricePerOrder} + (فوق ${tier.incrementalThreshold ?? tier.from}) × ${tier.incrementalPrice ?? 0} ر.س`;
  }
  if (tier.tierType === 'per_order_band') return `كل الطلبات × ${tier.pricePerOrder} ر.س`;
  return `الطلبات × ${tier.pricePerOrder} ر.س`;
}

export function ArchivedSchemePreviewDialog({
  open,
  onOpenChange,
  scheme,
  tiers,
  apps,
  snapshotCount,
}: ArchivedSchemePreviewDialogProps) {
  if (!scheme) return null;
  const isFixed = scheme.scheme_type === 'fixed_monthly';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>معاينة {scheme.name}</DialogTitle>
          <div className="flex flex-wrap items-center gap-2 pt-2 text-xs text-muted-foreground">
            <span className="badge-warning">مؤرشفة — للعرض فقط</span>
            <span>{snapshotCount} أشهر مثبتة</span>
          </div>
        </DialogHeader>

        <div className="space-y-4">
          <section className="grid gap-3 sm:grid-cols-2" aria-label="ملخص المخطط">
            <div className="rounded-lg border border-border/60 bg-muted/20 p-3">
              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                {isFixed ? <Calendar size={14} aria-hidden /> : <Package size={14} aria-hidden />}
                نوع المخطط
              </p>
              <p className="mt-1 font-semibold">{isFixed ? 'راتب شهري ثابت' : 'راتب حسب الطلبات'}</p>
            </div>
            <div className="rounded-lg border border-border/60 bg-muted/20 p-3">
              <p className="flex items-center gap-2 text-xs text-muted-foreground"><Layers3 size={14} aria-hidden />المنصات المرتبطة</p>
              <p className="mt-1 font-semibold">{apps.length ? apps.map((app) => app.name).join('، ') : 'لا توجد منصات مرتبطة'}</p>
            </div>
          </section>

          {isFixed ? (
            <section className="rounded-lg border border-border/60 p-4" aria-label="قيمة الراتب الشهري">
              <p className="text-xs text-muted-foreground">الراتب الشهري الكامل</p>
              <p className="mt-1 text-xl font-bold text-primary">{(scheme.monthly_amount ?? 0).toLocaleString('en-US')} ر.س</p>
            </section>
          ) : (
            <section className="space-y-2" aria-label="شرائح المخطط">
              <h3 className="text-sm font-semibold">الشرائح</h3>
              {tiers.length ? tiers.map((tier) => (
                <div key={`${tier.tierType}-${tier.from}-${tier.to}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 px-3 py-2 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-muted px-2 py-0.5 text-xs text-muted-foreground">{tierTypeLabels[tier.tierType] ?? tier.tierType}</span>
                    <span>من {tier.from} إلى {tier.to >= 9999 ? '∞' : tier.to}</span>
                  </div>
                  <span className="font-semibold text-primary">{tierValue(tier)}</span>
                </div>
              )) : <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">لا توجد شرائح محفوظة.</p>}
            </section>
          )}

          {scheme.target_orders && scheme.target_bonus ? (
            <div className="flex items-center gap-2 rounded-lg bg-success/10 px-3 py-2 text-sm text-success">
              <Target size={15} aria-hidden /> عند {scheme.target_orders} طلب: مكافأة {scheme.target_bonus} ر.س
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
