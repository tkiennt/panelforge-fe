import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { ChevronLeft, ChevronRight, Lock, PencilLine } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import {
  beatLetter,
  storyService,
  type ChapterStoryboard,
  type StoryboardLine,
} from '@/services/story.service';
import { Alert, Badge, Button, Card, IconButton, Spinner } from '@/shared/ui';
import { PanelLinksColumn, type CreateEntry } from './PanelLinksColumn';
import type { StoryWriteContext } from './PanelBeatControls';

export interface PanelRef {
  pageNumber: number;
  panelNumber: number;
}

interface Props {
  chapterId: string;
  seriesId?: string;
  /** Series Writer: attaches and retracts thread beats; other roles only read them. */
  isWriter: boolean;
  /** Writer on an unlocked script: may create Bible entries from a line. */
  canEdit: boolean;
  /** Changes identity after every working-copy save; the storyboard only shows saved lines. */
  savedLines: unknown;
  hasUnsavedText: boolean;
  selected: PanelRef | null;
  urlPanelId: string | null;
  onSelectPanel: (panel: PanelRef, panelId: string | null) => void;
  onEditPanel: (panel: PanelRef) => void;
  onCreateEntry: CreateEntry;
  /** Cột phải của bàn viết để vẽ Liên kết khung vào; không truyền thì cột nằm ngay cạnh các khung. */
  linksHost?: HTMLElement | null;
}

/** MIG-11: read-only "Theo khung" view of the chapter script. Editing happens in text mode (MIG-Q3). */
export function ScriptPanelMode({
  chapterId,
  seriesId,
  isWriter,
  canEdit,
  savedLines,
  hasUnsavedText,
  selected,
  urlPanelId,
  onSelectPanel,
  onEditPanel,
  onCreateEntry,
  linksHost,
}: Props) {
  const { t } = useTranslation();
  const storyboard = useQuery({
    queryKey: ['chapter-storyboard', chapterId],
    queryFn: () => storyService.storyboard(chapterId),
    retry: false,
  });
  const threads = useQuery({
    queryKey: ['story-threads', seriesId],
    queryFn: () => storyService.threads(seriesId!),
    enabled: isWriter && Boolean(seriesId),
    retry: false,
  });
  const { refetch } = storyboard;
  const seenLines = useRef(savedLines);
  useEffect(() => {
    if (seenLines.current === savedLines) return;
    seenLines.current = savedLines;
    void refetch();
  }, [savedLines, refetch]);

  if (storyboard.isPending) {
    return (
      <div className='flex flex-1 flex-col items-center justify-center p-12 text-center'>
        <Spinner size='lg' tone='brand' className='mx-auto mb-3 flex w-fit' />
        <p className='text-sm text-studio-ink-subtle'>{t('writer.panelMode.loading')}</p>
      </div>
    );
  }
  if (storyboard.isError) {
    const message = isAxiosError<{ error?: string }>(storyboard.error)
      ? storyboard.error.response?.data?.error
      : undefined;
    return (
      <div className='flex-1 p-4'>
        <Alert tone='danger'>{message || t('writer.panelMode.loadFailed')}</Alert>
      </div>
    );
  }

  return (
    <Board
      data={storyboard.data}
      beatContext={
        isWriter && seriesId
          ? {
              seriesId,
              chapterId: storyboard.data.chapter.id,
              threads: threads.data ?? [],
              onChanged: () => void Promise.all([refetch(), threads.refetch()]),
            }
          : undefined
      }
      canEdit={canEdit}
      hasUnsavedText={hasUnsavedText}
      selected={selected}
      urlPanelId={urlPanelId}
      onSelectPanel={onSelectPanel}
      onEditPanel={onEditPanel}
      onCreateEntry={onCreateEntry}
      linksHost={linksHost}
    />
  );
}

