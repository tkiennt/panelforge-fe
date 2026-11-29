import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  aiAgentsService,
  type ProvenanceNode,
  type ProvenanceEventType,
} from '@/services/aiAgents.service';
import {
  EVENT_LABEL,
  eventTone,
  formatDateTime,
} from '@/shared/features/provenance/provenanceRules';
import { Drawer } from '@/shared/ui/Drawer';
import { FilterChips } from '@/shared/ui/dashboard/FilterChips';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { cn } from '@/lib/utils';
import type { ChapterDto } from '@/services/chapter.service';

export interface ChapterHistoryDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  seriesId: string;
  chapter: ChapterDto;
}

interface ProvenanceHistoryItem extends ProvenanceNode {
  eventType?: string;
  occurredAt?: string;
  actorRole?: string;
  actorUserId?: string;
}

type HistoryFilterKind = 'all' | 'submit' | 'approve' | 'ai' | 'assign' | 'phase' | 'cr';

function classifyNode(node: ProvenanceNode): HistoryFilterKind {
  const item = node as ProvenanceHistoryItem;
  const t = item.eventType || item.nodeType;
  if (t === 'WorkSubmitted' || t === 'ArtworkUploaded') return 'submit';
  if (
    t === 'ReviewDecided' ||
    t === 'DecisionMade' ||
    t === 'SnapshotCreated' ||
    t === 'Decision' ||
    t === 'Snapshot'
  )
    return 'approve';
  if (
    t === 'RunStarted' ||
    t === 'RunCompleted' ||
    t === 'RunFailed' ||
    t === 'StepCompleted' ||
    t === 'SuggestionCreated' ||
    t === 'Run' ||
    t === 'Step' ||
    t === 'Suggestion'
  )
    return 'ai';
  if (t === 'LetteringChanged' || t === 'RevisionCreated' || t === 'Revision') return 'phase';
  const details = (node.details || {}) as Record<string, unknown>;
  if (details.changeRequestId || details.changeRequest || details.reworkFeedback) return 'cr';
  if (details.assignmentId || details.assigneeId) return 'assign';
  return 'phase';
}

