import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  BookOpen,
  Building2,
  Check,
  Clapperboard,
  Feather,
  Image,
  Layers,
  LetterText,
  ScanEye,
} from 'lucide-react';
import { buildWorkspacePath } from '@/app/routePaths';
import { formatDateTime, LOCALE_MAP } from '@/lib/format';
import { useTranslation } from '@/lib/i18n';
import { getRoleDefaultPath, ROLE_MANIFEST } from '@/roles/roles';
import { accountService } from '@/services/account.service';
import { assignmentService } from '@/services/assignment.service';
import { seriesService, type SeriesDto } from '@/services/series.service';
import { workspaceService, type WorkspaceDto } from '@/services/workspace.service';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { Alert, Button, Card, CardBody, CardHeader, Skeleton } from '@/shared/ui';
import { normalizeWorkspaceRole, type WorkspaceRole } from '@/types/auth';

const roleIcons: Partial<Record<WorkspaceRole, typeof Building2>> = {
  PRODUCER: Clapperboard,
  WRITER: Feather,
  ARTIST: Image,
  LETTERER: LetterText,
  EDITOR: ScanEye,
};

const membershipRole = (studio: WorkspaceDto) =>
  studio.isOwner ? 'PRODUCER' : normalizeWorkspaceRole(studio.currentUserRole);

function RoleLabel({ role }: { role?: WorkspaceRole | null }) {
  const { t } = useTranslation();
  const Icon = (role && roleIcons[role]) || Building2;

  return (
    <span className='profile-studio-role'>
      <Icon size={13} aria-hidden='true' />
      {role
        ? t(
            'profile.studio.roles.' + role.toLowerCase(),
            t('workspace.roles.' + role.toLowerCase()),
          )
        : t('workspace.roles.member')}
    </span>
  );
}

function StudioPanel({
  id,
  title,
  icon,
  actions,
  className,
  children,
}: {
  id: string;
  title: string;
  icon: ReactNode;
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Card
      as='section'
      className={'profile-card member-studio-panel ' + (className ?? '')}
      aria-labelledby={id}
    >
      <CardHeader
        className='profile-card-header'
        title={<span id={id}>{title}</span>}
        titleAs='h2'
        icon={icon}
        actions={actions}
      />
      <CardBody>{children}</CardBody>
    </Card>
  );
}

function ProfileSeriesCard({ series }: { series: SeriesDto }) {
  const { t } = useTranslation();
  const role = normalizeWorkspaceRole(series.currentUserRole);
  const href =
    role && ROLE_MANIFEST[role].scope === 'workspace'
      ? getRoleDefaultPath(
          role,
          encodeURIComponent(series.workspaceId),
          encodeURIComponent(series.id),
        )
      : null;

  return (
    <li className='profile-project'>
      <div className='profile-project-cover'>
        <AuthenticatedImage
          src={series.bannerUrl || series.coverUrl || series.avatarUrl}
          alt=''
          loading='lazy'
          fallback={<BookOpen size={28} aria-hidden='true' />}
        />
      </div>
      <div className='profile-project-details'>
        <h3>{series.title}</h3>
        <div className='profile-project-meta'>
          <span>{t('profile.studio.chapterCount', { count: series.chaptersCount })}</span>
          {role && <RoleLabel role={role} />}
        </div>
        {href && (
          <Link
            className='profile-project-link'
            to={href}
            aria-label={t('profile.studio.openSeriesNamed', { title: series.title })}
          >
            <ArrowUpRight size={17} aria-hidden='true' />
          </Link>
        )}
      </div>
    </li>
  );
}

