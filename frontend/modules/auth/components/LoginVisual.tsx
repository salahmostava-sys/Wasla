import { BarChart3, Check, Package, Truck, UsersRound } from 'lucide-react';

export function LoginVisual({ isRtl }: Readonly<{ isRtl: boolean }>) {
  return (
    <aside className="hidden min-w-0 flex-col justify-center lg:flex" aria-label={isRtl ? 'عن مساحة العمل' : 'About your workspace'}>
      <div className="mb-8 max-w-lg">
        <h2 className="text-4xl font-extrabold leading-tight text-foreground xl:text-5xl">
          {isRtl ? 'كل حركة،' : 'Every move.'}
          <br />
          <span className="relative inline-block pb-3">
            {isRtl ? 'في مكانها.' : 'In one place.'}
            <span className="absolute bottom-0 start-0 h-1 w-16 rounded-full bg-primary" aria-hidden />
          </span>
        </h2>
        <p className="mt-5 max-w-md text-base leading-7 text-foreground">
          {isRtl
            ? 'مساحة واحدة لتنظيم الطلبات، المناديب، والرواتب. تفاصيل يومك واضحة، وفريقك دايمًا على نفس الخط.'
            : 'Orders, riders, and payroll in one workspace. A clear view of your day, with your team on the same page.'}
        </p>
      </div>

      <div className="relative aspect-[16/9] overflow-hidden rounded-2xl bg-primary" aria-hidden="true" dir="ltr">
        <svg viewBox="0 0 600 338" className="absolute inset-0 h-full w-full" fill="none">
          <path d="M-30 95H170Q220 95 220 145V210Q220 260 270 260H410Q460 260 460 210V170Q460 120 510 120H640" stroke="white" strokeOpacity=".12" strokeWidth="62" />
          <path d="M-30 95H170Q220 95 220 145V210Q220 260 270 260H410Q460 260 460 210V170Q460 120 510 120H640" stroke="white" strokeOpacity=".45" strokeWidth="2" strokeDasharray="7 9" />
          <path d="M112 100V172Q112 204 144 204H334Q366 204 366 172V102Q366 70 398 70H488" stroke="white" strokeWidth="3" strokeLinecap="round" />
          <circle cx="112" cy="100" r="9" fill="white" />
          <circle cx="112" cy="100" r="18" stroke="white" strokeOpacity=".3" />
          <circle cx="488" cy="70" r="9" fill="white" />
          <circle cx="488" cy="70" r="18" stroke="white" strokeOpacity=".3" />
          <circle cx="70" cy="278" r="52" stroke="white" strokeOpacity=".12" />
          <circle cx="560" cy="300" r="82" stroke="white" strokeOpacity=".12" />
        </svg>

        <div className="absolute start-[8%] top-[15%] flex items-center gap-3 rounded-xl bg-background px-4 py-3 text-foreground">
          <Package className="text-primary" size={22} />
          <span className="text-sm font-bold">{isRtl ? 'الطلبات' : 'Orders'}</span>
          <Check className="text-primary" size={16} />
        </div>
        <div className="absolute end-[10%] top-[31%] flex items-center gap-3 rounded-xl bg-background px-4 py-3 text-foreground">
          <UsersRound className="text-primary" size={22} />
          <span className="text-sm font-bold">{isRtl ? 'المناديب' : 'Riders'}</span>
        </div>
        <div className="absolute start-[39%] top-[52%] flex h-16 w-16 items-center justify-center rounded-2xl border-4 border-primary bg-background text-primary">
          <Truck size={30} strokeWidth={1.8} />
        </div>
        <div className="absolute bottom-[10%] end-[12%] flex items-center gap-3 rounded-xl bg-background px-4 py-3 text-foreground">
          <BarChart3 className="text-primary" size={22} />
          <span className="text-sm font-bold">{isRtl ? 'التقارير' : 'Reports'}</span>
        </div>
      </div>

      <p className="mt-5 flex items-center gap-2 text-sm text-foreground">
        <Check size={17} className="shrink-0 text-primary" aria-hidden />
        {isRtl ? 'من أول طلب، لآخر توصيلة.' : 'From the first order to the final delivery.'}
      </p>
    </aside>
  );
}
