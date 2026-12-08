import { Banknote, Bike, Check, Package, UsersRound, type LucideIcon } from 'lucide-react';

type Module = { icon: LucideIcon; title: string; detail: string };

type PanelCopy = {
  label: string;
  badge: string;
  headline: [string, string];
  body: string;
  footnote: string;
  modules: Module[];
};

// What the workspace covers, not live figures: nothing on this page may show data before
// the visitor has signed in.
const COPY: Readonly<Record<'ar' | 'en', PanelCopy>> = {
  ar: {
    label: 'عن مساحة العمل',
    badge: 'مساحة عمل فريق التوصيل',
    headline: ['كل طلب، كل مندوب، كل مركبة', 'في لوحة واحدة.'],
    body: 'تابع الطلبات حسب المنصة، احسب الرواتب والسلف، وراقب الصيانة والمخالفات من نفس المكان.',
    footnote: 'من أول طلب، لآخر توصيلة.',
    modules: [
      { icon: UsersRound, title: 'الموارد البشرية', detail: 'الموظفون، الحضور والانصراف، الإجازات' },
      { icon: Package, title: 'العمليات', detail: 'الطلبات اليومية لكل منصة واستهلاك المناديب' },
      { icon: Banknote, title: 'المالية', detail: 'الرواتب والسلف ومخالفات الإقامة' },
      { icon: Bike, title: 'إدارة الحركة', detail: 'المركبات والصيانة والمخالفات' },
    ],
  },
  en: {
    label: 'About your workspace',
    badge: 'Your delivery team’s workspace',
    headline: ['Every order, rider and vehicle', 'on one board.'],
    body: 'Track orders by platform, calculate payroll and advances, and follow maintenance and violations from one place.',
    footnote: 'From the first order to the final delivery.',
    modules: [
      { icon: UsersRound, title: 'Human Resources', detail: 'Employees, attendance and leaves' },
      { icon: Package, title: 'Operations', detail: 'Daily orders per platform and rider consumption' },
      { icon: Banknote, title: 'Finance', detail: 'Payroll, advances and residency fines' },
      { icon: Bike, title: 'Fleet Management', detail: 'Vehicles, maintenance and violations' },
    ],
  },
};

function ModuleRow({ module: { icon: Icon, title, detail } }: Readonly<{ module: Module }>) {
  return (
    <li className="flex items-center gap-4 px-5 py-4">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--ds-tile-primary)] text-primary">
        <Icon size={20} aria-hidden />
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-base font-semibold text-foreground">{title}</span>
        <span className="text-sm text-muted-foreground">{detail}</span>
      </span>
    </li>
  );
}

/** The pale-primary half of the login screen; desktop only, the form stands alone below lg. */
export function LoginVisual({ isRtl }: Readonly<{ isRtl: boolean }>) {
  const copy = COPY[isRtl ? 'ar' : 'en'];

  return (
    <aside
      className="hidden min-w-0 flex-1 flex-col justify-between gap-10 bg-[var(--ds-tile-primary)] px-14 py-14 text-muted-foreground lg:flex xl:px-[72px]"
      aria-label={copy.label}
    >
      <div className="flex max-w-xl flex-col gap-5">
        <span className="self-start rounded-full bg-card px-3 py-1.5 text-sm font-semibold text-accent-foreground">{copy.badge}</span>
        <h2 className="font-display text-3xl font-bold leading-[1.5] text-foreground xl:text-4xl xl:leading-[1.5]">
          {copy.headline[0]}
          <br />
          {copy.headline[1]}
        </h2>
        <p className="max-w-md text-base leading-8 text-muted-foreground">{copy.body}</p>
      </div>

      <ul className="divide-y divide-border rounded-2xl border bg-card shadow-card">
        {copy.modules.map((module) => <ModuleRow key={module.title} module={module} />)}
      </ul>

      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Check size={17} className="shrink-0 text-primary" aria-hidden />
        {copy.footnote}
      </p>
    </aside>
  );
}