/** Số liệu của chính người dùng trong Studio đang chọn; nhóm không áp dụng thì ẩn. */
function StudioStatistics({ accountId, studioId }: { accountId: string; studioId: string }) {
  const { t } = useTranslation();
  const { data } = useQuery({
    queryKey: ['account-statistics', accountId, studioId],
    queryFn: () => accountService.getStatistics(studioId),
    gcTime: 0,
    retry: false,
  });
  if (!data) return null;

  const { producer, writer, tasks, reviews } = data;
  const lines = [
    producer.managedStudios > 0 && t('profile.studio.stats.producer', { ...producer }),
    writer.submittedScripts > 0 && t('profile.studio.stats.writer', { ...writer }),
    ...tasks.map((task) =>
      t('profile.studio.stats.tasks', {
        ...task,
        role: t('profile.studio.roles.' + task.role.toLowerCase(), task.role),
      }),
    ),
    reviews.pending + reviews.completed > 0 && t('profile.studio.stats.reviews', { ...reviews }),
  ].filter((line): line is string => Boolean(line));

  return lines.length > 0 ? (
    <div className='member-profile-stats'>
      <strong>{t('profile.studio.stats.title')}</strong>
      <ul>
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </div>
  ) : null;
}

function StudioActivity({
  accountId,
  studioId,
  series,
}: {
  accountId: string;
  studioId: string;
  series: SeriesDto[];
}) {
  const { t, lang } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const assignments = useQuery({
    queryKey: ['profile-activity', accountId, studioId],
    queryFn: () => assignmentService.getMyAssignments(studioId),
    enabled: series.length > 0,
    gcTime: 0,
    retry: false,
  });
  const byId = new Map(series.map((item) => [item.id, item]));
  const events = [
    ...(assignments.isSuccess && !assignments.isFetching ? assignments.data : [])
      .filter((task) => task.assigneeUserId === accountId && byId.has(task.seriesId))
      .map((task) => ({
        id: 'task-' + task.id,
        title: task.stageName || t('profile.studio.assignmentActivity'),
        detail: byId.get(task.seriesId)?.title ?? '',
        at: task.updatedAt ?? task.createdAt,
        icon: Feather,
      })),
    ...series.map((item) => ({
      id: 'series-' + item.id,
      title: t(item.updatedAt ? 'profile.studio.seriesUpdated' : 'profile.studio.seriesCreated'),
      detail: item.title,
      at: item.updatedAt ?? item.createdAt,
      icon: BookOpen,
    })),
  ]
    .filter((event) => Number.isFinite(Date.parse(event.at)))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));

  return (
    <StudioPanel
      id='profile-activity-title'
      title={t('profile.studio.activityTitle')}
      icon={<Activity aria-hidden='true' />}
      actions={
        events.length > 3 && (
          <button
            type='button'
            className='profile-studio-link'
            aria-expanded={expanded}
            aria-controls='profile-activity-list'
            onClick={() => setExpanded(!expanded)}
          >
            {t(expanded ? 'profile.studio.showLess' : 'profile.studio.viewAll')}{' '}
            <ArrowRight size={15} aria-hidden='true' />
          </button>
        )
      }
    >
      {events.length > 0 ? (
        <ol id='profile-activity-list' className='member-profile-activity'>
          {(expanded ? events : events.slice(0, 3)).map(({ id, title, detail, at, icon: Icon }) => (
            <li key={id}>
              <span className='member-profile-activity-icon'>
                <Icon size={17} aria-hidden='true' />
              </span>
              <div>
                <strong>{title}</strong>
                <span>{detail}</span>
              </div>
              <time dateTime={at}>
                {formatDateTime(at, { dateStyle: 'short', timeStyle: 'short' }, LOCALE_MAP[lang])}
              </time>
            </li>
          ))}
        </ol>
      ) : (
        <p className='profile-projects-empty'>
          {t(
            assignments.isFetching
              ? 'profile.studio.activityLoading'
              : 'profile.studio.activityEmpty',
          )}
        </p>
      )}
    </StudioPanel>
  );
}

