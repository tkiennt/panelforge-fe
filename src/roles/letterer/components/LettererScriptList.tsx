import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, GripVertical, MessageCircle, MessageSquare, Plus, Volume2 } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { ElementSnapshotDto } from '@/services/element.service';
import type { PageDto } from '@/services/page.service';
import { Button } from '@/shared/ui/Button';
import { Pressable } from '@/shared/ui/Pressable';
import { SegTabs } from '@/shared/ui/dashboard/SegTabs';
import { toneTokens } from '@/shared/ui/dashboard/statusTokens';
import {
  BALLOON_TYPE_LABELS,
  isOnScriptPage,
  suggestBalloonType,
} from '@/shared/features/lettering/letteringScript';
import type { ScriptLineItem } from '@/shared/features/lettering/types';
import type { BalloonType } from '@/shared/features/lettering/useLetteringBalloons';
import { DeskMenu, DeskMenuItem } from '@/shared/ui/DeskMenu';

interface ScriptRow {
  line: ScriptLineItem;
  type: BalloonType;
  text: string;
}

const EMPTY_BALLOONS = [
  ['SPEECH_BALLOON', MessageSquare, 'lettering-drag-speech'],
  ['THOUGHT_BALLOON', MessageCircle, 'lettering-drag-thought'],
  ['NARRATION_BOX', BookOpen, 'lettering-drag-narration'],
  ['SOUND_EFFECT', Volume2, 'lettering-drag-sfx'],
] as const;

export interface LettererScriptListProps {
  page: PageDto;
  scriptLines: ScriptLineItem[];
  /** Bóng của trang đang mở. */
  elements: ElementSnapshotDto[];
  selectedElementId: string | null;
  /** Dòng đã có bóng ở bất kỳ trang nào của chương. */
  linkedScriptLineIds: ReadonlySet<string>;
  /** Bóng nằm trong vùng Editor trả sửa. */
  flaggedElementIds?: ReadonlySet<string>;
  readOnly: boolean;
  onPlace: (type: BalloonType, line?: ScriptLineItem) => void;
  onOpen: (elementId: string) => void;
  onRemove: (elementId: string) => void;
  /** Nút đặt hàng loạt, nằm cạnh tiêu đề nhóm Chưa đặt khi xem một trang. */
  placeActions?: React.ReactNode;
  onDragLine?: (line: ScriptLineItem | null) => void;
}