function Board({
  data,
  canEdit,
  hasUnsavedText,
  selected,
  urlPanelId,
  onSelectPanel,
  onEditPanel,
  onCreateEntry,
  linksHost,
  beatContext,
}: Omit<Props, 'chapterId' | 'seriesId' | 'isWriter' | 'savedLines'> & {
  data: ChapterStoryboard;
  beatContext?: StoryWriteContext;
}) {
  const { t } = useTranslation();
  const [lineOrder, setLineOrder] = useState<number | null>(null);
  const pages = data.pages;
  const byUrl = urlPanelId
    ? pages
        .flatMap((page) => page.panels.map((panel) => ({ page, panel })))
        .find(({ panel }) => panel.panelId === urlPanelId)
    : undefined;
  // The selection wins; the URL only seeds it (deep link), since the URL updates a render after the state.
  const bySelected = pages.find((p) => p.pageNumber === selected?.pageNumber);
  const page = bySelected ?? byUrl?.page ?? pages[0];
  const panel = bySelected
    ? (page?.panels.find((p) => p.panelNumber === selected?.panelNumber) ?? page?.panels[0])
    : (byUrl?.panel ?? page?.panels[0]);
  const line = panel?.lines.find((l) => l.lineOrder === lineOrder);
  // Keep the parent's selection and the URL on the panel actually shown (deep link, first panel fallback).
  const shownPage = page?.pageNumber;
  const shownPanel = panel?.panelNumber;
  const shownId = panel?.panelId ?? null;
  useEffect(() => {
    if (shownPage === undefined || shownPanel === undefined) return;
    if (selected?.pageNumber === shownPage && selected.panelNumber === shownPanel) return;
    onSelectPanel({ pageNumber: shownPage, panelNumber: shownPanel }, shownId);
  }, [shownPage, shownPanel, shownId, selected, onSelectPanel]);
  const pageIndex = page ? pages.indexOf(page) : -1;

  const select = (
    pageNumber: number,
    next = pages.find((p) => p.pageNumber === pageNumber)?.panels[0],
  ) => onSelectPanel({ pageNumber, panelNumber: next?.panelNumber ?? 0 }, next?.panelId ?? null);
  const goToPage = (index: number) => {
    setLineOrder(null);
    select(pages[index].pageNumber);
  };

  const links = (
    <PanelLinksColumn
      panel={panel}
      line={line}
      chapterBeats={data.chapterBeats}
      canEdit={canEdit}
      onCreateEntry={onCreateEntry}
      beatContext={beatContext}
    />
  );

  return (
    <div className='flex min-h-0 min-w-0 flex-1'>
      <div className='min-w-0 flex-1 overflow-y-auto bg-studio-canvas px-6 py-6'>
        <div className='mx-auto max-w-[680px] space-y-4'>
          {hasUnsavedText && (
            <Alert tone='info'>
              {t(page ? 'writer.panelMode.unsavedHint' : 'writer.panelMode.unsavedEmpty')}
            </Alert>
          )}
          {data.chapter.versionShown && (
            <p className='text-xs text-studio-ink-muted'>
              {t('writer.panelMode.versionShown', { number: data.chapter.versionShown.number })}
            </p>
          )}
          {!page ? (
            !hasUnsavedText && (
              <p className='text-sm text-studio-ink-subtle'>{t('writer.panelMode.empty')}</p>
            )
          ) : (
            <>
              <div className='flex items-center gap-4'>
                <IconButton
                  size='sm'
                  variant='secondary'
                  icon={<ChevronLeft aria-hidden='true' />}
                  aria-label={t('writer.panelMode.prevPage')}
                  disabled={pageIndex <= 0}
                  onClick={() => goToPage(pageIndex - 1)}
                />
                <h2 className='text-sm font-semibold text-studio-ink'>
                  {t('writer.panelMode.pageOf', { page: page.pageNumber, total: pages.length })}
                </h2>
                <IconButton
                  size='sm'
                  variant='secondary'
                  icon={<ChevronRight aria-hidden='true' />}
                  aria-label={t('writer.panelMode.nextPage')}
                  disabled={pageIndex >= pages.length - 1}
                  onClick={() => goToPage(pageIndex + 1)}
                />
              </div>
              {page.panels.map((card) => {
                const isSelected = card === panel;
                const ref = { pageNumber: page.pageNumber, panelNumber: card.panelNumber };
                return (
                  <section
                    key={card.panelNumber}
                    data-testid='panel-mode-card'
                    aria-current={isSelected || undefined}
                    className={cn(
                      'min-w-0 border bg-studio-paper-pure text-studio-ink',
                      isSelected
                        ? 'border-studio-accent ring-1 ring-studio-accent'
                        : 'border-studio-line-soft',
                    )}
                  >
                    <div className='flex flex-wrap items-center justify-between gap-2 px-4 pt-3'>
                      <Button
                        size='sm'
                        variant='ghost'
                        aria-pressed={isSelected}
                        aria-label={t('writer.panelMode.selectPanel', { number: card.panelNumber })}
                        onClick={() => {
                          setLineOrder(null);
                          select(page.pageNumber, card);
                        }}
                      >
                        {t('writer.panelMode.panel', { number: card.panelNumber })}
                      </Button>
                      {canEdit && (
                        <Button size='sm' variant='secondary' onClick={() => onEditPanel(ref)}>
                          <PencilLine aria-hidden='true' />
                          {t('writer.panelMode.editPanel')}
                        </Button>
                      )}
                    </div>
                    {card.direction && (
                      <p
                        className='px-6 py-1 text-sm italic text-studio-ink-muted'
                        data-testid='panel-mode-direction'
                      >
                        {card.direction}
                      </p>
                    )}
                    {card.lines.length === 0 ? (
                      <p className='px-4 py-3 text-sm text-studio-ink-subtle'>
                        {t('writer.panelMode.noLines')}
                      </p>
                    ) : (
                      <ul className='space-y-1 p-2'>
                        {card.lines.map((item) => (
                          <li key={item.lineOrder}>
                            <Button
                              variant='ghost'
                              aria-pressed={isSelected && item.lineOrder === lineOrder}
                              className='h-auto w-full justify-start whitespace-normal text-left font-normal aria-pressed:bg-studio-accent-soft'
                              onClick={() => {
                                if (!isSelected) select(page.pageNumber, card);
                                setLineOrder(item.lineOrder);
                              }}
                            >
                              <LineText line={item} />
                            </Button>
                          </li>
                        ))}
                      </ul>
                    )}
                    {(card.bibleEntries.length > 0 || card.beats.length > 0) && (
                      <ul
                        aria-label={t('writer.panelMode.links')}
                        className='mx-4 flex flex-wrap gap-1.5 border-t border-studio-line-soft py-3'
                      >
                        {card.bibleEntries.map((entry) => (
                          <li key={entry.id}>
                            <Badge
                              tone={entry.canonStatus === 'CanonLocked' ? 'neutral' : 'warning'}
                              size='sm'
                              icon={
                                entry.canonStatus === 'CanonLocked' ? (
                                  <Lock aria-hidden='true' />
                                ) : undefined
                              }
                            >
                              {entry.name}
                            </Badge>
                          </li>
                        ))}
                        {card.beats.map((beat) => (
                          <li key={beat.beatId}>
                            <Badge tone='neutral' size='sm' radius='md' title={beat.threadTitle}>
                              <span className='font-mono font-bold'>
                                {beatLetter[beat.beatKind]}
                              </span>
                              {t(`features.story.beat.${beat.beatKind}`)}
                            </Badge>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                );
              })}
            </>
          )}
          {data.unplacedLines.length > 0 && (
            <Card as='section' title={t('writer.panelMode.unplaced')} className='min-w-0'>
              <ul className='space-y-2'>
                {data.unplacedLines.map((item) => (
                  <li key={item.lineOrder}>
                    <LineText line={item} />
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
      {linksHost === undefined ? (
        <div className='w-80 shrink-0 overflow-y-auto border-l border-studio-line'>{links}</div>
      ) : (
        linksHost && createPortal(links, linksHost)
      )}
    </div>
  );
}

function LineText({ line }: { line: StoryboardLine }) {
  const { t } = useTranslation();
  // The editor calls a Narration line "action" (Lời dẫn).
  const type = line.type === 'Narration' ? 'action' : line.type.toLowerCase();
  return (
    <span className='block min-w-0 text-sm text-studio-ink [overflow-wrap:anywhere]'>
      <span className='mr-2 text-xs font-semibold text-studio-ink-muted'>
        {type === 'thought'
          ? t('production.scriptTab.thought')
          : t(`production.scriptStudio.gn.el.${type}`, line.type)}
      </span>
      {line.characterName && <span className='mr-1 font-semibold'>{line.characterName}:</span>}
      {line.text}
    </span>
  );
}
