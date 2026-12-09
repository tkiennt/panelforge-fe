import { useTranslation } from '@/lib/i18n';
import type { SeriesReviewStatsDto } from '@/types/pipeline';
import { HBarList, Panel, StackedBarChart } from '@/shared/ui/dashboard';
import { Badge } from '@/shared/ui';

interface Props {
  stats: SeriesReviewStatsDto;
  original?: string;
}

export function SeriesProductionStats({ stats, original }: Props) {
  const { lang } = useTranslation();
  const vi = lang === 'vi';
  const { bible, stageLoads = [], editionProgress = [] } = stats;
  const translations = editionProgress.filter((row) => row.language !== original);
  const languages = [...new Set(translations.map((row) => row.language))].sort();
  const byChapter = new Map(translations.map((row) => [row.chapterId + ':' + row.language, row]));
  const status: Record<string, string> = {
    Draft: vi ? 'Bản nháp' : 'Draft',
    InReview: vi ? 'Chờ duyệt' : 'In review',
    EditorApproved: vi ? 'Editor đã duyệt' : 'Editor approved',
    Approved: vi ? 'Đã duyệt' : 'Approved',
    Published: vi ? 'Đã phát hành' : 'Published',
  };
  if (!bible?.entries && !stageLoads.length && !translations.length) return null;
  return (
    <div className='grid min-w-0 gap-4 lg:grid-cols-2'>
      {stageLoads.length > 0 && (
        <Panel title={vi ? 'Việc còn lại theo công đoạn' : 'Outstanding tasks by stage'}>
          <div className='mb-2 flex flex-wrap gap-2 text-xs'>
            <Badge tone='info'>{vi ? 'Đang xử lý' : 'Open'}</Badge>
            <Badge tone='warning'>{vi ? 'Chờ duyệt' : 'Review'}</Badge>
            <Badge tone='danger'>{vi ? 'Cần sửa' : 'Rework'}</Badge>
          </div>
          <StackedBarChart
            data={stageLoads.map((s) => ({
              label: s.stage,
              values: {
                active: s.active - s.waiting - s.rework,
                waiting: s.waiting,
                rework: s.rework,
              },
            }))}
            series={[
              { key: 'active', label: vi ? 'Đang xử lý' : 'Open', tone: 'doing' },
              { key: 'waiting', label: vi ? 'Chờ duyệt' : 'Review', tone: 'warn' },
              { key: 'rework', label: vi ? 'Cần sửa' : 'Rework', tone: 'bad' },
            ]}
          />
          <p className='mt-2 text-xs text-studio-ink-muted'>
            {vi ? 'Quá hạn' : 'Overdue'} ·{' '}
            {stageLoads.map((s) => s.stage + ' ' + s.overdue).join(' · ')}
          </p>
        </Panel>
      )}
      {!!bible?.entries && (
        <Panel
          title='Series Bible'
          note={bible.canonLocked + '/' + bible.entries + (vi ? ' đã khóa Canon' : ' canon locked')}
        >
          <HBarList
            items={[
              {
                label: vi ? 'Bản nháp' : 'Draft',
                value: bible.draft,
                max: bible.entries,
                tone: 'todo',
              },
              {
                label: vi ? 'Chờ duyệt' : 'In review',
                value: bible.conceptSubmitted,
                max: bible.entries,
                tone: 'warn',
              },
              {
                label: vi ? 'Cần sửa' : 'Rework',
                value: bible.reworkRequired,
                max: bible.entries,
                tone: 'bad',
              },
              { label: 'Canon', value: bible.canonLocked, max: bible.entries, tone: 'ok' },
            ]}
          />
        </Panel>
      )}
      {languages.length > 0 && (
        <Panel
          className='min-w-0 lg:col-span-2'
          title={vi ? 'Tiến độ bản dịch' : 'Translation progress'}
          note={vi ? 'Trang đã duyệt / tổng số trang' : 'Approved pages / all pages'}
        >
          <div className='max-h-80 overflow-auto'>
            <table className='w-full text-left text-sm tabular-nums'>
              <thead>
                <tr>
                  <th scope='col'>{vi ? 'Chương' : 'Chapter'}</th>
                  {languages.map((code) => (
                    <th scope='col' key={code} className='p-2'>
                      {code.toUpperCase()}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {stats.chapters.map((chapter) => (
                  <tr key={chapter.chapterId} className='border-t border-studio-line-soft'>
                    <th scope='row' className='py-2'>
                      {chapter.chapterNumber}
                    </th>
                    {languages.map((code) => {
                      const row = byChapter.get(chapter.chapterId + ':' + code);
                      if (!row)
                        return (
                          <td className='p-2' key={code}>
                            —
                          </td>
                        );
                      return (
                        <td key={code} className='p-2 whitespace-nowrap'>
                          <Badge
                            tone={
                              row.rework
                                ? 'warning'
                                : row.status === 'Published'
                                  ? 'success'
                                  : 'neutral'
                            }
                          >
                            {status[row.status] ?? row.status}
                          </Badge>
                          {row.total > 0 && (
                            <span className='ml-2'>
                              {row.approved}/{row.total}
                            </span>
                          )}
                          {row.waiting > 0 && (
                            <span>
                              {' '}
                              · {row.waiting} {vi ? 'chờ duyệt' : 'pending'}
                            </span>
                          )}
                          {row.rework > 0 && (
                            <span>
                              {' '}
                              · {row.rework} {vi ? 'cần sửa' : 'rework'}
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  );
}
