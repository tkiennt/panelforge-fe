import React, { useMemo, useState } from 'react';
import { CircleAlert, Lock } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Badge, Button } from '@/shared/ui';
import { Pressable } from '@/shared/ui/Pressable';
import { formatWorkDayMonth, formatWorkDeadlineTime } from '@/shared/lib/workDisplay';
import type { ChapterPanelRef, ScriptLineItem } from '@/shared/features/lettering/types';
import type { ChangeRequestDto } from '@/types/pipeline';
import { hasChangeRequestLocation } from '../../utils/changeRequestLocation';
import type { BibleEntityItem } from './ArtistCanvaSidebar';
import { lineKind, mentionedEntities } from './scriptLabels';

interface ArtistPageRequestsProps {
  /** Yêu cầu sửa còn mở của trang đang xem. */
  requests: ChangeRequestDto[];
  onLocate: (request: ChangeRequestDto) => void;
  onOpenAll: () => void;
  /** Số ghim của yêu cầu trên trang. */
  markNumberById?: Record<string, number>;
  /** Báo đã sửa kèm ghi chú; bỏ trống khi không được sửa. */
  onResolve?: (requestId: string, note?: string) => Promise<void> | void;
  isResolving?: boolean;
}

/** Yêu cầu sửa của trang, đặt trên cùng cột phải vì là việc phải làm trước. */
export const ArtistPageRequests: React.FC<ArtistPageRequestsProps> = ({
  requests,
  onLocate,
  onOpenAll,
  markNumberById = {},
  onResolve,
  isResolving = false,
}) => {
  const { t, lang } = useTranslation('artist');
  const [notes, setNotes] = useState<Record<string, string>>({});
  if (requests.length === 0) return null;
  return (
    <section
      data-testid='artist-page-requests'
      aria-label={t('pageBrief.requestsTitle', { count: requests.length })}
      className='m-4 mb-0 space-y-3 rounded-xl border border-studio-danger/30 bg-studio-danger-soft p-3'
    >
      <h2 className='flex items-center gap-1.5 text-sm font-medium text-studio-danger'>
        <CircleAlert className='size-4 shrink-0' aria-hidden='true' />
        {t('pageBrief.requestsTitle', { count: requests.length })}
      </h2>
      <ul className='space-y-3'>
        {requests.map((request) => (
          <li key={request.id} className='space-y-1'>
            <p className='text-sm break-words whitespace-pre-line text-studio-ink'>
              {markNumberById[request.id] !== undefined && (
                <span className='mr-1.5 inline-flex size-5 items-center justify-center rounded-full bg-studio-danger text-xs font-bold text-studio-paper-pure'>
                  {markNumberById[request.id]}
                </span>
              )}
              {request.description}
            </p>
            <div className='flex items-center justify-between gap-2'>
              <time
                dateTime={request.createdAt}
                className='font-mono text-xs text-studio-ink-subtle'
              >
                {formatWorkDayMonth(request.createdAt, lang)} ·{' '}
                {formatWorkDeadlineTime(request.createdAt, lang)}
              </time>
              {hasChangeRequestLocation(request) && (
                <Button size='sm' variant='ghost' onClick={() => onLocate(request)}>
                  {t('pageBrief.locate')}
                </Button>
              )}
            </div>
            {onResolve && (
              <div className='flex items-center gap-2'>
                <input
                  type='text'
                  value={notes[request.id] ?? ''}
                  onChange={(e) => setNotes((prev) => ({ ...prev, [request.id]: e.target.value }))}
                  placeholder={t('pageBrief.resolveNote')}
                  aria-label={t('pageBrief.resolveNote')}
                  className='focus-ring h-8 min-w-0 flex-1 rounded-lg border border-studio-line-control bg-studio-paper-pure px-2.5 text-xs text-studio-ink placeholder:text-studio-ink-subtle'
                />
                <Button
                  size='sm'
                  variant='secondary'
                  disabled={isResolving}
                  data-testid={`page-request-resolve-${request.id}`}
                  onClick={() => void onResolve(request.id, notes[request.id]?.trim() || undefined)}
                >
                  {t('pageBrief.resolve')}
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
      <Button size='sm' variant='ghost' onClick={onOpenAll}>
        {t('pageBrief.openRequests')}
      </Button>
    </section>
  );
};

interface ArtistPageBriefProps {
  pageId: string;
  pageNumber: number;
  scriptLines: ScriptLineItem[];
  panels: ChapterPanelRef[];
  bibleEntities: BibleEntityItem[];
  isScriptLocked?: boolean;
  isLoading?: boolean;
  selectedPanelId: string | null;
  onSelectPanel: (panelId: string) => void;
  onOpenBible: () => void;
}

interface PanelBrief {
  key: string;
  panelId?: string;
  panelNumber: number;
  direction?: string | null;
  lines: ScriptLineItem[];
}

/** Kịch bản và mục Bible của đúng trang đang vẽ, để không phải mở ngăn Kịch bản. */
export const ArtistPageBrief: React.FC<ArtistPageBriefProps> = ({
  pageId,
  pageNumber,
  scriptLines,
  panels,
  bibleEntities,
  isScriptLocked = false,
  isLoading = false,
  selectedPanelId,
  onSelectPanel,
  onOpenBible,
}) => {
  const { t } = useTranslation('artist');
  const pageLines = useMemo(
    () => scriptLines.filter((l) => l.pageNumber === pageNumber || l.pageId === pageId),
    [scriptLines, pageId, pageNumber],
  );
  const groups = useMemo(() => {
    const map = new Map<number, PanelBrief>();
    for (const panel of panels) {
      if (panel.pageNumber !== pageNumber || panel.panelNumber == null) continue;
      map.set(panel.panelNumber, {
        key: panel.id,
        panelId: panel.id,
        panelNumber: panel.panelNumber,
        direction: panel.direction,
        lines: [],
      });
    }
    for (const line of pageLines) {
      const number = line.panelNumber ?? 0;
      const group = map.get(number) ?? {
        key: `line-${number}`,
        panelId: line.panelId,
        panelNumber: number,
        lines: [],
      };
      group.lines.push(line);
      map.set(number, group);
    }
    return [...map.values()]
      .filter((group) => group.direction || group.lines.length > 0)
      .sort((a, b) => a.panelNumber - b.panelNumber);
  }, [panels, pageLines, pageNumber]);
  const entities = useMemo(
    () => mentionedEntities(pageLines, bibleEntities),
    [pageLines, bibleEntities],
  );

  return (
    <div data-testid='artist-page-brief' className='space-y-4 p-4'>
      <section aria-label={t('pageBrief.scriptTitle', { page: pageNumber })}>
        <div className='flex items-center justify-between gap-2 pb-2'>
          <h2 className='text-sm font-bold text-studio-ink'>
            {t('pageBrief.scriptTitle', { page: pageNumber })}
          </h2>
          {isScriptLocked && (
            <Badge tone='success' size='sm' icon={<Lock aria-hidden='true' />}>
              {t('pageBrief.scriptLocked')}
            </Badge>
          )}
        </div>
        {groups.length === 0 ? (
          <p className='py-3 text-sm text-studio-ink-subtle'>
            {isLoading ? t('common.loading') : t('pageBrief.scriptEmpty')}
          </p>
        ) : (
          <ol className='space-y-2'>
            {groups.map((group) => {
              const isSelected = Boolean(group.panelId) && group.panelId === selectedPanelId;
              const label =
                group.panelNumber > 0
                  ? t('pageBrief.panel', { panel: group.panelNumber })
                  : t('pageBrief.noPanel');
              return (
                <li
                  key={group.key}
                  data-testid={`page-brief-panel-${group.panelNumber}`}
                  className={cn(
                    'space-y-1.5 rounded-lg border p-3 text-sm text-studio-ink',
                    isSelected
                      ? 'border-studio-accent bg-studio-accent-soft'
                      : 'border-studio-line-card bg-studio-paper-pure',
                  )}
                >
                  {group.panelId ? (
                    <Pressable
                      aria-pressed={isSelected}
                      onClick={() => onSelectPanel(group.panelId!)}
                      className='rounded text-xs font-semibold text-studio-accent-text hover:underline'
                    >
                      {label}
                    </Pressable>
                  ) : (
                    <p className='text-xs font-semibold text-studio-ink-muted'>{label}</p>
                  )}
                  {group.direction && (
                    <p className='text-studio-ink-muted italic'>{group.direction}</p>
                  )}
                  {group.lines.map((line) => (
                    <React.Fragment key={line.id}>
                      {line.stageDirection && line.stageDirection !== group.direction && (
                        <p className='text-studio-ink-muted italic'>{line.stageDirection}</p>
                      )}
                      {line.dialogueText && (
                        <p>
                          {lineKind(line) === 'dialogue' && line.characterName && (
                            <strong className='font-semibold uppercase'>
                              {line.characterName}:{' '}
                            </strong>
                          )}
                          {line.dialogueText}
                        </p>
                      )}
                    </React.Fragment>
                  ))}
                </li>
              );
            })}
          </ol>
        )}
      </section>
      {entities.length > 0 && (
        <section
          aria-labelledby='artist-page-brief-bible'
          className='space-y-2 border-t border-studio-line-soft pt-3'
        >
          <h2 id='artist-page-brief-bible' className='text-xs font-semibold text-studio-ink-muted'>
            {t('pageBrief.bibleTitle')}
          </h2>
          <ul className='flex flex-wrap gap-1.5'>
            {entities.map((entity) => (
              <li key={entity.id}>
                <Pressable
                  onClick={onOpenBible}
                  className='inline-flex items-center gap-1 rounded-full border border-studio-line bg-studio-zone px-2.5 py-1 text-xs text-studio-ink hover:bg-studio-hover'
                >
                  {entity.status === 'CanonLocked' && (
                    <Lock className='size-3' aria-label={t('canvaSidebar.canonLocked')} />
                  )}
                  {entity.name}
                </Pressable>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
};
