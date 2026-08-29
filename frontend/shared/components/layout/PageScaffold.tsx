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
}>;

export function PageHeader({
  title,
  breadcrumbs = [],
  breadcrumbLabel = 'Breadcrumb',
  description,
  meta,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <header className={cn('page-header flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between', className)}>
      <div className="min-w-0 space-y-0.5">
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
          <h1 className="page-title flex items-center gap-2">{title}</h1>
          {meta ? <div className="min-w-0">{meta}</div> : null}
        </div>
        {description ? <p className="page-subtitle max-w-[70ch] text-pretty">{description}</p> : null}
      </div>
      {actions ? <div className="flex w-full max-w-full shrink-0 flex-wrap items-center gap-2 sm:w-auto">{actions}</div> : null}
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

