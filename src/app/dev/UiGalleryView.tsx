import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BookOpen, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  Alert,
  BackButton,
  Badge,
  Button,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  CollapsibleSidebar,
  Combobox,
  CountChip,
  DataTable,
  EmptyState,
  Field,
  IconButton,
  InfoRow,
  Input,
  MemberSelect,
  Menu,
  OverviewLayout,
  PageHeader,
  Pagination,
  Popover,
  ProgressBar,
  SearchInput,
  SectionHeader,
  Select,
  SelectMenu,
  SidebarItem,
  SidebarSection,
  Skeleton,
  Spinner,
  StatusBadge,
  SummaryNumber,
  TableStateRow,
  Tabs,
  Textarea,
  Toast,
  ToastStack,
  Tooltip,
  type ToastType,
} from '@/shared/ui';
import { GalleryDashboard } from './GalleryDashboard';
import { GalleryOverlays } from './GalleryOverlays';

const tones = ['brand', 'ai', 'success', 'warning', 'danger', 'info', 'neutral'] as const;
const alertTones = ['info', 'success', 'warning', 'danger', 'neutral'] as const;
const buttonVariants = [
  'primary',
  'secondary',
  'ai',
  'success',
  'warning',
  'danger',
  'ghost',
] as const;
const tabs = [
  { id: 'drafts', label: 'Drafts', count: 3 },
  { id: 'published', label: 'Published', count: 8 },
];
const members = [{ userId: 'maya', fullName: 'Maya Tran', role: 'Editor' }];
const noop = () => {};
const panelOptions = [
  { value: '', label: 'Chapter default' },
  { value: '1.2', label: 'Page 1 · Panel 2' },
  { value: '2.1', label: 'Page 2 · Panel 1' },
];
const people = [
  { value: 'maya', label: 'Maya Tran', description: 'Editor' },
  { value: 'linh', label: 'Lê Linh', description: 'Artist' },
  { value: 'binh', label: 'Trần Bình', description: 'Letterer', disabled: true },
];

function GalleryFloating() {
  const [panel, setPanel] = useState('');
  const [person, setPerson] = useState('');
  return (
    <GallerySection title='Popover, Menu, SelectMenu, Combobox and Tooltip'>
      <div className='flex flex-wrap items-start gap-4'>
        <Popover
          aria-label='Filters'
          role='region'
          className='w-64 space-y-2 p-3'
          trigger={(props) => (
            <Button {...props} variant='secondary'>
              Popover
            </Button>
          )}
        >
          {({ close }) => (
            <>
              <p className='text-sm text-studio-ink'>
                Anchored panel. Esc or outside press closes it.
              </p>
              <Button size='sm' onClick={close}>
                Done
              </Button>
            </>
          )}
        </Popover>
        <Menu
          aria-label='Series actions'
          trigger={(props) => (
            <IconButton
              {...props}
              variant='secondary'
              aria-label='Series actions'
              icon={<MoreHorizontal className='size-4' aria-hidden='true' />}
            />
          )}
          items={[
            { id: 'rename', label: 'Rename', icon: <Pencil className='size-4' />, onSelect: noop },
            { id: 'archive', label: 'Archive', onSelect: noop, disabled: true },
            { id: 'sep', separator: true },
            {
              id: 'delete',
              label: 'Delete',
              icon: <Trash2 className='size-4' />,
              onSelect: noop,
              danger: true,
            },
          ]}
        />
        <Tooltip content='Save draft'>
          <IconButton
            variant='secondary'
            aria-label='Save'
            icon={<Plus className='size-4' aria-hidden='true' />}
          />
        </Tooltip>
      </div>
      <div className='grid gap-4 md:grid-cols-3'>
        <SelectMenu aria-label='Panel' value={panel} onChange={setPanel} options={panelOptions} />
        <SelectMenu
          aria-label='Panel small'
          size='sm'
          value=''
          placeholder='Pick a panel'
          onChange={noop}
          options={panelOptions.slice(1)}
        />
        <SelectMenu
          aria-label='Disabled'
          value=''
          onChange={noop}
          options={panelOptions}
          disabled
        />
        <Combobox
          aria-label='Assignee'
          value={person}
          onChange={setPerson}
          options={people}
          placeholder='Type a name or role'
        />
        <Combobox
          aria-label='Assignee small'
          size='sm'
          value='maya'
          onChange={noop}
          options={people}
        />
        <Combobox
          aria-label='Assignee disabled'
          value=''
          onChange={noop}
          options={people}
          disabled
        />
      </div>
    </GallerySection>
  );
}

