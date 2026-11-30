import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { RefreshCw, Loader2 } from 'lucide-react';
import { Drawer } from '@/shared/ui/Drawer';
import { Button } from '@/shared/ui/Button';
import { FilterChips, type FilterChipOption } from '@/shared/ui/dashboard/FilterChips';
import { toneTokens, langTokens } from '@/shared/ui/dashboard/statusTokens';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { cn } from '@/lib/utils';
import {
  aiAgentsService,
  type ProvenanceReportResponse,
  type ProvenanceNode,
} from '@/services/aiAgents.service';
import { EVENT_LABEL, detail, formatDateTime } from '@/shared/features/provenance/provenanceRules';
import {
  classifyProvenanceEvent,
  eventMatchesPage,
  getFieldCaseInsensitive,
  type HistoryFilterKind,
  type ClassifiedHistoryKind,
} from '@/shared/features/provenance/chapterHistoryRules';

export interface ChapterHistoryDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  seriesId: string;
  chapterId: string;
  chapterNumber: number;
  chapterTitle?: string | null;
  initialPageNumber?: number | null;
  pageId?: string;
  onOpenFullProvenance?: () => void;
}

interface HistoryDisplayEvent {
  id: string;
  timestamp: string;
  act: string;
  what?: string;
  who?: string;
  kind: ClassifiedHistoryKind | null;
  summary: string;
  details?: Record<string, unknown> | null;
}

