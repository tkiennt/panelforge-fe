import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { buildBibleUrl } from '@/app/routePaths';
import { useTranslation } from '@/lib/i18n';
import { bibleService, type BibleDesignQueueItemDto } from '@/services/bible.service';
import { Alert, Badge, Button, Card, CardBody, EmptyState } from '@/shared/ui';
import { formatDueDate } from './BibleDesignAssignment';
import { BibleProductionStatus, bibleProductionStatus } from './BibleProductionStatus';

export interface BibleArtistAssignment {
  workspaceId: string;
  workspaceName?: string;
  seriesId: string;
  seriesTitle: string;
  item: BibleDesignQueueItemDto;
}

export function BibleArtistAssignments({
  assignments,
  onChanged,
}: {
  assignments: BibleArtistAssignment[];
  onChanged: () => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [starting, setStarting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const label = 'bible.productionBoard';

  async function start(assignment: BibleArtistAssignment, href: string) {
    const { item, seriesId } = assignment;
    setStarting(item.revisionId);
    setError(null);
    try {
      await bibleService.startDesign(seriesId, item.entryId, item.revisionId);
      onChanged();
      navigate(href);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
      onChanged();
    } finally {
      setStarting(null);
    }
  }

  if (!assignments.length) return <EmptyState title={t(`${label}.noAssignments`)} />;
  return (
    <div className='space-y-3'>
      {error && <Alert tone='danger'>{error}</Alert>}
      <p className='text-sm text-studio-ink-muted'>
        {t(`${label}.workSummary`, {
          todo: assignments.filter(({ item }) =>
            ['ready', 'inProgress'].includes(bibleProductionStatus(item)),
          ).length,
          submitted: assignments.filter(({ item }) => bibleProductionStatus(item) === 'submitted')
            .length,
          rework: assignments.filter(({ item }) => bibleProductionStatus(item) === 'rework').length,
        })}
      </p>
      <ul className='grid gap-3 lg:grid-cols-2'>
        {assignments.map((assignment) => {
          const { workspaceId, workspaceName, seriesId, seriesTitle, item } = assignment;
          const status = bibleProductionStatus(item);
          const href = buildBibleUrl(workspaceId, seriesId, {
            workbench: item.entryId,
            revisionId: item.revisionId,
          });
          const era = item.variantLabel || item.stageName;
          return (
            <li key={item.revisionId}>
              <Card>
                <CardBody className='flex flex-wrap items-start justify-between gap-3'>
                  <div className='space-y-1'>
                    <div className='flex flex-wrap items-center gap-1.5 text-xs text-studio-ink-muted'>
                      {workspaceName && (
                        <Badge
                          tone='brand'
                          size='sm'
                          data-testid={`bible-assignment-studio-${item.revisionId}`}
                        >
                          {workspaceName}
                        </Badge>
                      )}
                      <span
                        className='font-medium text-studio-ink-muted'
                        data-testid={`bible-assignment-series-${item.revisionId}`}
                      >
                        {seriesTitle}
                      </span>
                    </div>
                    <h3 className='font-semibold text-studio-ink'>
                      {item.name}
                      {era ? ` · ${era}` : ''}
                    </h3>
                    {item.assignmentDueDate && (
                      <p className='text-sm'>
                        {t(`${label}.dueOn`, { date: formatDueDate(item.assignmentDueDate) })}
                      </p>
                    )}
                    {item.assignedByName && (
                      <p className='text-xs text-studio-ink-muted'>
                        {t(`${label}.assignedBy`, { name: item.assignedByName })}
                      </p>
                    )}
                  </div>
                  <BibleProductionStatus item={item} />
                  <div className='w-full'>
                    {status === 'ready' ? (
                      <Button
                        size='sm'
                        variant='primary'
                        disabled={starting !== null}
                        onClick={() => void start(assignment, href)}
                      >
                        {t(`${label}.start`)}
                      </Button>
                    ) : (
                      <Link
                        className='text-sm font-semibold text-accent-dark hover:underline'
                        to={href}
                      >
                        {t(
                          `${label}.${status === 'submitted' || status === 'completed' ? 'viewSubmission' : 'continue'}`,
                        )}
                      </Link>
                    )}
                  </div>
                </CardBody>
              </Card>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
