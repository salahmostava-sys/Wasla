import type { ReactNode } from 'react';
import { cn } from '@shared/lib/utils';

type PageHeaderProps = Readonly<{
  title: ReactNode;
  breadcrumbs?: ReactNode[];
  breadcrumbLabel?: string;
  description?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  className?: string;
  titleClassName?: string;
  detail?: ReactNode;
}>;

export function PageHeader({
  title,
  breadcrumbs = [],
  breadcrumbLabel = 'Breadcrumb',
  description,
  meta,
  actions,
  className,
  titleClassName,
  detail,
}: PageHeaderProps) {
  return (
    <header className={cn('page-header flex flex-wrap items-end justify-between gap-[var(--space-md)]', className)}>
      <div className="min-w-0 flex-[1_1_16rem] space-y-[var(--space-xs)]">
        {breadcrumbs.length > 0 ? (
          <nav className="page-breadcrumb" aria-label={breadcrumbLabel}>
            <ol className="flex min-w-0 items-center gap-1">
              {breadcrumbs.map((breadcrumb, index) => (
                <li key={index} className="flex min-w-0 items-center gap-1">
                  {index > 0 ? <span className="page-breadcrumb-sep" aria-hidden>/</span> : null}
                  <span className="truncate" aria-current={index === breadcrumbs.length - 1 ? 'page' : undefined}>
                    {breadcrumb}
                  </span>
                </li>
              ))}
            </ol>
          </nav>
        ) : null}
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <h1 className={cn("page-title flex items-center gap-[var(--space-sm)]", titleClassName)}>{title}</h1>
          {meta ? <div className="min-w-0">{meta}</div> : null}
        </div>
        {description ? <p className="page-subtitle max-w-[70ch] text-pretty">{description}</p> : null}
        {detail ? <p className="page-subtitle max-w-[70ch] text-pretty">{detail}</p> : null}
      </div>
      {actions ? <div className="flex w-full min-w-0 max-w-full flex-wrap items-center gap-[var(--space-sm)] sm:w-auto">{actions}</div> : null}
    </header>
  );
}

type SectionProps = Readonly<{
  title: string;
  children: ReactNode;
  className?: string;
}>;

export function PageSection({ title, children, className }: Readonly<SectionProps>) {
  return (
    <section className={cn('space-y-2', className)}>
      <h2 className="text-sm font-semibold text-muted-foreground">{title}</h2>
      {children}
    </section>
  );
}

