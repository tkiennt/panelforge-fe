/* eslint-disable react-refresh/only-export-components */
import React, { useState, useMemo, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  aiAgentsService,
  type ProvenanceNode,
  type ProvenanceTimelineEntry,
} from '@/services/aiAgents.service';
import { EVENT_LABEL, eventTone } from '@/shared/features/provenance/provenanceRules';
import { formatDateTime } from '@/shared/ui/dashboard/format';
import { Drawer } from '@/shared/ui/Drawer';
import { FilterChips } from '@/shared/ui/dashboard/FilterChips';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';
import type { ChapterDto } from '@/services/chapter.service';

export interface ChapterHistoryDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  seriesId: string;
  chapter: ChapterDto;
}

export type HistoryFilterKind = 'all' | 'submit' | 'approve' | 'cr' | 'ai' | 'phase';

export function classifyTimelineEntry(
  entry: ProvenanceTimelineEntry,
  node?: ProvenanceNode,
): HistoryFilterKind | null {
  const t = entry.eventType;
  if (t === 'WorkSubmitted') {
    return 'submit';
  }
  if (t === 'ReviewDecided') {
    const details = (node?.details || {}) as Record<string, unknown>;
    const prod = (details.production || {}) as Record<string, unknown>;
    const status = String(prod.status || '');
    if (status === 'Approved') return 'approve';
    if (status === 'Rejected') return 'cr';
    return null;
  }
  if (
    t === 'DecisionMade' ||
    t.startsWith('Run') ||
    t === 'StepCompleted' ||
    t === 'SuggestionCreated'
  ) {
    return 'ai';
  }
  if (t === 'SnapshotCreated') {
    return 'phase';
  }
  return null;
}

export function getActorName(node?: ProvenanceNode): string | undefined {
  if (!node || !node.details) return undefined;
  const details = node.details as Record<string, unknown>;
  let actor: string | undefined;
  if (node.nodeType === 'Run' && typeof details.requestedBy === 'string') {
    actor = details.requestedBy;
  } else if (node.nodeType === 'Decision' && typeof details.decidedBy === 'string') {
    actor = details.decidedBy;
  } else if (node.nodeType === 'Revision') {
    if (typeof details.createdBy === 'string') {
      actor = details.createdBy;
    } else if (typeof details.CreatedBy === 'string') {
      actor = details.CreatedBy;
    }
  } else if (node.nodeType === 'Snapshot' && typeof details.approvedBy === 'string') {
    actor = details.approvedBy;
  }
  return actor?.trim() || undefined;
}