/** Danh sách thoại của bàn chữ: chưa đặt trước, đã đặt thu gọn bên dưới, thêm bóng trống ở cuối. */
export const LettererScriptList: React.FC<LettererScriptListProps> = ({
  page,
  scriptLines,
  elements,
  selectedElementId,
  linkedScriptLineIds,
  flaggedElementIds,
  readOnly,
  onPlace,
  onOpen,
  onRemove,
  placeActions,
  onDragLine,
}) => {
  const { t } = useTranslation();
  const [scope, setScope] = useState<'page' | 'chapter'>('page');
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const rows = useMemo<ScriptRow[]>(
    () =>
      scriptLines
        .map((line) => ({ line, ...suggestBalloonType(line) }))
        .filter((row) => row.letterable)
        .filter((row) => scope === 'chapter' || isOnScriptPage(row.line, page)),
    [scriptLines, scope, page],
  );
  const elementByLineId = useMemo(
    () => new Map(elements.flatMap((el) => (el.scriptLineId ? [[el.scriptLineId, el]] : []))),
    [elements],
  );
  const isPlaced = (row: ScriptRow) =>
    elementByLineId.has(row.line.id) || linkedScriptLineIds.has(row.line.id);
  const unplaced = rows.filter((row) => !isPlaced(row));
  const placed = rows.filter(isPlaced);

  const selectedLineId = elements.find((el) => el.elementId === selectedElementId)?.scriptLineId;
  const [placedOpen, setPlacedOpen] = useState(false);
  const showPlaced = placedOpen || unplaced.length === 0 || Boolean(selectedLineId);
  useEffect(() => {
    if (!selectedLineId) return;
    document
      .querySelector(`[data-testid="lettering-script-line-${selectedLineId}"]`)
      ?.scrollIntoView?.({ block: 'nearest' });
  }, [selectedLineId]);

  const groupLabel = (line: ScriptLineItem) => {
    const panel =
      line.panelNumber != null
        ? t('artist.letteringScript.panelLabel', { n: line.panelNumber })
        : null;
    if (scope === 'page') return panel;
    const pageLabel =
      line.pageNumber != null
        ? t('artist.letteringScript.pageSuffix', { page: line.pageNumber })
        : t('artist.letteringScript.noPage');
    return [pageLabel, panel].filter(Boolean).join(' · ');
  };

  const speakerOf = ({ line, type }: ScriptRow) => {
    if (type === 'SOUND_EFFECT') return null;
    if (type === 'NARRATION_BOX') return t('artist.letteringScript.narrationSpeaker');
    const variant = line.characterVariant?.trim();
    const name = line.characterName || t('artist.letteringScript.characterFallback');
    return variant && !/^(default|mặc định)$/i.test(variant) ? `${name} (${variant})` : name;
  };

  const startDrag = (e: React.DragEvent, type: BalloonType, row?: ScriptRow) => {
    e.dataTransfer.setData(
      'application/json',
      JSON.stringify(row ? { type, scriptLine: row.line } : { type }),
    );
    if (row) e.dataTransfer.setData('text/plain', row.text);
    e.dataTransfer.effectAllowed = 'copy';
  };

  const renderRow = (row: ScriptRow) => {
    const { line, type, text } = row;
    const element = elementByLineId.get(line.id);
    const selected = Boolean(element) && selectedLineId === line.id;
    const dragging = draggingId === line.id;
    const canDrag = !readOnly && !isPlaced(row);
    const speaker = speakerOf(row);
    const body = (
      <>
        <span className='flex flex-wrap items-center gap-1.5'>
          {speaker && <span className='text-xs font-semibold text-studio-ink'>{speaker}</span>}
          <span
            data-testid={`lettering-script-kind-${line.id}`}
            className='rounded-full border border-studio-line-soft bg-studio-hover px-1.5 text-xs text-studio-ink-muted'
          >
            {BALLOON_TYPE_LABELS[type]}
          </span>
          {element?.isStale && (
            <span
              data-testid={`lettering-script-stale-${line.id}`}
              className={cn('rounded-full border px-1.5 text-xs font-medium', toneTokens.warn.chip)}
            >
              {t('artist.letteringScript.staleChip')}
            </span>
          )}
          {element && flaggedElementIds?.has(element.elementId) && (
            <span
              className={cn('rounded-full border px-1.5 text-xs font-medium', toneTokens.bad.chip)}
            >
              {t('production.lettererLetter.state.fix')}
            </span>
          )}
        </span>
        <span className='mt-0.5 block text-sm leading-snug break-words text-studio-ink'>
          {text}
        </span>
      </>
    );
    return (
      <li
        key={line.id}
        data-testid={`lettering-script-line-${line.id}`}
        data-selected={selected || undefined}
        draggable={canDrag}
        onDragStart={(e) => {
          if (!canDrag) return;
          startDrag(e, type, row);
          setDraggingId(line.id);
          onDragLine?.(line);
        }}
        onDragEnd={() => {
          setDraggingId(null);
          onDragLine?.(null);
        }}
        className={cn(
          'flex items-start gap-2 rounded-lg border bg-studio-paper-pure p-2.5 transition-colors',
          canDrag && 'cursor-grab active:cursor-grabbing',
          selected || dragging
            ? 'border-studio-accent bg-studio-accent-soft'
            : 'border-studio-line-card hover:border-studio-line-control',
        )}
      >
        {canDrag && (
          <GripVertical
            className='mt-0.5 size-4 shrink-0 text-studio-ink-faint'
            aria-hidden='true'
          />
        )}
        {element ? (
          <Pressable
            aria-pressed={selected}
            onClick={() => onOpen(element.elementId)}
            className='min-w-0 flex-1 rounded text-left'
          >
            {body}
          </Pressable>
        ) : (
          <div className='min-w-0 flex-1'>{body}</div>
        )}
        {dragging ? (
          <span className='shrink-0 text-xs font-medium text-studio-accent-text'>
            {t('production.lettererDesk.dragging')}
          </span>
        ) : element ? (
          <Button
            size='sm'
            variant='ghost'
            data-testid={`lettering-script-remove-${line.id}`}
            disabled={readOnly}
            onClick={() => onRemove(element.elementId)}
          >
            {t('artist.letteringScript.remove')}
          </Button>
        ) : (
          !isPlaced(row) && (
            <Button
              size='sm'
              variant='secondary'
              data-testid={`lettering-script-place-${line.id}`}
              disabled={readOnly}
              onClick={() => onPlace(type, line)}
            >
              {t('artist.letteringScript.place')}
            </Button>
          )
        )}
      </li>
    );
  };

  const renderGroups = (items: ScriptRow[]) => {
    const groups: { label: string | null; rows: ScriptRow[] }[] = [];
    for (const row of items) {
      const label = groupLabel(row.line);
      const last = groups[groups.length - 1];
      if (last && last.label === label) last.rows.push(row);
      else groups.push({ label, rows: [row] });
    }
    return groups.map((group) => (
      <div key={`${group.label}-${group.rows[0].line.id}`} className='space-y-1.5'>
        {group.label && (
          <p
            data-testid={`lettering-group-${group.rows[0].line.id}`}
            className='text-xs font-semibold text-studio-ink-muted'
          >
            {group.label}
          </p>
        )}
        <ul className='space-y-1.5'>{group.rows.map(renderRow)}</ul>
      </div>
    ));
  };

  return (
    <div data-testid='letterer-script-list' className='space-y-4 p-4'>
      <div className='flex items-center justify-between gap-2'>
        <h2 className='text-sm font-bold text-studio-ink'>
          {scope === 'page'
            ? t('production.lettererDesk.linesTitle', { page: page.pageNumber })
            : t('production.lettererDesk.linesTitleChapter')}
        </h2>
        <SegTabs
          aria-label={t('artist.letteringScript.scopeAriaLabel')}
          value={scope}
          onChange={(id) => setScope(id as 'page' | 'chapter')}
          items={[
            {
              id: 'page',
              label: t('artist.letteringScript.scopePage'),
              testId: 'lettering-scope-page',
            },
            {
              id: 'chapter',
              label: t('artist.letteringScript.scopeChapter'),
              testId: 'lettering-scope-chapter',
            },
          ]}
        />
      </div>

      {rows.length === 0 ? (
        <p className='text-sm text-studio-ink-subtle'>{t('production.lettererDesk.noLines')}</p>
      ) : unplaced.length === 0 ? (
        <p className={cn('text-sm', toneTokens.ok.text)}>
          {t('production.lettererDesk.allPlaced')}
        </p>
      ) : (
        <section className='space-y-3'>
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <h3 className='text-xs font-semibold text-studio-ink'>
              {t('production.lettererDesk.unplacedGroup', { count: unplaced.length })}
            </h3>
            {scope === 'page' && placeActions}
          </div>
          {renderGroups(unplaced)}
        </section>
      )}

      {placed.length > 0 && (
        <details
          open={showPlaced}
          onToggle={(e) => setPlacedOpen(e.currentTarget.open)}
          data-testid='letterer-placed-lines'
          className='border-t border-studio-line-soft pt-3'
        >
          <summary className='focus-ring cursor-pointer rounded text-xs font-semibold text-studio-ink'>
            {t('production.lettererDesk.placedGroup', { count: placed.length })}
          </summary>
          <div className='mt-3 space-y-3'>{renderGroups(placed)}</div>
        </details>
      )}

      {!readOnly && (
        <div className='border-t border-studio-line-soft pt-3'>
          <DeskMenu
            label={t('artist.letteringScript.addEmptyBalloon')}
            leadingIcon={<Plus className='h-3.5 w-3.5' aria-hidden='true' />}
            variant='secondary'
            testId='letterer-add-balloon'
          >
            {EMPTY_BALLOONS.map(([type, Icon, testId]) => (
              <DeskMenuItem
                key={type}
                testId={testId}
                icon={<Icon className='h-3.5 w-3.5' aria-hidden='true' />}
                onSelect={() => onPlace(type)}
                onDragStart={(e) => startDrag(e, type)}
              >
                {BALLOON_TYPE_LABELS[type]}
              </DeskMenuItem>
            ))}
          </DeskMenu>
        </div>
      )}
    </div>
  );
};
