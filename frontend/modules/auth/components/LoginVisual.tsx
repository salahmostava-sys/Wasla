import { Banknote, Bike, Check, Package, UsersRound, type LucideIcon } from 'lucide-react';

type Module = { icon: LucideIcon; titleAr: string; titleEn: string; detailAr: string; detailEn: string };

// What the workspace covers, not live figures: nothing on this page may show data before
// the visitor has signed in.
const MODULES: readonly Module[] = [
  { icon: UsersRound, titleAr: 'الموارد البشرية', titleEn: 'Human Resources', detailAr: 'الموظفون، الحضور والانصراف، الإجازات', detailEn: 'Employees, attendance and leaves' },
  { icon: Package, titleAr: 'العمليات', titleEn: 'Operations', detailAr: 'الطلبات اليومية لكل منصة واستهلاك المناديب', detailEn: 'Daily orders per platform and rider consumption' },
  { icon: Banknote, titleAr: 'المالية', titleEn: 'Finance', detailAr: 'الرواتب والسلف والمصاريف والإيرادات', detailEn: 'Payroll, advances, expenses and revenue' },
  { icon: Bike, titleAr: 'إدارة الحركة', titleEn: 'Fleet Management', detailAr: 'المركبات والصيانة والمخالفات', detailEn: 'Vehicles, maintenance and violations' },
];

/** The rail-coloured half of the login screen; desktop only, the form stands alone below lg. */
export function LoginVisual({ isRtl }: Readonly<{ isRtl: boolean }>) {
  return (
    <aside
      className="hidden min-w-0 flex-1 flex-col justify-between gap-10 bg-sidebar px-14 py-14 text-sidebar-foreground lg:flex xl:px-[72px]"
      aria-label={isRtl ? 'عن مساحة العمل' : 'About your workspace'}
    >
      <div className="flex max-w-xl flex-col gap-5">
        <span className="self-start rounded-full border border-sidebar-border px-3 py-1.5 text-sm">
          {isRtl ? 'مساحة عمل فريق التوصيل' : 'Your delivery team’s workspace'}
        </span>
        <h2 className="font-display text-3xl font-semibold leading-[1.5] text-white xl:text-4xl xl:leading-[1.5]">
          {isRtl ? 'كل طلب، كل مندوب، كل مركبة' : 'Every order, rider and vehicle'}
          <br />
          {isRtl ? 'في لوحة واحدة.' : 'on one board.'}
        </h2>
        <p className="max-w-md text-base leading-8 text-sidebar-muted">
          {isRtl
            ? 'تابع الطلبات حسب المنصة، احسب الرواتب والسلف، وراقب الصيانة والمخالفات من نفس المكان.'
            : 'Track orders by platform, calculate payroll and advances, and follow maintenance and violations from one place.'}
        </p>
      </div>

      <ul className="divide-y divide-sidebar-border rounded-2xl border border-sidebar-border">
        {MODULES.map(({ icon: Icon, titleAr, titleEn, detailAr, detailEn }) => (
          <li key={titleEn} className="flex items-center gap-4 px-5 py-4">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-sidebar-active text-sidebar-primary">
              <Icon size={20} aria-hidden />
            </span>
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-base font-semibold text-white">{isRtl ? titleAr : titleEn}</span>
              <span className="text-sm text-sidebar-muted">{isRtl ? detailAr : detailEn}</span>
            </span>
          </li>
        ))}
      </ul>

      <p className="flex items-center gap-2 text-sm text-sidebar-muted">
        <Check size={17} className="shrink-0 text-sidebar-primary" aria-hidden />
        {isRtl ? 'من أول طلب، لآخر توصيلة.' : 'From the first order to the final delivery.'}
      </p>
    </aside>
  );
}
