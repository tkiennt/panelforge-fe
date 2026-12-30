import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileDown, X } from 'lucide-react';
import { exportService, type ExportJobDto, type ExportPresetCode } from '@/services/export.service';
import { StatusText } from '@/shared/ui/dashboard/StatusText';
import { Button } from '@/shared/ui';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { formatDateTime } from '@/shared/ui/dashboard/format';
import { useTranslation } from '@/lib/i18n';

const FORMATS: ExportPresetCode[] = ['PDF', 'CBZ', 'PAGE_IMAGES', 'WEBTOON', 'OPEN_JSON'];

const isRunning = (jobs: ExportJobDto[]) =>
  jobs.some((j) => j.status === 'Queued' || j.status === 'Processing');

export interface ChapterExportPanelProps {
  chapterId: string;
  onShowToast?: (title: string, desc: string) => void;
}

/** Export packages (BR export) for a locked chapter: pick formats, queue jobs, download. */
export const ChapterExportPanel: React.FC<ChapterExportPanelProps> = ({
  chapterId,
  onShowToast,
}) => {
  const { t } = useTranslation('production');
  const queryClient = useQueryClient();
  const [formats, setFormats] = useState<ExportPresetCode[]>(['PDF']);
  const jobsKey = ['chapters', chapterId, 'exports'];

  const { data: jobs = [] } = useQuery({
    queryKey: jobsKey,
    queryFn: () => exportService.getExports(chapterId),
    refetchInterval: (query) => (isRunning(query.state.data ?? []) ? 3000 : false),
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: jobsKey });
  const toastError = (title: string) => (err: Error) => onShowToast?.(title, err.message);

  const createJobs = useMutation({
    mutationFn: async () => {
      const results = await Promise.allSettled(
        formats.map((f) => exportService.createExport(chapterId, f)),
      );
      results.forEach((r, i) => {
        if (r.status === 'rejected')
          onShowToast?.(
            t('producer.exportView.exportFormatError', { format: formats[i] }),
            r.reason?.message,
          );
      });
      if (results.some((r) => r.status === 'fulfilled'))
        onShowToast?.(t('producer.exportView.queuedTitle'), t('producer.exportView.queuedDesc'));
    },
    onSettled: refresh,
  });

  const download = useMutation({
    mutationFn: (job: ExportJobDto) => exportService.downloadExport(chapterId, job),
    onSuccess: refresh,
    onError: toastError(t('producer.exportView.downloadError')),
  });

  const cancel = useMutation({
    mutationFn: (job: ExportJobDto) => exportService.cancelExport(chapterId, job.id),
    onSuccess: refresh,
    onError: toastError(t('producer.exportView.cancelError')),
  });

  const toggleFormat = (code: ExportPresetCode) =>
    setFormats((prev) => (prev.includes(code) ? prev.filter((f) => f !== code) : [...prev, code]));

  return (
    <Panel
      emphasis='frame'
      icon={FileDown}
      title={t('production.postTab.exportTitle', 'Xuất file')}
      actions={
        <Button
          variant='secondary'
          size='sm'
          loading={createJobs.isPending}
          disabled={formats.length === 0}
          leadingIcon={<Download aria-hidden='true' />}
          onClick={() => createJobs.mutate()}
        >
          {t('production.postTab.exportBtn', 'Tạo gói')}
        </Button>
      }
    >
      <fieldset className='flex flex-wrap gap-2'>
        <legend className='sr-only'>{t('producer.exportView.formatLegend')}</legend>
        {FORMATS.map((code) => (
          <label
            key={code}
            className={`inline-flex items-center gap-1.5 px-3 py-1 min-h-10 focus-within:outline-2 focus-within:outline-studio-focus-ring border text-xs cursor-pointer transition-colors ${
              formats.includes(code)
                ? 'border-studio-ink bg-studio-hover text-studio-ink font-semibold'
                : 'border-studio-line bg-studio-paper-pure text-studio-ink-muted hover:border-studio-line-control hover:text-studio-ink'
            }`}
          >
            <input
              type='checkbox'
              className='sr-only'
              checked={formats.includes(code)}
              onChange={() => toggleFormat(code)}
            />
            {t(`producer.exportView.formats.${code}.label`)}
          </label>
        ))}
      </fieldset>

      {jobs.length > 0 && (
        <ul className='mt-3 divide-y divide-studio-line-soft text-xs'>
          {jobs.map((job) => (
            <li key={job.id} className='flex flex-wrap items-center gap-2 py-2'>
              <span className='font-semibold text-studio-ink'>{job.format}</span>
              <StatusText
                tone={
                  job.status === 'Completed'
                    ? 'done'
                    : job.status === 'Failed'
                      ? 'rework'
                      : 'waiting'
                }
              >
                {' '}
                {t(`producer.exportView.status.${job.status}`)}
              </StatusText>
              <span className='text-studio-ink-muted tabular-nums'>
                {formatDateTime(job.createdAt)}
              </span>
              {job.status === 'Failed' && job.error && (
                <span className='order-last basis-full text-studio-danger'>{job.error}</span>
              )}
              <span className='flex-1' />
              {job.status === 'Completed' && (
                <Button
                  variant='secondary'
                  size='sm'
                  leadingIcon={<Download aria-hidden='true' />}
                  onClick={() => download.mutate(job)}
                >
                  {t('producer.exportView.downloadBtn')}
                </Button>
              )}
              {job.status === 'Queued' && (
                <Button
                  variant='secondary'
                  size='sm'
                  leadingIcon={<X aria-hidden='true' />}
                  onClick={() => cancel.mutate(job)}
                >
                  {t('producer.exportView.cancelBtn')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
};
