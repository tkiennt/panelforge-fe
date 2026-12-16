import { useState } from 'react';
import { BookOpen } from 'lucide-react';
import {
  AvatarInitials,
  BarChart,
  BulletBar,
  DashboardEmptyState,
  DashboardErrorState,
  FilterChips,
  GanttTimeline,
  HBarList,
  KpiCard,
  KpiRow,
  MiniBars,
  Odometer,
  Panel,
  PhaseBar,
  PhasePill,
  SectionHeader,
  SegTabPanel,
  SegTabs,
  SkeletonBone,
  StackedBarChart,
  StageLegend,
  StageStackBar,
  StatCard,
  StatusPill,
  StorageMeter,
  SummaryBand,
  phaseTokens,
  taskStatusTokens,
  type ProductionPhaseKey,
  type SeriesScheduleData,
  type SummaryBandItem,
  type TaskStatus,
} from '@/shared/ui';
import { StatBarChart } from '@/shared/ui/charts/StatBarChart';
import { StatLineChart } from '@/shared/ui/charts/StatLineChart';
import { TimeseriesPresetTabs, TrendCard } from '@/shared/ui/charts/TrendCard';
import type { TimeseriesPreset } from '@/shared/ui/charts/timeseriesRange';

const now = new Date('2026-10-20T12:00:00Z');
const formatValue = (value: number) => String(value);
const retry = () => {
  throw new Error('Sample connection unavailable');
};
const counts = { todo: 4, doing: 6, review: 3, fix: 1, done: 10 };
const options = [
  { id: 'all', label: 'All', count: 24 },
  { id: 'review', label: 'Review', count: 3 },
];
const points = [4, 8, 6].map((value, index) => ({
  periodStart: `2026-10-${14 + index}T00:00:00Z`,
  value,
}));
const volume = [
  { key: 'drafts', label: 'Drafts', value: 8 },
  { key: 'published', label: 'Published', value: 12 },
];
const summary: SummaryBandItem[] = [
  { id: 'all', label: 'All chapters', value: 24, tone: 'brand', icon: <BookOpen /> },
  { id: 'review', label: 'In review', value: 3, tone: 'warning', hint: 'Ready for review' },
  {
    label: 'Published',
    value: 10,
    tone: 'success',
    meter: { value: 10, max: 24, label: 'Published chapters' },
  },
  { label: 'Changes requested', value: 1, tone: 'danger' },
  { label: 'Sources', value: 4, tone: 'info' },
  { label: 'No deadline', value: 0, tone: 'default', muted: true },
];
const series = {
  id: 'lantern',
  workspaceId: 'studio',
  title: 'Lantern of the Tide',
  genre: 'Fantasy',
  format: 'B5',
  readingDirection: 'RightToLeft',
  createdAt: '2026-10-10T12:00:00Z',
  chaptersCount: 2,
};
const schedule: SeriesScheduleData[] = [
  {
    series,
    chapters: [
      {
        id: 'chapter-1',
        seriesId: series.id,
        chapterNumber: 1,
        title: 'The lighthouse',
        status: 'InProduction',
        targetReleaseDate: '2026-10-24',
        versionVector: 1,
        pagesCount: 12,
        createdAt: series.createdAt,
      },
      {
        id: 'chapter-2',
        seriesId: series.id,
        chapterNumber: 2,
        title: 'The tide',
        status: 'PreProduction',
        versionVector: 1,
        pagesCount: 0,
        createdAt: series.createdAt,
      },
    ],
  },
  { series: { ...series, id: 'draft', title: 'Empty series', chaptersCount: 0 } },
  { series: { ...series, id: 'loading', title: 'Loading series' }, isLoading: true },
  {
    series: { ...series, id: 'error', title: 'Unavailable series' },
    isError: true,
    onRetry: () => {},
  },
];