export const ChapterHistoryDrawer: React.FC<ChapterHistoryDrawerProps> = ({
  isOpen,
  onClose,
  seriesId,
  chapterId,
  chapterNumber,
  chapterTitle,
  initialPageNumber = null,
  pageId,
  onOpenFullProvenance,
}) => {
  const { t } = useTranslation('production');
  const [selectedKind, setSelectedKind] = useState<HistoryFilterKind>('all');
  const [filteredPage, setFilteredPage] = useState<number | null>(initialPageNumber ?? null);

  const prevChapterIdRef = useRef(chapterId);
  useEffect(() => {
    if (prevChapterIdRef.current !== chapterId) {
      prevChapterIdRef.current = chapterId;
      setSelectedKind('all');
      setFilteredPage(null);
    }
  }, [chapterId]);

  // Sync initialPageNumber when drawer opens or initialPageNumber changes
  useEffect(() => {
    if (isOpen) {
      setFilteredPage(initialPageNumber ?? null);
    }
  }, [isOpen, initialPageNumber]);

  // Query Provenance Report - chỉ tải khi drawer mở
  const {
    data: report,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['series', seriesId, 'chapters', chapterId, 'provenanceReport'],
    queryFn: () => aiAgentsService.getProvenanceReport(seriesId, chapterId),
    enabled: isOpen && Boolean(seriesId && chapterId),
  });

  // Map nodes by ID
  const nodesById = useMemo(() => {
    const map = new Map<string, ProvenanceNode>();
    for (const node of report?.nodes ?? []) {
      map.set(node.id, node);
    }
    return map;
  }, [report]);

  // Biến đổi các sự kiện lịch sử (danh sách mới nhất trước)
  const allEvents: HistoryDisplayEvent[] = useMemo(() => {
    if (!report) return [];

    let rawList: HistoryDisplayEvent[] = [];

    if (report.timeline && report.timeline.length > 0) {
      rawList = report.timeline.map((entry, index) => {
        const node = nodesById.get(entry.entityId);
        const details = (node?.details as Record<string, unknown> | undefined) ?? null;
        const kind = classifyProvenanceEvent({
          eventType: entry.eventType,
          summary: entry.summary,
          details,
        });

        const actLabel = EVENT_LABEL[entry.eventType] || entry.eventType;

        const createdBy = getFieldCaseInsensitive(details, 'createdBy');
        const decidedBy = getFieldCaseInsensitive(details, 'decidedBy');
        const requestedBy = getFieldCaseInsensitive(details, 'requestedBy');
        const approvedBy = getFieldCaseInsensitive(details, 'approvedBy');

        const rawPerformer =
          (typeof createdBy === 'string' && createdBy.trim()) ||
          (typeof decidedBy === 'string' && decidedBy.trim()) ||
          (typeof requestedBy === 'string' && requestedBy.trim()) ||
          (typeof approvedBy === 'string' && approvedBy.trim()) ||
          undefined;

        const decValue = String(getFieldCaseInsensitive(details, 'decision') ?? '')
          .trim()
          .toLowerCase();
        const isAcceptedDecision =
          entry.eventType === 'DecisionMade' && (decValue === 'accepted' || decValue === 'accept');

        const summaryIncludesName = Boolean(
          rawPerformer &&
          entry.summary &&
          entry.summary.toLowerCase().includes(rawPerformer.toLowerCase()),
        );

        let who: string | undefined;
        if (isAcceptedDecision) {
          const acceptedLabel = t('production.historyDrawer.accepted', 'chấp nhận');
          if (summaryIncludesName) {
            who = `(${acceptedLabel})`;
          } else if (rawPerformer) {
            who = `${rawPerformer} (${acceptedLabel})`;
          } else {
            who = `(${acceptedLabel})`;
          }
        } else if (rawPerformer && !summaryIncludesName) {
          who = rawPerformer;
        }

        return {
          id: `${entry.entityId}-${entry.eventType}-${index}`,
          timestamp: entry.timestamp,
          act: actLabel,
          what: entry.summary !== actLabel ? entry.summary : node?.summary,
          who,
          kind,
          summary: entry.summary,
          details,
        };
      });
    }

    // Sắp xếp mới nhất trước
    return [...rawList].sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }, [report, nodesById, t]);

  // Lọc sự kiện theo loại và theo trang
  const filteredEvents = useMemo(() => {
    return allEvents.filter((ev) => {
      if (selectedKind !== 'all' && ev.kind !== selectedKind) {
        return false;
      }
      if (filteredPage !== null && filteredPage !== undefined) {
        if (!eventMatchesPage(ev, filteredPage, pageId)) {
          return false;
        }
      }
      return true;
    });
  }, [allEvents, selectedKind, filteredPage, pageId]);

  // 8 chip lọc theo §4.5
  const filterOptions: FilterChipOption[] = useMemo(
    () => [
      { id: 'all', label: t('production.historyDrawer.filterAll', 'Tất cả') },
      { id: 'cr', label: t('production.historyDrawer.filterCr', 'Yêu cầu sửa') },
      { id: 'submit', label: t('production.historyDrawer.filterSubmit', 'Nộp') },
      { id: 'approve', label: t('production.historyDrawer.filterApprove', 'Duyệt') },
      { id: 'assign', label: t('production.historyDrawer.filterAssign', 'Phân công') },
      { id: 'phase', label: t('production.historyDrawer.filterPhase', 'Giai đoạn') },
      { id: 'ai', label: t('production.historyDrawer.filterAi', 'AI') },
      { id: 'loc', label: t('production.historyDrawer.filterLoc', 'Bản dịch') },
    ],
    [t],
  );

  const getDotColorClass = (kind: ClassifiedHistoryKind | null): string => {
    switch (kind) {
      case 'cr':
        return toneTokens.bad.dot;
      case 'submit':
        return toneTokens.doing.dot;
      case 'approve':
        return toneTokens.ok.dot;
      case 'assign':
        return toneTokens.muted.dot;
      case 'phase':
        return toneTokens.brand.dot;
      case 'ai':
        return toneTokens.ai.dot;
      case 'loc':
        return langTokens.en?.colorClass || 'bg-pink-500';
      default:
        return toneTokens.muted.dot;
    }
  };

  const handleOpenFullProvenance = () => {
    onClose();
    onOpenFullProvenance?.();
  };

  // Drawer Title with Subtitle
  const drawerTitleContent = (
    <div>
      <div className='text-base font-bold text-stone-900 dark:text-stone-100'>
        {t(
          'production.historyDrawer.title',
          { number: chapterNumber },
          `Lịch sử · Ch.${chapterNumber}`,
        )}
      </div>
      <div className='text-xs text-stone-500 dark:text-stone-400 font-normal mt-0.5'>
        {chapterTitle || `Ch.${chapterNumber}`}
        {filteredPage
          ? ` · ${t('production.historyDrawer.pageSubtitle', { page: filteredPage }, `Trang ${filteredPage}`)}`
          : ''}
      </div>
    </div>
  );

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      placement='right'
      size='md'
      title={drawerTitleContent}
      closeLabel={t('production.historyDrawer.closeAria', 'Đóng')}
      footer={
        <div className='flex justify-end'>
          <Button size='sm' variant='secondary' onClick={handleOpenFullProvenance}>
            {t('production.historyDrawer.fullProvenanceBtn', 'Truy vết đầy đủ')}
          </Button>
        </div>
      }
    >
      <div className='p-4 space-y-3.5'>
        {/* 8 FilterChips */}
        <div className='my-1'>
          <FilterChips
            options={filterOptions}
            value={selectedKind}
            onChange={(val) => setSelectedKind(val as HistoryFilterKind)}
            aria-label={t('production.historyDrawer.filterAll', 'Lọc loại sự kiện')}
          />
        </div>

        {/* Nút Xem cả chương khi đang lọc theo trang (giữ nguyên bộ lọc loại) */}
        {filteredPage !== null && (
          <div>
            <Button
              size='sm'
              variant='secondary'
              onClick={() => setFilteredPage(null)}
              className='text-xs'
            >
              {t('production.historyDrawer.viewAllChapter', 'Xem cả chương')}
            </Button>
          </div>
        )}

        {/* Trạng thái tải / lỗi / danh sách */}
        {isLoading ? (
          <div className='space-y-3 py-2'>
            <Skeleton className='h-14 w-full rounded-lg' />
            <Skeleton className='h-14 w-full rounded-lg' />
            <Skeleton className='h-14 w-full rounded-lg' />
          </div>
        ) : isError ? (
          <div className='py-3'>
            <Alert tone='danger' className='mb-2'>
              {t('production.historyDrawer.loadError', 'Không thể tải lịch sử')}
            </Alert>
            <Button size='sm' variant='secondary' onClick={() => refetch()}>
              <RefreshCw className='w-3.5 h-3.5 mr-1.5' />
              {t('production.historyDrawer.retryBtn', 'Thử lại')}
            </Button>
          </div>
        ) : filteredEvents.length === 0 ? (
          <p className='text-xs text-stone-500 dark:text-stone-400 italic py-4 m-0'>
            {t('production.historyDrawer.noEvents', 'Không có sự kiện.')}
          </p>
        ) : (
          <div className='divide-y divide-stone-100 dark:divide-stone-800/80'>
            {filteredEvents.map((ev) => {
              const dotClass = getDotColorClass(ev.kind);

              return (
                <div key={ev.id} className='grid grid-cols-[12px_1fr] gap-3 py-2.5 items-start'>
                  <span className={cn('w-2 h-2 rounded-full mt-1.5 block shrink-0', dotClass)} />
                  <div className='min-w-0 space-y-0.5'>
                    <div className='flex items-center justify-between gap-2'>
                      <span className='text-[13px] font-bold text-stone-900 dark:text-stone-100'>
                        {ev.act}
                      </span>
                      <span className='text-xs text-stone-400 dark:text-stone-500 font-mono shrink-0'>
                        {formatDateTime(ev.timestamp)}
                      </span>
                    </div>

                    {ev.what && (
                      <div className='text-[13px] text-stone-700 dark:text-stone-300 leading-relaxed'>
                        {ev.what}
                      </div>
                    )}

                    {ev.who && (
                      <div className='text-xs text-stone-500 dark:text-stone-400 font-normal'>
                        {ev.who}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Thông báo append-only: không sửa hay xoá được */}
        <p className='text-xs text-stone-400 dark:text-stone-500 pt-2 border-t border-stone-100 dark:border-stone-800/80 italic m-0'>
          {t(
            'production.historyDrawer.appendOnlyNotice',
            'Lịch sử chỉ ghi thêm — không sửa hay xoá được.',
          )}
        </p>
      </div>
    </Drawer>
  );
};