export function StudioProfile({
  accountId,
  activeWorkspaceId,
  renderIdentity,
  settings,
}: {
  accountId: string;
  activeWorkspaceId?: string;
  renderIdentity: (summary?: ReactNode, scope?: ReactNode) => ReactNode;
  settings: ReactNode;
}) {
  const { t, lang } = useTranslation();
  const [selectedId, selectStudio] = useState(activeWorkspaceId);
  const [showAll, setShowAll] = useState(false);
  const memberships = useQuery({
    queryKey: ['profile-studios', accountId],
    queryFn: workspaceService.fetchMyWorkspaces,
    gcTime: 0,
    retry: false,
  });
  const studios = memberships.isFetching || memberships.isError ? [] : (memberships.data ?? []);
  const selected = studios.find((studio) => studio.id === selectedId);
  const studioId = selected?.id ?? '';
  const projects = useQuery({
    queryKey: ['profile-projects', accountId, studioId],
    queryFn: () => seriesService.fetchSeriesList(studioId),
    enabled: Boolean(selected),
    gcTime: 0,
    retry: false,
  });
  const projectsReady = Boolean(selected) && projects.isSuccess && !projects.isFetching;
  const series = (projectsReady ? (projects.data ?? []) : [])
    .filter((item) => item.workspaceId === studioId)
    .sort(
      (a, b) =>
        (Date.parse(b.updatedAt ?? b.createdAt) || 0) -
        (Date.parse(a.updatedAt ?? a.createdAt) || 0),
    );
  const seriesRoles = [
    ...new Set(series.map((item) => normalizeWorkspaceRole(item.currentUserRole))),
  ].filter((role): role is WorkspaceRole => role !== null);
  const heroRole =
    selected && (seriesRoles.length === 1 ? seriesRoles[0] : membershipRole(selected));
  const stats = [
    { value: studios.length, label: 'profile.studio.studioCount', icon: Building2 },
    { value: series.length, label: 'profile.studio.seriesCount', icon: Layers },
    {
      value: series.reduce((total, item) => total + (item.chaptersCount ?? 0), 0),
      label: 'profile.studio.totalChapters',
      icon: BookOpen,
    },
  ];
  const canShowStats = memberships.isSuccess && !memberships.isFetching;

  return (
    <>
      {renderIdentity(
        canShowStats && (
          <dl className='member-profile-metrics'>
            {(projectsReady ? stats : stats.slice(0, 1)).map(({ value, label, icon: Icon }) => (
              <div key={label}>
                <Icon size={23} aria-hidden='true' />
                <dt>{t(label)}</dt>
                <dd>{value.toLocaleString(LOCALE_MAP[lang])}</dd>
              </div>
            ))}
          </dl>
        ),
        selected && heroRole && (
          <span title={selected.name}>
            <RoleLabel role={heroRole} />
          </span>
        ),
      )}
      {settings}
      <div className='member-profile-grid'>
        <StudioPanel
          id='profile-studios-title'
          title={t('profile.workspacesSection')}
          icon={<Layers aria-hidden='true' />}
        >
          {memberships.isFetching ? (
            <div role='status' aria-label={t('profile.studio.loadingStudios')}>
              <Skeleton className='h-20' />
            </div>
          ) : memberships.isError ? (
            <Alert
              tone='danger'
              action={
                <Button size='sm' onClick={() => void memberships.refetch()}>
                  {t('profile.retry')}
                </Button>
              }
            >
              {t('profile.errors.studiosFailed')}
            </Alert>
          ) : studios.length ? (
            <>
              {!selected && (
                <p className='profile-studio-intro'>{t('profile.studio.chooseStudio')}</p>
              )}
              <ul className='profile-studio-grid'>
                {studios.map((studio) => {
                  const isSelected = studio.id === studioId;
                  return (
                    <li key={studio.id}>
                      <button
                        className='profile-membership'
                        type='button'
                        aria-pressed={isSelected}
                        onClick={() => {
                          selectStudio(isSelected ? undefined : studio.id);
                          setShowAll(false);
                        }}
                      >
                        <span className='profile-membership-cover'>
                          <AuthenticatedImage
                            src={studio.coverUrl}
                            alt=''
                            loading='lazy'
                            fallback={<Building2 size={21} aria-hidden='true' />}
                          />
                          {isSelected && (
                            <Check
                              className='profile-membership-selected'
                              size={15}
                              aria-hidden='true'
                            />
                          )}
                        </span>
                        <span className='profile-membership-text'>
                          <strong>{studio.name}</strong>
                          <RoleLabel role={membershipRole(studio)} />
                          {studio.isOwner && (
                            <span className='sr-only'>{t('profile.studioOwner')}</span>
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <>
              <p className='profile-projects-empty'>{t('profile.noWorkspaces')}</p>
              <Link className='profile-studio-link' to='/workspaces'>
                {t('profile.exploreWorkspaces')} <ArrowUpRight size={15} aria-hidden='true' />
              </Link>
            </>
          )}
        </StudioPanel>

        <StudioPanel
          id='profile-role-title'
          title={t('profile.studio.roleAccessTitle')}
          icon={<BadgeCheck aria-hidden='true' />}
          className='member-profile-role-panel'
        >
          {selected ? (
            <>
              <div className='member-profile-roles'>
                <div>
                  <strong>{selected.name}</strong>
                  <RoleLabel role={membershipRole(selected)} />
                  {seriesRoles.length > 0 && (
                    <div className='member-profile-series-roles'>
                      <strong>{t('profile.studio.seriesRoles')}</strong>
                      {seriesRoles.map((role) => (
                        <RoleLabel key={role} role={role} />
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <strong>{t('profile.studio.accessTitle')}</strong>
                  <ul>
                    <li>
                      <Check size={15} aria-hidden='true' />
                      {t('profile.studio.workspaceAccess')}
                    </li>
                    {series.length > 0 && (
                      <li>
                        <Check size={15} aria-hidden='true' />
                        {t('profile.studio.seriesAccess')}
                      </li>
                    )}
                  </ul>
                </div>
              </div>
              <StudioStatistics accountId={accountId} studioId={studioId} />
            </>
          ) : (
            <p className='profile-projects-empty'>{t('profile.studio.roleWithoutStudio')}</p>
          )}
        </StudioPanel>

        {selected ? (
          <StudioActivity
            key={studioId}
            accountId={accountId}
            studioId={studioId}
            series={series}
          />
        ) : (
          <StudioPanel
            id='profile-activity-title'
            title={t('profile.studio.activityTitle')}
            icon={<Activity aria-hidden='true' />}
          >
            <p className='profile-projects-empty'>{t('profile.studio.activityWithoutStudio')}</p>
          </StudioPanel>
        )}

        <StudioPanel
          id='profile-projects-title'
          title={t('profile.studio.projectsTitle')}
          icon={<Layers aria-hidden='true' />}
          actions={
            selected && (
              <Link className='profile-studio-link' to={buildWorkspacePath(studioId)}>
                {t('profile.studio.openStudio')} <ArrowUpRight size={14} aria-hidden='true' />
              </Link>
            )
          }
        >
          {!selected ? (
            <p className='profile-projects-empty'>{t('profile.studio.projectsWithoutStudio')}</p>
          ) : projects.isFetching ? (
            <div role='status' aria-label={t('profile.studio.loadingProjects')}>
              <Skeleton className='h-24' />
            </div>
          ) : projects.isError ? (
            <Alert
              tone='danger'
              action={
                <Button size='sm' onClick={() => void projects.refetch()}>
                  {t('profile.retry')}
                </Button>
              }
            >
              {t('profile.studio.projectsFailed')}
            </Alert>
          ) : series.length ? (
            <ul className='member-profile-projects' id='profile-project-list'>
              {(showAll ? series : series.slice(0, 2)).map((item) => (
                <ProfileSeriesCard key={item.id} series={item} />
              ))}
              {series.length > 2 && (
                <li className='member-profile-all-projects'>
                  <button
                    type='button'
                    aria-expanded={showAll}
                    aria-controls='profile-project-list'
                    onClick={() => setShowAll(!showAll)}
                  >
                    <ArrowRight size={23} aria-hidden='true' />
                    {t(showAll ? 'profile.studio.showLess' : 'profile.studio.allProjects')}
                  </button>
                </li>
              )}
            </ul>
          ) : (
            <p className='profile-projects-empty'>{t('profile.studio.projectsEmpty')}</p>
          )}
        </StudioPanel>
      </div>
    </>
  );
}
