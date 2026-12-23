import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { ChevronLeft, ChevronRight, PencilLine } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import {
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

  return (
    <div className='flex-1 min-h-0 min-w-0 overflow-y-auto bg-studio-paper-warm'>
      <div className='mx-auto flex max-w-6xl flex-col gap-4 px-4 py-4 lg:flex-row lg:items-start sm:px-6'>
        <div className='min-w-0 flex-1 space-y-4'>
          {hasUnsavedText && <Alert tone='info'>{t('writer.panelMode.unsavedHint')}</Alert>}
          {data.chapter.versionShown && (
            <Badge tone='neutral' size='sm'>
              {t('writer.panelMode.versionShown', { number: data.chapter.versionShown.number })}
            </Badge>
          )}
          {!page ? (
            <p className='text-sm text-studio-ink-subtle'>{t('writer.panelMode.empty')}</p>
          ) : (
            <>
              <div className='flex items-center justify-between gap-2'>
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
                  <Card
                    key={card.panelNumber}
                    as='section'
                    featured={isSelected}
                    data-testid='panel-mode-card'
                    aria-current={isSelected || undefined}
                    className='min-w-0'
                  >
                    <div className='flex flex-wrap items-center justify-between gap-2 border-b border-studio-line-soft px-4 py-2'>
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
                        className='border-b border-studio-line-soft px-4 py-2 text-sm text-studio-ink-muted'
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
                  </Card>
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
        <div className='min-w-0 lg:sticky lg:top-4 lg:w-80 lg:shrink-0'>
          <PanelLinksColumn
            panel={panel}
            line={line}
            chapterBeats={data.chapterBeats}
            canEdit={canEdit}
            onCreateEntry={onCreateEntry}
            beatContext={beatContext}
          />
        </div>
      </div>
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
