import { ChevronRight } from 'lucide-react';

/** Dấu ngăn chung của mọi breadcrumb ở thanh trên khu Studio. */
export function BreadcrumbSeparator() {
  return (
    <ChevronRight className='mx-1.5 size-3.5 shrink-0 text-studio-ink-faint' aria-hidden='true' />
  );
}
