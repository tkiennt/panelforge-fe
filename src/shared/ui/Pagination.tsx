import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { IconButton } from './Button';

export interface PaginationProps {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  /** Số mục đang hiện trên trang này; cùng `total` để in "Hiển thị 10 / 120 <unit>". */
  shown?: number;
  total?: number;
  unit?: string;
  disabled?: boolean;
  /** Khổ hẹp (375 px): bỏ dòng "Hiển thị", chỉ giữ nút và "2 / 5". */
  compact?: boolean;
  className?: string;
}

export const Pagination: React.FC<PaginationProps> = ({
  page,
  totalPages,
  onPageChange,
  shown,
  total,
  unit,
  disabled,
  compact = false,
  className,
}) => {
  const { t, lang } = useTranslation();
  const pages = Math.max(1, totalPages);
  const showCount = !compact && shown != null && total != null;
  const number = new Intl.NumberFormat(lang);

  return (
    <div
      className={cn(
        'flex items-center gap-3 border-t border-studio-line-soft/80 px-5 py-3 text-sm text-studio-ink-subtle',
        showCount ? 'flex-col sm:flex-row sm:justify-between' : 'justify-end',
        className,
      )}
    >
      {showCount && (
        <div>
          {t('common.pagination.showing')}{' '}
          <span className='font-semibold tabular-nums text-studio-ink'>{number.format(shown)}</span>{' '}
          /{' '}
          <span className='font-semibold tabular-nums text-studio-ink'>{number.format(total)}</span>
          {unit && ` ${unit}`}
        </div>
      )}
      <nav className='flex items-center gap-2' aria-label={t('common.pagination.ariaLabel')}>
        <IconButton
          variant='secondary'
          size='sm'
          aria-label={t('common.pagination.prevPage')}
          disabled={disabled || page <= 1}
          onClick={() => onPageChange(page - 1)}
          icon={<ChevronLeft />}
        />
        <span className='px-1 font-medium tabular-nums text-studio-ink'>
          {compact
            ? `${page} / ${pages}`
            : t('common.pagination.pageOf', { page, totalPages: pages })}
        </span>
        <IconButton
          variant='secondary'
          size='sm'
          aria-label={t('common.pagination.nextPage')}
          disabled={disabled || page >= pages}
          onClick={() => onPageChange(page + 1)}
          icon={<ChevronRight />}
        />
      </nav>
    </div>
  );
};