export const ChapterHistoryDrawer: React.FC<ChapterHistoryDrawerProps> = ({
  isOpen,
  onClose,
  seriesId,
  chapter,
}) => {
  const { t } = useTranslation();
  const [historyFilter, setHistoryFilter] = useState<HistoryFilterKind>('all');

  // Đổi chương thì bộ lọc về "Tất cả"
  useEffect(() => {
    setHistoryFilter('all');
  }, [chapter?.id]);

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

  const nodeMap = useMemo(() => {
    const map = new Map<string, ProvenanceNode>();
    if (report?.nodes) {
      for (const node of report.nodes) {
        map.set(node.id, node);
      }
    }
    return map;
  }, [report?.nodes]);

  // Danh sách sự kiện lấy từ report.timeline, sắp xếp mới nhất trước
  const timelineEntries = useMemo(() => {
    if (!report?.timeline) return [];
    return [...report.timeline].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
    );
  }, [report?.timeline]);

  // Bộ lọc chỉ gồm loại có sự kiện theo brief gốc
  const availableFilterOptions = useMemo(() => {
    const counts: Record<HistoryFilterKind, number> = {
      all: timelineEntries.length,
      submit: 0,
      approve: 0,
      cr: 0,
      ai: 0,
      phase: 0,
    };

    for (const entry of timelineEntries) {
      const node = nodeMap.get(entry.entityId);
      const category = classifyTimelineEntry(entry, node);
      if (category) {
        counts[category] = (counts[category] || 0) + 1;
      }
    }

    const options: Array<{ id: HistoryFilterKind; label: string }> = [
      { id: 'all', label: t('production.history.filter.all', 'Tất cả') },
    ];

    if (counts.submit > 0) {
      options.push({ id: 'submit', label: t('production.history.filter.submit', 'Nộp') });
    }
    if (counts.approve > 0) {
      options.push({ id: 'approve', label: t('production.history.filter.approve', 'Duyệt') });
    }
    if (counts.cr > 0) {
      options.push({ id: 'cr', label: t('production.history.filter.cr', 'Yêu cầu sửa') });
    }
    if (counts.ai > 0) {
      options.push({ id: 'ai', label: t('production.history.filter.ai', 'AI') });
    }
    if (counts.phase > 0) {
      options.push({ id: 'phase', label: t('production.history.filter.phase', 'Giai đoạn') });
    }

    return options;
  }, [timelineEntries, nodeMap, t]);

  const filteredTimeline = useMemo(() => {
    if (historyFilter === 'all') return timelineEntries;
    return timelineEntries.filter((entry) => {
      const node = nodeMap.get(entry.entityId);
      return classifyTimelineEntry(entry, node) === historyFilter;
    });
  }, [timelineEntries, nodeMap, historyFilter]);

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      title={t('production.history.title', {
        chapter: chapter.chapterNumber,
        defaultValue: `Lịch sử · Ch.${chapter.chapterNumber}`,
      })}
      closeLabel={t('common.close', 'Đóng')}
      size='lg'
    >
      <div className='space-y-4'>
        <div className='text-xs text-stone-500'>
          {chapter.title
            ? t('production.history.chapterSubtitle', {
                chapter: chapter.chapterNumber,
                title: chapter.title,
                defaultValue: `Chương ${chapter.chapterNumber} · ${chapter.title}`,
              })
            : t('production.history.chapterSimpleSubtitle', {
                chapter: chapter.chapterNumber,
                defaultValue: `Chương ${chapter.chapterNumber}`,
              })}
        </div>

        {availableFilterOptions.length > 1 && (
          <FilterChips
            options={availableFilterOptions}
            value={historyFilter}
            onChange={(val) => setHistoryFilter(val as HistoryFilterKind)}
            aria-label={t('production.history.filterAriaLabel', 'Lọc sự kiện lịch sử')}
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
              title={t('production.history.errorTitle', 'Không thể tải lịch sử chương')}
              action={
                <button
                  type='button'
                  onClick={() => refetch()}
                  className='text-xs font-bold underline hover:no-underline'
                >
                  {t('common.retry', 'Thử lại')}
                </button>
              }
            >
              {(error as Error)?.message || t('common.errorOccurred', 'Đã có lỗi xảy ra.')}
            </Alert>
          </div>
        )}

        {!isLoading && !isError && (
          <>
            {filteredTimeline.length === 0 ? (
              <div className='py-6'>
                <EmptyState
                  title={t('production.history.emptyTitle', 'Chưa có sự kiện nào')}
                  description={t(
                    'production.history.emptyDescription',
                    'Không tìm thấy sự kiện lịch sử nào phù hợp với bộ lọc.',
                  )}
                />
              </div>
            ) : (
              <div
                className='space-y-2.5 pt-2 max-h-[60vh] overflow-y-auto pr-1'
                data-testid='history-events-list'
              >
                {filteredTimeline.map((entry, index) => {
                  const node = nodeMap.get(entry.entityId);
                  const tone = eventTone(entry.eventType);
                  const label = EVENT_LABEL[entry.eventType] || entry.summary || entry.eventType;
                  const rawActor = getActorName(node);
                  // Không lặp tên nếu summary đã có tên; không có thì không hiện, không ghi "Hệ thống"
                  const actor =
                    rawActor && !entry.summary.includes(rawActor) ? rawActor : undefined;

                  return (
                    <div
                      key={`${entry.entityId}-${entry.timestamp}-${index}`}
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
                          {actor && (
                            <span className='text-stone-400 font-normal shrink-0'>{actor}</span>
                          )}
                        </div>
                        <p className='text-stone-600 mt-0.5 line-clamp-2'>{entry.summary}</p>
                        <div className='text-stone-400 text-xs mt-1'>
                          {formatDateTime(entry.timestamp)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        <div className='pt-4 border-t border-stone-200 text-xs text-stone-400 italic'>
          {t(
            'production.history.appendOnlyNotice',
            'Lịch sử chỉ ghi thêm — không sửa hay xoá được.',
          )}
        </div>
      </div>
    </Drawer>
  );
};
