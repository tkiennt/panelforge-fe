import { useState } from 'react';
import { AlertTriangle, ChartColumn, Download } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import type { ChapterScriptBody } from '@/services/chapter.service';
import { downloadBlob } from '@/services/admin.service';
import { Badge, IconButton, Menu, Modal, Pressable } from '@/shared/ui';
import { printScript, scriptToCsv, scriptToText } from '../../components/script/flow/scriptExport';
import {
  MAX_PANELS_PER_PAGE,
  readScriptStats,
  type ScriptStats,
} from '../../components/script/flow/scriptStats';

interface Props {
  chapterNumber: number;
  title: string;
  /** Kịch bản đang mở, gồm cả chữ chưa lưu. */
  getBody: () => ChapterScriptBody | null;
  onGoToPage: (pageNumber: number) => void;
}

const cell = 'py-1.5 pr-4 text-left';
const num = 'py-1.5 pr-4 text-right tabular-nums';

/** SCR-32, SCR-33: thống kê và xuất kịch bản, làm hoàn toàn ở trình duyệt. */
export function ScriptReportActions({ chapterNumber, title, getBody, onGoToPage }: Props) {
  const { t } = useTranslation('production');
  const [stats, setStats] = useState<ScriptStats | null>(null);

  const exportAs = (format: 'txt' | 'csv' | 'print') => {
    const body = getBody();
    if (!body) return;
    const save = (content: string, type: string) =>
      downloadBlob(
        new Blob([content], { type: `${type};charset=utf-8` }),
        `script-ch${chapterNumber}.${format}`,
      );
    if (format === 'csv') return save(scriptToCsv(body), 'text/csv');
    const text = scriptToText(title, body, {
      page: (n) => t('scriptStudio.export.page', { n }),
      panel: (n) => t('scriptStudio.export.panel', { n }),
      thought: t('scriptStudio.export.thought'),
      narration: t('scriptStudio.gn.caption'),
      sfx: t('scriptStudio.gn.sfx'),
    });
    if (format === 'txt') save(text, 'text/plain');
    else printScript(title, text);
  };

  const heading = (key: string) => (
    <h3 className='mb-1 text-sm font-semibold text-studio-ink'>{t(`scriptStudio.stats.${key}`)}</h3>
  );
  const head = (...keys: string[]) => (
    <thead>
      <tr className='border-b border-studio-line text-studio-ink-muted'>
        {keys.map((key, i) => (
          <th key={key} scope='col' className={`${i === 0 ? cell : num} font-medium`}>
            {t(`scriptStudio.stats.col.${key}`)}
          </th>
        ))}
      </tr>
    </thead>
  );

  return (
    <>
      <IconButton
        variant='secondary'
        data-testid='open-script-stats-btn'
        icon={<ChartColumn aria-hidden='true' />}
        aria-label={t('scriptStudio.stats.title')}
        title={t('scriptStudio.stats.title')}
        onClick={() => {
          const body = getBody();
          if (body) setStats(readScriptStats(body));
        }}
      />
      <Menu
        placement='bottom-end'
        aria-label={t('scriptStudio.export.title')}
        trigger={(props) => (
          <IconButton
            {...props}
            variant='secondary'
            data-testid='export-script-btn'
            icon={<Download aria-hidden='true' />}
            aria-label={t('scriptStudio.export.title')}
            title={t('scriptStudio.export.title')}
          />
        )}
        items={[
          {
            id: 'print',
            label: t('scriptStudio.export.print'),
            onSelect: () => exportAs('print'),
          },
          { id: 'txt', label: t('scriptStudio.export.txt'), onSelect: () => exportAs('txt') },
          { id: 'csv', label: t('scriptStudio.export.csv'), onSelect: () => exportAs('csv') },
        ]}
      />
      {stats && (
        <Modal
          isOpen
          size='lg'
          title={t('scriptStudio.stats.title')}
          closeLabel={t('scriptStudio.stats.close')}
          onClose={() => setStats(null)}
          data-testid='script-stats'
        >
          <div className='space-y-6 text-sm text-studio-ink'>
            <p>
              {t('scriptStudio.stats.lines', {
                dialogue: stats.lines.dialogue,
                thought: stats.lines.thought,
                narration: stats.lines.narration,
                sfx: stats.lines.sfx,
              })}
            </p>
            {stats.speakers.length > 0 && (
              <section>
                {heading('speakers')}
                <table className='w-full'>
                  {head('speaker', 'lines', 'words')}
                  <tbody>
                    {stats.speakers.map((row) => (
                      <tr key={row.name} className='border-b border-studio-line-soft'>
                        <td className={cell}>{row.name}</td>
                        <td className={num}>{row.lines}</td>
                        <td className={num}>{row.words}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}
            <section>
              {heading('pages')}
              <table className='w-full'>
                {head('page', 'panels', 'words')}
                <tbody>
                  {stats.pages.map((page) => (
                    <tr key={page.number} className='border-b border-studio-line-soft'>
                      <td className={cell}>
                        <Pressable
                          className='font-medium text-studio-accent-text hover:underline'
                          onClick={() => {
                            setStats(null);
                            onGoToPage(page.number);
                          }}
                        >
                          {t('scriptStudio.pageJump.page', { number: page.number })}
                        </Pressable>
                        {page.speakers.length > 0 && (
                          <span className='ml-2 text-xs text-studio-ink-subtle'>
                            {page.speakers.join(', ')}
                          </span>
                        )}
                      </td>
                      <td className={num}>
                        {page.panels > MAX_PANELS_PER_PAGE && (
                          <Badge
                            tone='warning'
                            className='mr-2'
                            icon={<AlertTriangle aria-hidden='true' />}
                          >
                            {t('scriptStudio.stats.tooManyPanels', { max: MAX_PANELS_PER_PAGE })}
                          </Badge>
                        )}
                        {page.panels}
                      </td>
                      <td className={num}>{page.words}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>
        </Modal>
      )}
    </>
  );
}
