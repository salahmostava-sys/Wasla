import { AlertTriangle, Settings2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTl } from '@app/i18n/literals';

/** شريط تنبيه عند غياب سكيمة أو قواعد تسعير لمنصات — مع رابط سريع للإعدادات */
export function SalarySchemeSelector(props: Readonly<{
  appsWithoutScheme: string[];
  appsWithoutPricingRulesDeduped: string[];
  settingsHref: string;
}>) {
  const tl = useTl();
  const { appsWithoutScheme, appsWithoutPricingRulesDeduped, settingsHref } = props;
  if (appsWithoutScheme.length === 0 && appsWithoutPricingRulesDeduped.length === 0) return null;
  return (
    <div className="flex items-center gap-3 bg-warning/10 border border-warning/30 rounded-xl px-4 py-3">
      <AlertTriangle size={18} className="text-warning flex-shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-foreground">{tl('إعداد مطلوب للمنصات')}</p>
        {appsWithoutScheme.length > 0 && (
          <p className="text-xs text-muted-foreground mt-0.5">
            {tl('بدون سكيمة رواتب:{{value}}', { value: ' ' })}
            <span className="font-semibold text-warning ms-1">{appsWithoutScheme.join(' · ')}</span>
          </p>
        )}
        {appsWithoutPricingRulesDeduped.length > 0 && (
          <p className="text-xs text-muted-foreground mt-0.5">
            {tl('بدون Pricing Rules:{{value}}', { value: ' ' })}
            <span className="font-semibold text-warning ms-1">{appsWithoutPricingRulesDeduped.join(' · ')}</span>
          </p>
        )}
      </div>
      <Link
        to={settingsHref}
        className="inline-flex h-8 flex-shrink-0 items-center gap-1.5 rounded-lg border border-warning/40 bg-[var(--ds-field-bg)] px-3 text-xs font-bold text-warning transition-colors hover:bg-warning/10 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-warning"
      >
        <Settings2 size={13} />
        <span>{tl('فتح الإعداد')}</span>
      </Link>
    </div>
  );
}