function GallerySection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className='min-w-0 space-y-3'>
      <SectionHeader title={title} />
      <Card className='space-y-4'>{children}</Card>
    </section>
  );
}

function GalleryFields() {
  const [search, setSearch] = useState('Lantern');
  const [member, setMember] = useState('maya');
  return (
    <GallerySection title='Field, Input, Select, Textarea, SearchInput and MemberSelect'>
      <div className='grid gap-4 md:grid-cols-2'>
        <Field
          label='Series title'
          htmlFor='series-title'
          required
          hint='Shown in the catalog'
          labelSize='sm'
        >
          <Input id='series-title' required defaultValue='Lantern of the Tide' />
        </Field>
        <Field label='Slug' htmlFor='series-slug' labelSize='xs' error='This slug is already taken'>
          <Input id='series-slug' aria-invalid defaultValue='lantern' />
        </Field>
        <Input disabled aria-label='Locked slug' value='locked-slug' />
        <Select aria-label='Genre' defaultValue='Fantasy'>
          <option>Fantasy</option>
          <option>Adventure</option>
        </Select>
        <Select disabled aria-label='Locked genre'>
          <option>Fantasy</option>
        </Select>
        <Textarea aria-label='Synopsis' placeholder='Write a synopsis' />
        <Textarea
          disabled
          aria-label='Locked synopsis'
          defaultValue='A lighthouse at the end of the sea.'
        />
        <Textarea aria-invalid aria-label='Synopsis with an error' defaultValue='Too short' />
        <SearchInput
          aria-label='Search series'
          clearLabel='Clear search'
          size='sm'
          tone='sidebar'
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          onClear={() => setSearch('')}
        />
        <SearchInput
          aria-label='Search chapters'
          clearLabel='Clear search'
          size='md'
          placeholder='Find a chapter'
        />
        <SearchInput
          disabled
          aria-label='Search unavailable'
          clearLabel='Clear search'
          placeholder='Search unavailable'
        />
        <MemberSelect
          aria-label='Editor'
          members={members}
          value={member}
          onChange={setMember}
          placeholder='Select an editor'
        />
        <MemberSelect
          aria-label='No members'
          members={[]}
          value=''
          onChange={noop}
          placeholder='No members'
          disabled
          size='sm'
        />
        <MemberSelect
          aria-label='Loading editors'
          members={[]}
          value=''
          onChange={noop}
          placeholder='Select an editor'
          loading
          loadingLabel='Loading editors'
        />
      </div>
    </GallerySection>
  );
}