export const ChapterHistoryDrawer: React.FC<ChapterHistoryDrawerProps> = ({
  isOpen,
  onClose,
  seriesId,
  chapter,
}) => {
  const [historyFilter, setHistoryFilter] = useState<HistoryFilterKind>('all');

  const {
    data: report,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['provenance-report', seriesId, chapter.id],
    queryFn: () => aiAgentsService.getProvenanceReport(seriesId, chapter.id),
    enabled: isOpen && Boolean(seriesId && chapter?.id),
    staleTime: 30 * 1000,
  });

  const nodes = useMemo(() => {
    if (!report?.nodes) return [];
    return [...report.nodes].sort((a, b) => {
      const aTime = (a as ProvenanceHistoryItem).occurredAt || a.timestamp || '';
      const bTime = (b as ProvenanceHistoryItem).occurredAt || b.timestamp || '';
      return new Date(bTime).getTime() - new Date(aTime).getTime();
    });
  }, [report]);

  // Bộ lọc chỉ gồm loại có thật trong report theo brief gốc
  const availableFilterOptions = useMemo(() => {
    const counts: Record<HistoryFilterKind, number> = {
      all: nodes.length,
      submit: 0,
      approve: 0,
      ai: 0,
      assign: 0,
      phase: 0,
      cr: 0,
    };

    for (const n of nodes) {
      const k = classifyNode(n);
      counts[k] = (counts[k] || 0) + 1;
    }

    const options: Array<{ id: HistoryFilterKind; label: string }> = [
      { id: 'all', label: 'Tất cả' },
    ];

    if (counts.cr > 0) options.push({ id: 'cr', label: 'Yêu cầu sửa' });
    if (counts.submit > 0) options.push({ id: 'submit', label: 'Nộp' });
    if (counts.approve > 0) options.push({ id: 'approve', label: 'Duyệt' });
    if (counts.assign > 0) options.push({ id: 'assign', label: 'Phân công' });
    if (counts.phase > 0) options.push({ id: 'phase', label: 'Giai đoạn' });
    if (counts.ai > 0) options.push({ id: 'ai', label: 'AI' });

    return options;
  }, [nodes]);

  const filteredNodes = useMemo(() => {
    if (historyFilter === 'all') return nodes;
    return nodes.filter((n) => classifyNode(n) === historyFilter);
  }, [nodes, historyFilter]);

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      title={`Lịch sử · Ch.${chapter.chapterNumber}`}
      closeLabel='Đóng'
      size='lg'
    >
      <div className='space-y-4'>
        <div className='text-xs text-stone-500'>
          {chapter.title
            ? `Chương ${chapter.chapterNumber} · ${chapter.title}`
            : `Chương ${chapter.chapterNumber}`}
        </div>

        {availableFilterOptions.length > 1 && (
          <FilterChips
            options={availableFilterOptions}
            value={historyFilter}
            onChange={(val) => setHistoryFilter(val as HistoryFilterKind)}
            aria-label='Lọc sự kiện lịch sử'
          />
        )}

        {isLoading && (
          <div className='space-y-3 pt-2' data-testid='history-loading'>
            <Skeleton className='h-14 w-full rounded-lg' />
            <Skeleton className='h-14 w-full rounded-lg' />
            <Skeleton className='h-14 w-full rounded-lg' />
          </div>
        )}

        {isError && (
          <div className='pt-2' data-testid='history-error'>
            <Alert
              tone='danger'
              title='Không thể tải lịch sử chương'
              action={
                <button
                  type='button'
                  onClick={() => refetch()}
                  className='text-xs font-bold underline hover:no-underline'
                >
                  Thử lại
                </button>
              }
            >
              {(error as Error)?.message || 'Đã có lỗi xảy ra.'}
            </Alert>
          </div>
        )}

        {!isLoading && !isError && (
          <>
            {filteredNodes.length === 0 ? (
              <div className='py-6'>
                <EmptyState
                  title='Chưa có sự kiện nào'
                  description='Không tìm thấy sự kiện lịch sử nào phù hợp với bộ lọc.'
                />
              </div>
            ) : (
              <div
                className='space-y-2.5 pt-2 max-h-[60vh] overflow-y-auto pr-1'
                data-testid='history-events-list'
              >
                {filteredNodes.map((node) => {
                  const item = node as ProvenanceHistoryItem;
                  const eventType = (item.eventType || item.nodeType || '') as ProvenanceEventType;
                  const tone = eventTone(eventType);
                  const label = EVENT_LABEL[eventType] || node.summary || eventType;
                  const details = node.details as Record<string, unknown> | null | undefined;
                  const detailsText =
                    details?.summary ||
                    details?.description ||
                    details?.message ||
                    details?.comment ||
                    (details?.origin ? `Nguồn: ${details.origin}` : '');
                  const actor =
                    item.actorRole ||
                    item.actorUserId ||
                    (details?.actorRole as string) ||
                    (details?.actorUserId as string) ||
                    'Hệ thống';
                  const timeStr = item.occurredAt || item.timestamp || '';

                  return (
                    <div
                      key={node.id}
                      className='flex items-start gap-3 p-3 rounded-lg border border-stone-200 bg-stone-50/50 text-xs'
                    >
                      <span
                        className={cn(
                          'size-2 rounded-full mt-1.5 shrink-0',
                          tone === 'approval' && 'bg-emerald-500',
                          tone === 'human' && 'bg-blue-500',
                          tone === 'ai' && 'bg-violet-500',
                          tone === 'error' && 'bg-rose-500',
                        )}
                        aria-hidden='true'
                      />
                      <div className='flex-1 min-w-0'>
                        <div className='flex items-center justify-between font-semibold text-stone-900 gap-2'>
                          <span className='truncate'>{label}</span>
                          <span className='text-stone-400 font-normal shrink-0'>{actor}</span>
                        </div>
                        {detailsText && (
                          <p className='text-stone-600 mt-0.5 line-clamp-2'>
                            {String(detailsText)}
                          </p>
                        )}
                        <div className='text-stone-400 text-xs mt-1'>{formatDateTime(timeStr)}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        <div className='pt-4 border-t border-stone-200 text-xs text-stone-400 italic'>
          Lịch sử chỉ ghi thêm — không sửa hay xoá được.
        </div>
      </div>
    </Drawer>
  );
};
