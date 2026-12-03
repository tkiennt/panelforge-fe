import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { MyTaskCellDto, MyTaskLotDto } from '@/types';
import { buildLettererDeskUrl } from '@/app/routePaths';
import { toneTokens } from '@/shared/ui/dashboard/statusTokens';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Alert } from '@/shared/ui/Alert';
import { Button } from '@/shared/ui/Button';
import { LETTER_STATE_TONE, type LetterPageState } from '@/roles/letterer/lib/letterPageState';
import { computeDueInfo } from '@/roles/letterer/hooks/useLettererTodos';

/** Thứ tự cột như bảng Kanban: việc mở được → đang làm → bị trả → chờ duyệt → xong; khoá để cuối. */
const COLUMNS: LetterPageState[] = ['ready', 'doing', 'fix', 'review', 'done', 'locked'];

/** Cột "Đã duyệt" chỉ giữ các trang mới nhất để bảng không dài vô hạn. */
const DONE_LIMIT = 20;

const columnOf = (cell: MyTaskCellDto): LetterPageState | null => {
  switch (cell.status) {
    case 'Cancelled':
      return null;
    case 'ReworkRequired':
      return 'fix';
    case 'InProgress':
      return 'doing';
    case 'Submitted':
    case 'UnderReview':
      return 'review';
    case 'Approved':
      return 'done';
    default:
      return cell.isStartable ? 'ready' : 'locked';
  }
};

interface BoardCard {
  key: string;
  seriesTitle: string;
  chapterNumber: number;
  pageNumber: number | null;
  href: string;
  dueLabel?: string;
  dueLevel?: string;
  note?: string | null;
  canOpen: boolean;
}

export interface LettererKanbanBoardProps {
  workspaceId: string;
  lots: MyTaskLotDto[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}

/** Bảng việc của Letterer: mỗi thẻ là một trang được giao, chia cột theo trạng thái ô Chữ. */
export const LettererKanbanBoard: React.FC<LettererKanbanBoardProps> = ({
  workspaceId,
  lots,
  isLoading,
  isError,
  onRetry,
}) => {
  const { t } = useTranslation('workspace');

  const columns = useMemo(() => {
    const map = new Map<LetterPageState, BoardCard[]>(COLUMNS.map((c) => [c, []]));
    for (const lot of lots) {
      const due = computeDueInfo(lot.dueDate, t);
      for (const cell of lot.tasks ?? []) {
        const col = columnOf(cell);
        if (!col) continue;
        map.get(col)?.push({
          key: cell.id,
          seriesTitle: lot.seriesTitle,
          chapterNumber: lot.chapterNumber,
          pageNumber: cell.pageNumber ?? null,
          href: buildLettererDeskUrl(workspaceId, lot.seriesId, {
            chapterId: lot.chapterId,
            page: cell.pageNumber ?? null,
          }),
          dueLabel: col === 'done' ? undefined : due?.label,
          dueLevel: due?.level,
          note: col === 'fix' ? cell.lastDecisionComment : null,
          canOpen: col !== 'locked',
        });
      }
    }
    const done = map.get('done') ?? [];
    map.set('done', done.slice(-DONE_LIMIT).reverse());
    return map;
  }, [lots, workspaceId, t]);

  const label: Record<LetterPageState, string> = {
    ready: t('letterer.board.ready', 'Làm được'),
    doing: t('letterer.board.doing', 'Đang làm'),
    fix: t('letterer.board.fix', 'Cần sửa'),
    review: t('letterer.board.review', 'Chờ Editor duyệt'),
    done: t('letterer.board.done', 'Đã duyệt'),
    locked: t('letterer.board.locked', 'Chờ duyệt bố cục'),
  };

  if (isLoading) {
    return (
      <div className='grid grid-cols-6 gap-3 max-xl:grid-cols-3 max-md:grid-cols-1'>
        {COLUMNS.map((c) => (
          <Skeleton key={c} className='h-64 rounded-xl' />
        ))}
      </div>
    );
  }

  if (isError) {
    return (
      <Alert
        tone='danger'
        title={t('letterer.board.error', 'Không tải được việc của bạn')}
        action={
          <Button size='sm' variant='secondary' onClick={onRetry}>
            {t('common.retry', 'Thử lại')}
          </Button>
        }
      />
    );
  }

  return (
    <div
      className='grid grid-cols-6 items-start gap-3 max-xl:grid-cols-3 max-md:grid-cols-1'
      data-testid='letterer-kanban'
    >
      {COLUMNS.map((col) => {
        const cards = columns.get(col) ?? [];
        return (
          <section
            key={col}
            aria-label={label[col]}
            className='flex min-w-0 flex-col gap-2 rounded-xl border border-studio-line-soft/80 bg-studio-paper-warm/70 p-2.5'
          >
            <header className='flex items-center justify-between px-1'>
              <span className='flex items-center gap-1.5 text-xs font-bold text-studio-ink-muted'>
                <span
                  className={cn('size-2 rounded-full', toneTokens[LETTER_STATE_TONE[col]].dot)}
                  aria-hidden='true'
                />
                {label[col]}
              </span>
              <span className='rounded-full bg-studio-paper-pure px-1.5 text-xs font-semibold text-studio-ink-subtle'>
                {cards.length}
              </span>
            </header>
            {cards.length === 0 ? (
              <p className='px-1 py-3 text-center text-xs text-studio-ink-faint'>
                {t('letterer.board.empty', 'Trống')}
              </p>
            ) : (
              <ul className='flex flex-col gap-2'>
                {cards.map((card) => {
                  const body = (
                    <>
                      <div className='truncate text-xs text-studio-ink-subtle'>
                        {card.seriesTitle}
                      </div>
                      <div className='text-sm font-semibold text-studio-ink'>
                        Ch.{card.chapterNumber}
                        {card.pageNumber != null &&
                          ` · ${t('letterer.board.page', 'Tr.')}${card.pageNumber}`}
                      </div>
                      {card.note && (
                        <p className='mt-1 line-clamp-2 text-xs text-rose-700'>{card.note}</p>
                      )}
                      {card.dueLabel && (
                        <div
                          className={cn(
                            'mt-1 text-xs',
                            card.dueLevel === 'bad'
                              ? 'text-rose-600'
                              : card.dueLevel === 'warn'
                                ? 'text-amber-600'
                                : 'text-studio-ink-subtle',
                          )}
                        >
                          {card.dueLabel}
                        </div>
                      )}
                    </>
                  );
                  return (
                    <li key={card.key}>
                      {card.canOpen ? (
                        <Link
                          to={card.href}
                          className='focus-ring block rounded-lg border border-studio-line-soft/80 bg-studio-paper-pure p-2.5 shadow-xs hover:border-orange-400'
                        >
                          {body}
                        </Link>
                      ) : (
                        <div className='rounded-lg border border-dashed border-studio-line bg-studio-paper-pure/70 p-2.5 opacity-80'>
                          {body}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
};