function GalleryFeedback() {
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [toastType, setToastType] = useState<'stack' | null>(null);
  const dismiss = (id: string) => setDismissed((previous) => [...previous, id]);
  const toastTypes: ToastType[] = [...alertTones, 'error', 'logout'];
  return (
    <>
      <GallerySection title='Alert and EmptyState'>
        {alertTones
          .filter((tone) => !dismissed.includes(tone))
          .map((tone) => (
            <Alert
              key={tone}
              tone={tone}
              title={tone}
              announce={tone === 'danger'}
              dismissLabel='Dismiss'
              onDismiss={() => dismiss(tone)}
              action={
                tone === 'warning' ? (
                  <Button variant='secondary' size='sm'>
                    Review
                  </Button>
                ) : undefined
              }
            >
              Chapter status update
            </Alert>
          ))}
        <EmptyState
          title='No chapters'
          description='Add a chapter to start production.'
          actionLabel='Add chapter'
          onAction={noop}
          icon={<BookOpen />}
        />
        <EmptyState size='sm' title='No matching chapters' />
      </GallerySection>
      <GallerySection title='ProgressBar, Spinner and Skeleton'>
        {tones.map((tone, index) => (
          <ProgressBar key={tone} tone={tone} label={tone} value={index * 20} max={120} />
        ))}
        {(['current', 'brand', 'ai', 'muted'] as const).map((tone) => (
          <div key={tone} className='flex items-center gap-4'>
            {(['xs', 'sm', 'md', 'lg', 'xl'] as const).map((size) => (
              <Spinner key={size} tone={tone} size={size} label={`${tone} ${size} loading`} />
            ))}
          </div>
        ))}
        <Skeleton className='h-5 w-1/2' />
        <Skeleton className='h-12 w-full' />
      </GallerySection>
      <GallerySection title='Toast and ToastStack'>
        <div className='grid gap-3 md:grid-cols-2'>
          {toastTypes
            .filter((type) => !dismissed.includes(`toast-${type}`))
            .map((type) => (
              <Toast
                key={type}
                closeLabel='Dismiss toast'
                onClose={dismiss}
                toast={{
                  id: `toast-${type}`,
                  type,
                  tone: type === 'error' ? 'danger' : type === 'logout' ? 'neutral' : type,
                  title: type,
                  description: 'Chapter status update',
                  duration: 600_000,
                }}
              />
            ))}
        </div>
        <div className='flex flex-wrap gap-2'>
          <Button variant='secondary' onClick={() => setToastType('stack')}>
            Open toast stack
          </Button>
        </div>
        <ToastStack
          closeLabel='Dismiss'
          regionLabel='Gallery notifications'
          onClose={() => setToastType(null)}
          toasts={
            toastType === 'stack'
              ? [
                  {
                    id: 'stack',
                    title: 'Saved',
                    description: 'Your draft is ready',
                    tone: 'success',
                  },
                ]
              : []
          }
        />
      </GallerySection>
    </>
  );
}