export function GalleryDashboard() {
  const [tab, setTab] = useState('all');
  const [preset, setPreset] = useState<TimeseriesPreset>('7d');
  return (
    <section className='min-w-0 space-y-4' aria-label='Dashboard and charts'>
      <SectionHeader title='Dashboard and charts' />
      <Panel title='KpiRow, KpiCard, StatCard and SummaryBand' note='Studio totals' icon={BookOpen}>
        <div className='space-y-4'>
          <KpiRow>
            <KpiCard
              label='Chapters'
              value={<Odometer value={24} />}
              subValue='/ 30'
              bar={{ value: 24, max: 30, tone: 'brand' }}
              subLine='On track'
              subLineTone='ok'
            />
            <KpiCard
              label='Published'
              value={10}
              interactive
              visual={
                <MiniBars
                  data={volume.map(({ label, value }) => ({ title: label, value }))}
                  label='Publishing trend'
                  highlightLast
                />
              }
            />
            <KpiCard label='Loading' value={0} loading />
          </KpiRow>
          <div className='grid gap-3 sm:grid-cols-4'>
            {(['neutral', 'accent', 'warning', 'danger'] as const).map((tone) => (
              <StatCard
                key={tone}
                label={tone}
                value={8}
                hint='Chapters'
                tone={tone}
                icon={<BookOpen />}
              />
            ))}
          </div>
          <SummaryBand
            items={summary.slice(0, 3)}
            title='Production totals'
            columns={3}
            selected={tab}
            onSelect={setTab}
          />
          <SummaryBand
            items={summary.slice(3)}
            title='Review totals'
            variant='tinted'
            layout='anchor'
            columns={3}
          />
        </div>
      </Panel>
      <Panel title='Status, phase and stage indicators' emphasis='attention'>
        <div className='space-y-3'>
          <div className='flex flex-wrap items-center gap-2'>
            {(Object.keys(taskStatusTokens) as TaskStatus[]).map((status) => (
              <StatusPill key={status} status={status} dot={status !== 'todo'} />
            ))}
          </div>
          <div className='flex flex-wrap items-center gap-2'>
            {(Object.keys(phaseTokens) as ProductionPhaseKey[]).map((phase) => (
              <span key={phase} className='inline-flex gap-1'>
                <PhasePill phase={phase} dot />
                <PhasePill phase={phase} variant='short' />
              </span>
            ))}
          </div>
          <PhaseBar phases={[100, 60, 25]} showLabels />
          <PhaseBar phases={{ pre: 4, in: 6, post: 3 }} mode='counts' />
          <StageStackBar label='Chapter stages' stages={counts} />
          <StageStackBar label='No stages' stages={{}} />
          <StageLegend showDoneHint />
          <BulletBar
            label='Chapter target'
            target={14}
            max={24}
            segments={[
              { value: 8, className: 'bg-studio-accent' },
              { value: 4, className: 'bg-studio-track' },
            ]}
          />
          <StorageMeter
            used={24}
            allocated={44}
            total={100}
            usedLabel='Used'
            allocatedLabel='Allocated'
            freeLabel='Free'
            ariaLabel='Storage usage'
          />
        </div>
      </Panel>
      <Panel title='SegTabs, FilterChips and AvatarInitials' emphasis='quiet'>
        <div className='space-y-3'>
          <SegTabs items={options} value={tab} onChange={setTab} aria-label='Studio tabs' sliding />
          <SegTabs
            items={options}
            value={tab}
            onChange={setTab}
            aria-label='Studio tab alternatives'
            appearance='underline'
          />
          <SegTabPanel value={tab} order={['all', 'review']}>
            {tab === 'all' ? 'All chapters' : 'Ready for review'}
          </SegTabPanel>
          <FilterChips
            options={[...options, { id: 'archived', label: 'Archived', disabled: true }]}
            value={tab}
            onChange={setTab}
            aria-label='Chapter filters'
          />
          <div className='flex items-center gap-2'>
            <AvatarInitials id='maya' name='Maya Tran' size={24} />
            <AvatarInitials id='jules' name='Jules Rivera' size={40} />
          </div>
        </div>
      </Panel>
      <Panel title='Schedule' flush>
        <GanttTimeline seriesData={schedule} now={now} collapseUndated highlightOverdue />
      </Panel>
      <Panel title='Dashboard loading' loading skeletonRows={2} />
      <Panel title='Dashboard empty and error states'>
        <SkeletonBone className='h-4 w-1/3' />
        <DashboardEmptyState title='No activity' description='Chapter updates will appear here.' />
        <DashboardErrorState
          title='Connection unavailable'
          description='Waiting to retry'
          onRetry={retry}
          autoRetrySeconds={600}
        />
      </Panel>
      <Panel title='BarChart, StackedBarChart and HBarList'>
        <div className='grid gap-4 md:grid-cols-2'>
          <BarChart aria-label='Chapter volume' data={volume} goal={10} />
          <StackedBarChart
            aria-label='Chapter volume by month'
            data={[{ label: 'October', values: { drafts: 8, published: 12 } }]}
            series={[
              { key: 'drafts', label: 'Drafts', tone: 'brand' },
              { key: 'published', label: 'Published', tone: 'ok' },
            ]}
            showGridlines
          />
          <HBarList items={volume} />
          <BarChart aria-label='Empty chapter volume' data={[]} />
        </div>
      </Panel>
      <Panel title='StatBarChart, StatLineChart and TrendCard'>
        <TimeseriesPresetTabs value={preset} onChange={setPreset} />
        <div className='grid gap-4 md:grid-cols-2'>
          <StatBarChart
            data={volume}
            valueLabel='Chapters'
            ariaLabel='Ranked chapter counts'
            formatValue={formatValue}
          />
          <StatBarChart
            data={volume}
            valueLabel='Chapters'
            ariaLabel='Sequential chapter counts'
            formatValue={formatValue}
            variant='sequence'
          />
          <StatLineChart
            data={points}
            granularity='Day'
            locale='en'
            valueLabel='Views'
            ariaLabel='Daily views'
            formatValue={formatValue}
          />
          <TrendCard
            title='Daily views'
            points={points}
            granularity='Day'
            valueLabel='Views'
            formatValue={formatValue}
            loading={false}
            error={null}
          />
          <TrendCard
            title='Loading views'
            points={[]}
            granularity='Day'
            valueLabel='Views'
            formatValue={formatValue}
            loading
            error={null}
          />
          <TrendCard
            title='No views yet'
            points={[]}
            granularity='Day'
            valueLabel='Views'
            formatValue={formatValue}
            loading={false}
            error={null}
          />
          <TrendCard
            title='Views unavailable'
            points={[]}
            granularity='Day'
            valueLabel='Views'
            formatValue={formatValue}
            loading={false}
            error='Could not load views'
          />
        </div>
      </Panel>
    </section>
  );
}
