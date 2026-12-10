import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { buildChapterProductionUrl } from '@/app/routePaths';
import { bibleService } from '@/services/bible.service';
import type { ChapterDto } from '@/services/chapter.service';
import { isMyBibleTodoCell } from '@/shared/lib/myTodos';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { TaskCard } from './TaskCard';
import { boardTaskFromBibleCell } from './taskBoardModel';
import { useBoardFormat } from './useBoardFormat';

export function ChapterBibleWorkCards({
  chapter,
  editor = false,
}: {
  chapter: Pick<ChapterDto, 'id' | 'seriesId' | 'chapterNumber'>;
  editor?: boolean;
}) {
  const navigate = useNavigate();
  const { t } = useBoardFormat();
  const [now] = useState(() => Date.now());
  const { data: cells = [] } = useQuery({
    queryKey: ['bible-work-cells', chapter.seriesId, 'all'],
    queryFn: () => bibleService.getBibleWorkCells(chapter.seriesId, false),
    staleTime: 30_000,
  });
  const chapterCells = cells.filter((cell) =>
    cell.kind === 'GateBlock'
      ? cell.chapterId === chapter.id
      : cell.waitingChapterNumbers.includes(chapter.chapterNumber),
  );
  if (chapterCells.length === 0) return null;

  return (
    <Panel title={t('taskBoard.columns.bible')} count={chapterCells.length}>
      <ul className='grid gap-2 sm:grid-cols-2 lg:grid-cols-3'>
        {chapterCells.map((cell) => {
          const task = boardTaskFromBibleCell(
            cell,
            { id: cell.seriesId, title: cell.seriesTitle, colorClass: '' },
            now,
          );
          const href =
            editor && cell.kind === 'GateBlock'
              ? buildChapterProductionUrl(cell.workspaceId, cell.seriesId, {
                  chapterId: chapter.id,
                  tab: 'script',
                  sub: 'bible',
                })
              : task.href;
          return (
            <li key={task.taskId}>
              <TaskCard
                task={task}
                now={now}
                showSeries={false}
                mine={isMyBibleTodoCell(cell)}
                onOpen={() => {
                  if (href) navigate(href);
                }}
              />
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