export default function UiGalleryView() {
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState('drafts');
  const [page, setPage] = useState(2);
  const closeOverlay = () =>
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      next.delete('open');
      return next;
    });
  return (
    <main className='mx-auto max-w-7xl space-y-6 p-4 text-studio-ink md:p-8'>
      <PageHeader
        title='UI primitive gallery'
        description='PanelForge UI kit examples'
        accentRule
      />
      <GallerySection title='Button, ButtonLink and IconButton'>
        {buttonVariants.map((variant) => (
          <div key={variant} className='flex flex-wrap items-center gap-2'>
            <Button variant={variant} size='sm'>
              {variant}
            </Button>
            <Button variant={variant} density='comfortable' radius='xl' leadingIcon={<Plus />}>
              Create
            </Button>
            <Button variant={variant} size='icon' aria-label={`Add (${variant})`}>
              <Plus />
            </Button>
            <Button variant={variant} disabled>
              Disabled
            </Button>
            <Button variant={variant} loading>
              Saving
            </Button>
            <ButtonLink to='/dev/ui-gallery' variant={variant} size='sm'>
              Link
            </ButtonLink>
          </div>
        ))}
        {(['ghost', 'secondary', 'toolbar'] as const).map((variant) => (
          <div key={variant} className='flex items-center gap-2'>
            {(['xs', 'sm', 'md'] as const).map((size) => (
              <IconButton
                key={size}
                variant={variant}
                size={size}
                aria-label={`Add (${variant} ${size})`}
                icon={<Plus />}
              />
            ))}
            <IconButton variant={variant} disabled aria-label='Add unavailable' icon={<Plus />} />
            <IconButton variant={variant} loading aria-label='Adding' icon={<Plus />} />
          </div>
        ))}
      </GallerySection>
      <GallerySection title='Badge and CountChip'>
        {tones.map((tone) => (
          <div key={tone} className='flex flex-wrap items-center gap-2'>
            <Badge tone={tone} size='sm' dot>
              {tone}
            </Badge>
            <Badge tone={tone} appearance='solid' radius='md' size='md' icon={<BookOpen />} wrap>
              {tone} solid
            </Badge>
          </div>
        ))}
        <div className='flex flex-wrap items-center gap-2'>
          <StatusBadge kind='stageTask' status='done' />
          <StatusBadge kind='stageTask' status={null} label='Unknown' showIcon={false} />
          <CountChip>12</CountChip>
        </div>
      </GallerySection>
      <GalleryFields />
      <GallerySection title='DataTable, TableStateRow, Pagination and Tabs'>
        <Tabs items={tabs} value={tab} onChange={setTab} aria-label='Chapter status' />
        <DataTable aria-label='Chapters'>
          <thead>
            <tr>
              <th scope='col'>Chapter</th>
              <th scope='col'>Status</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Lantern of the Tide</td>
              <td>{tab === 'drafts' ? 'Draft' : 'Published'}</td>
            </tr>
          </tbody>
        </DataTable>
        <DataTable density='compact' aria-label='Table states'>
          <tbody>
            <TableStateRow colSpan={1} kind='loading' message='Loading chapters' />
            <TableStateRow
              colSpan={1}
              kind='empty'
              message='No chapters'
              hint='Create your first chapter'
            />
            <TableStateRow colSpan={1} kind='no-results' message='No results' />
            <TableStateRow
              colSpan={1}
              kind='error'
              message='Could not load chapters'
              action={
                <Button size='sm' variant='secondary'>
                  Retry
                </Button>
              }
            />
          </tbody>
        </DataTable>
        <Pagination
          page={page}
          totalPages={4}
          onPageChange={setPage}
          shown={8}
          total={32}
          unit='chapters'
        />
        <Pagination page={1} totalPages={4} onPageChange={noop} compact />
        <Pagination page={4} totalPages={4} onPageChange={noop} compact disabled />
      </GallerySection>
      <GallerySection title='OverviewLayout, DetailPrimitives and Surface'>
        <OverviewLayout
          header={
            <PageHeader
              variant='toolbar'
              title='Chapter overview'
              as='h3'
              actions={<BackButton label='Back' onClick={noop} />}
            />
          }
          turn={
            <SectionHeader
              title='My turn'
              level='h3'
              count={<CountChip>2</CountChip>}
              note='Ready for review'
            />
          }
          main={
            <Card featured padding='lg' radius='2xl'>
              <CardHeader
                title='Chapter details'
                titleAs='h4'
                subtitle='Lantern of the Tide'
                tone='brand'
                icon={<BookOpen />}
              />
              <CardBody>
                <InfoRow label='Genre'>Fantasy</InfoRow>
              </CardBody>
            </Card>
          }
          aside={
            <Card interactive padding='sm' radius='lg'>
              <SummaryNumber label='Chapters' value={8} />
            </Card>
          }
          reference={
            <PageHeader
              variant='card'
              title='Series notes'
              as='h3'
              description='Reference material'
            />
          }
        />
        <div className='grid gap-2 sm:grid-cols-3'>
          {tones.map((tone) => (
            <Card key={tone} tone={tone} padding='none' radius='xl' title={tone}>
              <CardBody className='p-2'>Series notes</CardBody>
            </Card>
          ))}
        </div>
      </GallerySection>
      <GallerySection title='Sidebar'>
        <div className='flex flex-wrap gap-4'>
          {([false, true] as const).map((collapsed) => (
            <CollapsibleSidebar
              key={String(collapsed)}
              collapsed={collapsed}
              label={collapsed ? 'Collapsed studio navigation' : 'Studio navigation'}
            >
              <SidebarSection label='Studio' collapsed={collapsed}>
                <SidebarItem
                  label='Chapters'
                  icon={BookOpen}
                  active
                  collapsed={collapsed}
                  badge={<CountChip>3</CountChip>}
                />
                <SidebarItem
                  label='Reference'
                  icon={BookOpen}
                  href='/dev/ui-gallery'
                  collapsed={collapsed}
                  showChevron
                />
                <SidebarItem label='Archive' icon={BookOpen} disabled collapsed={collapsed} />
              </SidebarSection>
            </CollapsibleSidebar>
          ))}
        </div>
      </GallerySection>
      <GalleryFeedback />
      <GalleryFloating />
      <GallerySection title='Modal, Drawer and ConfirmDialog'>
        <GalleryOverlays value={params.get('open')} onClose={closeOverlay} />
      </GallerySection>
      <GalleryDashboard />
    </main>
  );
}
