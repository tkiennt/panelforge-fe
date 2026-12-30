import React, { useEffect, useMemo, useRef, useState } from 'react';
import { translate, useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import {
  chapterService,
  type ChapterSnapshotDetailDto,
  type ChapterSnapshotDto,
} from '@/services/chapter.service';
import {
  aiAgentsService,
  type AiRunSummaryDto,
  type ProvenanceNode,
  type ProvenanceReportResponse,
} from '@/services/aiAgents.service';
import { Alert, Badge, DataTable, EmptyState, Pressable, Select, Spinner } from '@/shared/ui';
import {
  EVENT_LABEL,
  aiImageDraftsOf,
  canViewProvenanceReport,
  detail,
  eventTone,
  formatDateTime,
  isAiImageDraft,
  revisionEvidenceLevel,
  revisionsOf,
  shortHash,
  traceAiImageDraft,
  traceRevision,
  type ProvenanceTab,
  type RevisionOrigin,
} from './provenanceRules';
import { buildArtworkProvenanceRows } from './artworkProvenanceRules';
import { PageHistoryPanel } from './PageHistoryPanel';
import { ArtworkProvenanceTable } from './ArtworkProvenanceTable';

const KIND_FILTERS = [
  'Script',
  'Layout',
  'ImagePrompt',
  'AiImage',
  'Artwork',
  'Lettering',
  'Review',
] as const;
type RevisionKindFilter = 'ALL' | (typeof KIND_FILTERS)[number];

const KIND_ROLE: Record<string, string> = {
  Script: 'Writer',
  Layout: 'Artist / Storyboard',
  ImagePrompt: 'Artist / AI',
  AiImage: 'Artist / AI',
  Artwork: 'Artist',
  Lettering: 'Letterer',
  Review: 'Editor',
};

const ORIGIN_LABEL_KEY: Record<RevisionOrigin, string> = {
  AI: 'provenance.report.originAi',
  AiCandidate: 'provenance.report.originAiCandidate',
  Human: 'provenance.report.originHuman',
  NoAiDetected: 'provenance.report.originNoAiDetected',
  Unassessed: 'provenance.report.originUnassessed',
};

/** Chấm vuông trên dòng thời gian: xám là máy, đen là người, đỏ là lỗi. */
const EVENT_DOT: Record<ReturnType<typeof eventTone>, string> = {
  ai: 'bg-studio-line-control',
  human: 'bg-studio-ink',
  approval: 'bg-studio-ink',
  error: 'bg-studio-danger',
};

function formatAuthor(val?: unknown): string {
  if (!val) return '—';
  const s = String(val).trim();
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) {
    return translate('features.provenance.userFallback', { id: s.slice(0, 8) });
  }
  return s;
}

const Loading: React.FC<{ text: string }> = ({ text }) => (
  <div className='flex items-center justify-center gap-2 py-10 text-xs text-studio-ink-subtle'>
    <Spinner size='sm' tone='muted' /> {text}
  </div>
);

const ErrorBox: React.FC<{ text: string }> = ({ text }) => (
  <Alert tone='danger' className='text-xs'>
    <span className='font-medium'>{text}</span>
  </Alert>
);

const SectionTitle: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <h4 className='text-sm font-bold text-studio-ink'>{children}</h4>
);

const str = (v: unknown): string | undefined =>
  v === null || v === undefined || v === '' ? undefined : String(v);

interface ChapterProvenanceContentProps {
  seriesId: string;
  chapterId: string;
  viewerRole?: string | null;
  tab: ProvenanceTab;
}

/**
 * CF4: nội dung từng tab lịch sử và nguồn gốc của một chương, dùng trong hộp thoại (ChapterProvenanceModal) và trong
 * ngăn Lịch sử phiên bản của bàn viết. Bố cục theo bề rộng khung chứa. Người gọi đặt `key={chapterId}`.
 * Bản duyệt (ChapterSnapshot bất biến), Provenance Report (UC-19, BR-10: agent, model, prompt, người quyết, mức sửa),
 * lịch sử AI run và lịch sử canvas từng trang (PageHistoryPanel: so sánh, Producer/Artist khôi phục).
 */
export const ChapterProvenanceContent: React.FC<ChapterProvenanceContentProps> = ({
  seriesId,
  chapterId,
  viewerRole,
  tab,
}) => {
  const { t, lang } = useTranslation('features');
  const canProvenance = canViewProvenanceReport(viewerRole);

  // ── Bản duyệt ──
  const [snapshots, setSnapshots] = useState<ChapterSnapshotDto[] | null>(null);
  const [snapError, setSnapError] = useState<string | null>(null);
  const [selectedSnap, setSelectedSnap] = useState<string | null>(null);
  const [snapDetail, setSnapDetail] = useState<ChapterSnapshotDetailDto | null>(null);
  const [snapDetailError, setSnapDetailError] = useState<string | null>(null);

  useEffect(() => {
    if (tab !== 'snapshots') return;
    let alive = true;
    chapterService
      .getSnapshots(chapterId)
      .then((list) => {
        if (!alive) return;
        setSnapshots(list);
        setSelectedSnap(list[0]?.id ?? null);
      })
      .catch((e) => alive && setSnapError(e.message));
    return () => {
      alive = false;
    };
  }, [tab, chapterId]);

  useEffect(() => {
    if (!selectedSnap) return;
    let alive = true;
    setSnapDetail(null);
    setSnapDetailError(null);
    chapterService
      .getSnapshot(chapterId, selectedSnap)
      .then((d) => alive && setSnapDetail(d))
      .catch((e) => alive && setSnapDetailError(e.message));
    return () => {
      alive = false;
    };
  }, [chapterId, selectedSnap]);

  // ── Provenance Report ──
  const [report, setReport] = useState<ProvenanceReportResponse | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);
  const [traceId, setTraceId] = useState('');
  const [kindFilter, setKindFilter] = useState<RevisionKindFilter>('ALL');
  const [expandedTimeline, setExpandedTimeline] = useState<Record<number, boolean>>({});
  const traceSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (tab !== 'provenance' || !canProvenance) return;
    let alive = true;
    setReport(null);
    setReportError(null);
    aiAgentsService
      .getProvenanceReport(seriesId, chapterId)
      .then((r) => {
        if (!alive) return;
        setReport(r);
        const firstRev = revisionsOf(r)[0] ?? aiImageDraftsOf(r)[0];
        setTraceId(firstRev?.id ?? '');
      })
      .catch((e) => alive && setReportError(e.message));
    return () => {
      alive = false;
    };
  }, [tab, canProvenance, seriesId, chapterId]);

  const allRevisions = useMemo(() => (report ? revisionsOf(report) : []), [report]);
  const allAiImageDrafts = useMemo(() => (report ? aiImageDraftsOf(report) : []), [report]);

  const filteredRevisions = useMemo(() => {
    if (kindFilter === 'AiImage') return allAiImageDrafts;
    if (kindFilter === 'ALL') {
      return [...allRevisions, ...allAiImageDrafts].sort((a, b) =>
        b.timestamp.localeCompare(a.timestamp),
      );
    }
    return allRevisions.filter((r) => String(detail(r, 'kind')) === kindFilter);
  }, [allRevisions, allAiImageDrafts, kindFilter]);

  // Phiên bản đang truy vết phải thuộc bộ lọc vai trò; đổi bộ lọc thì chuyển sang phiên bản mới nhất của vai trò đó
  const activeTraceId = filteredRevisions.some((r) => r.id === traceId)
    ? traceId
    : (filteredRevisions[0]?.id ?? '');
  const trace = useMemo(
    () => (report && activeTraceId ? traceRevision(report, activeTraceId) : null),
    [report, activeTraceId],
  );
  const traceEvidenceLevel = trace ? revisionEvidenceLevel(trace.revision) : null;
  const draftTrace = useMemo(
    () => (report && activeTraceId && !trace ? traceAiImageDraft(report, activeTraceId) : null),
    [report, activeTraceId, trace],
  );

  const jumpToNode = (id: string) => {
    setKindFilter('ALL');
    setTraceId(id);
  };

  const handleSelectTableRevision = (id: string) => {
    jumpToNode(id);
    traceSectionRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  };

  const formatDraftScope = (node: ProvenanceNode): string | null => {
    const draftKind = str(detail(node, 'draftKind'));
    const panelNumber = detail(node, 'panelNumber');
    const patchPanelNumber = detail(node, 'patchPanelNumber');
    if (draftKind === 'Patch' || patchPanelNumber != null) {
      return patchPanelNumber != null
        ? t('provenance.report.draftKinds.PatchWithPanel', { number: String(patchPanelNumber) })
        : t('provenance.report.draftKinds.Patch');
    }
    if (draftKind === 'Page') {
      return t('provenance.report.draftKinds.Page');
    }
    if (draftKind === 'Panel') {
      return panelNumber != null
        ? t('provenance.report.draftKinds.PanelWithNumber', { number: String(panelNumber) })
        : t('provenance.report.draftKinds.Panel');
    }
    return null;
  };

  const renderAiImageDraftDetails = (
    draft: ProvenanceNode,
    parentDrafts: ProvenanceNode[],
    draftInputs: ProvenanceNode[],
  ) => {
    const provider = str(detail(draft, 'provider'));
    const model = str(detail(draft, 'model'));
    const tool = str(detail(draft, 'tool'));
    const seed = str(detail(draft, 'seed'));
    const prompt = str(detail(draft, 'prompt'));
    const instruction = str(detail(draft, 'instruction'));
    const sha256 = str(detail(draft, 'sha256'));
    const requestedBy = detail(draft, 'requestedBy');
    const decidedBy = detail(draft, 'decidedBy');
    const decidedAt = str(detail(draft, 'decidedAt'));
    const backgroundOnly = detail(draft, 'backgroundOnly') === true;
    const draftScope = formatDraftScope(draft);

    return (
      <div className='space-y-1.5' data-testid='ai-image-draft-details'>
        {draftScope && (
          <div className='flex justify-between gap-2 items-center'>
            <span className='shrink-0 text-studio-ink-subtle'>
              {t('provenance.report.draftScopeLabel')}
            </span>
            <span className='font-semibold text-studio-ink'>{draftScope}</span>
          </div>
        )}
        {tool && (
          <div className='flex justify-between gap-2 items-center'>
            <span className='shrink-0 text-studio-ink-subtle'>
              {t('provenance.report.draftToolLabel')}
            </span>
            <span className='font-bold text-studio-ink flex items-center gap-1.5'>
              <span>{tool}</span>
              {backgroundOnly && (
                <Badge tone='ai' size='sm'>
                  {t('provenance.report.draftBackgroundOnlyBadge')}
                </Badge>
              )}
            </span>
          </div>
        )}
        {(provider || model) && (
          <div className='flex justify-between gap-4'>
            <span className='shrink-0 text-studio-ink-subtle'>
              {t('provenance.report.aiModelLabel')}
            </span>
            <span className='font-medium text-studio-ink text-right'>
              {[provider, model].filter(Boolean).join(' • ')}
            </span>
          </div>
        )}
        {seed && (
          <div className='flex justify-between gap-4'>
            <span className='shrink-0 text-studio-ink-subtle'>
              {t('provenance.report.draftSeedLabel')}
            </span>
            <span className='font-mono text-studio-ink'>{seed}</span>
          </div>
        )}
        {requestedBy != null && (
          <div className='flex justify-between gap-4'>
            <span className='shrink-0 text-studio-ink-subtle'>
              {t('provenance.report.draftGeneratedByLabel')}
            </span>
            <span className='font-medium text-studio-ink'>{formatAuthor(requestedBy)}</span>
          </div>
        )}
        {decidedBy != null && (
          <div className='flex justify-between gap-4'>
            <span className='shrink-0 text-studio-ink-subtle'>
              {t('provenance.report.draftUsedByLabel')}
            </span>
            <span className='font-medium text-studio-ink text-right'>
              {formatAuthor(decidedBy)}
              {decidedAt ? ` · ${formatDateTime(decidedAt)}` : ''}
            </span>
          </div>
        )}
        {sha256 && (
          <div className='flex justify-between gap-4'>
            <span className='shrink-0 text-studio-ink-subtle'>
              {t('provenance.report.draftSha256Label')}
            </span>
            <span className='font-mono text-studio-ink'>{shortHash(sha256, 14)}</span>
          </div>
        )}
        {prompt && (
          <div className='pt-1 space-y-1'>
            <span className='text-studio-ink-subtle block'>
              {t('provenance.report.draftPromptLabel')}
            </span>
            <p className='text-xs text-studio-ink border-l-2 border-studio-line pl-3 whitespace-pre-wrap break-words'>
              {prompt}
            </p>
          </div>
        )}
        {instruction && instruction !== prompt && (
          <div className='pt-1 space-y-1'>
            <span className='text-studio-ink-subtle block'>
              {t('provenance.report.draftInstructionLabel')}
            </span>
            <p className='text-xs text-studio-ink-muted italic break-words'>{instruction}</p>
          </div>
        )}
        {parentDrafts.length > 0 && (
          <div className='pt-1.5 border-t border-studio-line-soft space-y-1'>
            <span className='text-studio-ink-subtle block'>
              {t('provenance.report.draftRegeneratedFromLabel')}
            </span>
            <ul className='space-y-1'>
              {parentDrafts.map((parent) => (
                <li key={parent.id}>
                  <Pressable
                    type='button'
                    onClick={() => jumpToNode(parent.id)}
                    className='text-xs font-semibold text-studio-accent-text hover:underline cursor-pointer text-left break-words'
                  >
                    {parent.summary}
                    {str(detail(parent, 'seed')) ? ` (seed ${str(detail(parent, 'seed'))})` : ''}
                  </Pressable>
                </li>
              ))}
            </ul>
          </div>
        )}
        {draftInputs.length > 0 && (
          <div className='pt-1.5 border-t border-studio-line-soft space-y-1'>
            <span className='text-studio-ink-subtle block'>
              {t('provenance.report.draftBasedOnLabel')}
            </span>
            <ul className='space-y-1'>
              {draftInputs.map((inp) => (
                <li key={inp.id}>
                  <Pressable
                    type='button'
                    onClick={() => jumpToNode(inp.id)}
                    className='text-xs font-semibold text-studio-accent-text hover:underline cursor-pointer text-left break-words'
                  >
                    {inp.summary}
                  </Pressable>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  };

  // ── Lịch sử AI ──
  const [runs, setRuns] = useState<AiRunSummaryDto[] | null>(null);
  const [runsTotal, setRunsTotal] = useState(0);
  const [runsError, setRunsError] = useState<string | null>(null);
  const [expandedRuns, setExpandedRuns] = useState<Record<string, boolean>>({});

  const toggleRunExpand = (runId: string) => {
    setExpandedRuns((prev) => ({ ...prev, [runId]: !prev[runId] }));
  };

  useEffect(() => {
    if (tab !== 'runs' || runs) return;
    aiAgentsService
      .getRunHistory(seriesId, { chapterId, pageSize: 50 })
      .then((r) => {
        setRuns(r.items);
        setRunsTotal(r.totalCount);
      })
      .catch((e) => setRunsError(e.message));
  }, [tab, runs, seriesId, chapterId]);

  const toggleTimeline = (index: number) => {
    setExpandedTimeline((prev) => ({ ...prev, [index]: !prev[index] }));
  };

  // Chỉ mời lọc theo loại nội dung thật sự có trong chương.
  const kindsPresent = KIND_FILTERS.filter((k) =>
    k === 'AiImage'
      ? allAiImageDrafts.length > 0
      : allRevisions.some((r) => String(detail(r, 'kind')) === k),
  );
  const stats = report?.stats;
  const metrics: Array<[string, React.ReactNode]> = stats
    ? (
        [
          [
            'contentRevisions',
            !!(stats.aiOriginatedRevisions + stats.manualRevisions) &&
              t('provenance.report.kpi.contentRevisionsValue', {
                ai: stats.aiOriginatedRevisions,
                manual: stats.manualRevisions,
              }),
          ],
          ['approvedSnapshots', stats.totalSnapshots],
          ['aiWorkflowRun', stats.totalRuns],
          [
            'acceptedSuggestions',
            stats.totalSuggestions && `${stats.acceptedSuggestions}/${stats.totalSuggestions}`,
          ],
          ['modifiedByHuman', stats.modifiedByHumanDecisions],
          ['rejectedSuggestions', stats.rejectedSuggestions],
          ['pendingSuggestions', stats.pendingSuggestions],
          ['aiImageDrafts', stats.aiImageDrafts],
          ['usedAiImageDrafts', stats.usedAiImageDrafts],
          ['aiArtworkVersions', stats.aiArtworkVersions],
          ['aiCandidateArtworkVersions', stats.aiCandidateArtworkVersions],
          [
            'aiTokensUsed',
            (stats.totalPromptTokens + stats.totalCompletionTokens || 0) &&
              (stats.totalPromptTokens + stats.totalCompletionTokens).toLocaleString(
                lang === 'en' ? 'en-US' : 'vi-VN',
              ),
          ],
        ] as Array<[string, React.ReactNode]>
      ).filter(([, value]) => !!value)
    : [];
  const isReportEmpty =
    !!report && allRevisions.length + allAiImageDrafts.length + report.timeline.length === 0;
  const hasArtwork = useMemo(
    () => !!report && buildArtworkProvenanceRows(report).length > 0,
    [report],
  );

  return (
    <div className='@container'>
      {tab === 'snapshots' &&
        (snapError ? (
          <ErrorBox text={snapError} />
        ) : !snapshots ? (
          <Loading text={t('provenance.snapshots.loading')} />
        ) : snapshots.length === 0 ? (
          <EmptyState
            size='sm'
            title={t('provenance.snapshots.empty')}
            description={t('provenance.snapshots.emptyHint')}
          />
        ) : (
          <div className='grid grid-cols-1 gap-5 @2xl:grid-cols-[220px_1fr]'>
            <ul className='divide-y divide-studio-line-soft self-start border border-studio-line'>
              {snapshots.map((s) => (
                <li key={s.id}>
                  <Pressable
                    type='button'
                    aria-pressed={selectedSnap === s.id}
                    onClick={() => setSelectedSnap(s.id)}
                    className={cn(
                      'w-full cursor-pointer border-l-2 px-3 py-2.5 text-left text-xs',
                      selectedSnap === s.id
                        ? 'border-studio-accent bg-studio-accent-soft/50'
                        : 'border-transparent hover:bg-studio-hover',
                    )}
                  >
                    <span className='flex items-center justify-between gap-2'>
                      <span className='font-bold text-studio-ink'>
                        {t('provenance.snapshots.itemTitle', { number: s.snapshotNumber })}
                      </span>
                      {s.isLatest && (
                        <span className='text-studio-ink-muted'>
                          {t('provenance.snapshots.latestBadge')}
                        </span>
                      )}
                    </span>
                    <span className='mt-0.5 block text-studio-ink-muted'>
                      {s.createdByName || 'Producer'} · {formatDateTime(s.createdAt)}
                    </span>
                  </Pressable>
                </li>
              ))}
            </ul>

            <div className='min-w-0 space-y-4'>
              {snapDetailError && <ErrorBox text={snapDetailError} />}
              {!snapDetail && !snapDetailError && (
                <Loading text={t('provenance.snapshots.loadingManifest')} />
              )}
              {snapDetail && (
                <>
                  {snapDetail.hashVerified ? (
                    <p className='text-xs text-studio-ink-muted'>
                      {t('provenance.snapshots.hashVerified')}
                    </p>
                  ) : (
                    <ErrorBox text={t('provenance.snapshots.hashMismatch')} />
                  )}
                  <dl className='grid grid-cols-2 gap-x-8 gap-y-2 text-xs'>
                    {(
                      [
                        ['versionLabel', `v${snapDetail.snapshot.chapterVersion}`],
                        ['hashManifestLabel', shortHash(snapDetail.snapshot.manifestHash, 14)],
                        [
                          'scriptRevisionsLabel',
                          t('provenance.snapshots.scriptVersionsCount', {
                            count: snapDetail.manifest.scriptRevisionIds.length,
                          }),
                        ],
                        [
                          'effectiveBibleLabel',
                          t('provenance.snapshots.lockedItemsCount', {
                            count: snapDetail.manifest.bibleRevisionIds.length,
                          }),
                        ],
                      ] as const
                    ).map(([key, value]) => (
                      <div key={key} className='flex flex-wrap justify-between gap-x-3'>
                        <dt className='text-studio-ink-muted'>
                          {t(`provenance.snapshots.${key}`)}
                        </dt>
                        <dd className='font-semibold text-studio-ink'>{value}</dd>
                      </div>
                    ))}
                  </dl>
                  <DataTable density='compact'>
                    <thead className='border-b border-studio-ink text-left text-studio-ink-muted'>
                      <tr>
                        <th className='py-2 pr-3 font-semibold'>
                          {t('provenance.snapshots.colPage')}
                        </th>
                        <th className='px-3 py-2 font-semibold'>
                          {t('provenance.snapshots.colArtwork')}
                        </th>
                        <th className='py-2 pl-3 text-right font-semibold'>
                          {t('provenance.snapshots.colCanvasVersion')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className='divide-y divide-studio-line-soft'>
                      {snapDetail.manifest.pages.map((p) => (
                        <tr key={p.pageId}>
                          <td className='py-2 pr-3 font-semibold text-studio-ink'>
                            {t('provenance.snapshots.pageNumber', { number: p.pageNumber })}
                          </td>
                          <td className='px-3 py-2 text-studio-ink-muted'>
                            {p.artworkSha256 ? (
                              <span className='font-mono'>{shortHash(p.artworkSha256, 16)}</span>
                            ) : (
                              t('provenance.snapshots.noFullPageArt')
                            )}
                          </td>
                          <td className='py-2 pl-3 text-right text-studio-ink-muted'>
                            {p.canvasStreamVersion < 0 ? '—' : `v${p.canvasStreamVersion}`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </DataTable>
                </>
              )}
            </div>
          </div>
        ))}

      {tab === 'provenance' && canProvenance && (
        <div className='space-y-6'>
          {reportError && <ErrorBox text={reportError} />}
          {!report && !reportError && <Loading text={t('provenance.report.loading')} />}

          {report && isReportEmpty && (
            <EmptyState size='sm' title={t('provenance.report.noRevisionsInScope')} />
          )}
          {report && !isReportEmpty && (
            <>
              {metrics.length > 0 && (
                <dl className='grid grid-cols-1 gap-x-8 text-xs @md:grid-cols-2'>
                  {metrics.map(([key, value]) => (
                    <div
                      key={key}
                      className='flex justify-between gap-3 border-b border-studio-line-soft py-2'
                    >
                      <dt className='text-studio-ink-muted'>{t(`provenance.report.kpi.${key}`)}</dt>
                      <dd className='font-bold tabular-nums text-studio-ink'>{value}</dd>
                    </div>
                  ))}
                </dl>
              )}

              {/* Bảng trang × công đoạn (CUJ 7); chương chưa có tranh thì không chiếm chỗ */}
              {hasArtwork && (
                <ArtworkProvenanceTable
                  report={report}
                  selectedRevisionId={activeTraceId}
                  onSelectRevision={handleSelectTableRevision}
                />
              )}

              {/* Truy vết một revision (BR-10) */}
              <section ref={traceSectionRef} className='space-y-3'>
                <SectionTitle>{t('provenance.report.traceTitle')}</SectionTitle>
                {kindsPresent.length > 1 && (
                  <div className='flex flex-wrap gap-x-4 gap-y-1 text-xs'>
                    {(['ALL', ...kindsPresent] as RevisionKindFilter[]).map((key) => (
                      <Pressable
                        key={key}
                        aria-pressed={kindFilter === key}
                        onClick={() => setKindFilter(key)}
                        className={cn(
                          'min-h-8 border-b-2 font-semibold',
                          kindFilter === key
                            ? 'border-studio-accent text-studio-ink'
                            : 'border-transparent text-studio-ink-muted hover:text-studio-ink',
                        )}
                      >
                        {key === 'ALL'
                          ? t('provenance.filterAll')
                          : t(`provenance.kinds.${key}.filterLabel`)}
                      </Pressable>
                    ))}
                  </div>
                )}
                {filteredRevisions.length > 0 && (
                  <Select
                    aria-label={t('provenance.report.selectRevisionAria')}
                    value={activeTraceId}
                    onChange={(e) => setTraceId(e.target.value)}
                    className='h-10 cursor-pointer truncate rounded-none py-0 text-xs'
                  >
                    {filteredRevisions.map((r) => {
                      const kind = String(detail(r, 'kind') ?? 'Script');
                      const version = isAiImageDraft(r)
                        ? ''
                        : `v${String(detail(r, 'versionNumber') ?? '')} `;
                      return (
                        <option key={r.id} value={r.id}>
                          {`${version}[${KIND_ROLE[kind] ?? kind}] ${r.summary}`}
                        </option>
                      );
                    })}
                  </Select>
                )}

                {!trace && !draftTrace ? (
                  <p className='text-xs text-studio-ink-subtle py-3 text-center'>
                    {t('provenance.report.noRevisionsInScope')}
                  </p>
                ) : draftTrace ? (
                  <div className='space-y-3 pt-1'>
                    <div className='flex items-center justify-between gap-2 flex-wrap'>
                      <div className='flex items-center gap-2'>
                        <span className='text-xs text-studio-ink-muted'>
                          {t('provenance.kinds.AiImage.label')}
                        </span>
                        <span className='text-xs font-bold text-studio-ink'>
                          {draftTrace.draft.summary}
                        </span>
                      </div>
                      <div className='flex items-center gap-1 text-xs text-studio-ink-muted'>
                        <span>{formatDateTime(draftTrace.draft.timestamp)}</span>
                      </div>
                    </div>

                    <div className='grid grid-cols-1 gap-5 text-xs @2xl:grid-cols-2 @2xl:gap-8'>
                      <div className='space-y-2'>
                        <span className='text-xs font-bold text-studio-ink flex items-center gap-1'>
                          {t('provenance.report.aiGenesisTitle')}
                        </span>
                        {renderAiImageDraftDetails(
                          draftTrace.draft,
                          draftTrace.parentDrafts,
                          draftTrace.draftInputs,
                        )}
                      </div>

                      <div className='space-y-2'>
                        <span className='text-xs font-bold text-studio-ink flex items-center gap-1'>
                          {t('provenance.report.reviewRightsTitle')}
                        </span>
                        <div className='space-y-1.5'>
                          {str(detail(draftTrace.draft, 'status')) && (
                            <div className='flex justify-between gap-4'>
                              <span className='shrink-0 text-studio-ink-subtle'>
                                {t('provenance.report.draftStatusLabel')}
                              </span>
                              <span className='font-bold text-studio-ink'>
                                {t(
                                  `provenance.report.draftStatuses.${str(detail(draftTrace.draft, 'status'))}`,
                                  str(detail(draftTrace.draft, 'status')),
                                )}
                              </span>
                            </div>
                          )}
                          {str(detail(draftTrace.draft, 'purpose')) && (
                            <div className='flex justify-between gap-4'>
                              <span className='shrink-0 text-studio-ink-subtle'>
                                {t('provenance.report.draftPurposeLabel')}
                              </span>
                              <span className='font-medium text-studio-ink'>
                                {str(detail(draftTrace.draft, 'purpose'))}
                              </span>
                            </div>
                          )}
                          {str(detail(draftTrace.draft, 'stage')) && (
                            <div className='flex justify-between gap-4'>
                              <span className='shrink-0 text-studio-ink-subtle'>
                                {t('provenance.report.stageLabel')}
                              </span>
                              <span className='font-semibold text-studio-ink'>
                                {str(detail(draftTrace.draft, 'stage'))}
                              </span>
                            </div>
                          )}
                          {detail(draftTrace.draft, 'pageNumber') != null && (
                            <div className='flex justify-between gap-4'>
                              <span className='shrink-0 text-studio-ink-subtle'>
                                {t('provenance.report.locationLabel')}
                              </span>
                              <span className='font-semibold text-studio-ink'>
                                {t('provenance.report.pageLabel', {
                                  number: String(detail(draftTrace.draft, 'pageNumber')),
                                })}
                                {(() => {
                                  const scope = formatDraftScope(draftTrace.draft);
                                  if (scope) return ` · ${scope}`;
                                  return detail(draftTrace.draft, 'panelNumber') != null
                                    ? t('provenance.report.panelNumberSuffix', {
                                        number: String(detail(draftTrace.draft, 'panelNumber')),
                                      })
                                    : '';
                                })()}
                              </span>
                            </div>
                          )}
                          {draftTrace.usedByRevisions.length > 0 && (
                            <div className='pt-1.5 border-t border-studio-line-soft space-y-1'>
                              <span className='text-studio-ink-subtle block'>
                                {t('provenance.report.draftLinkedArtworkLabel')}
                              </span>
                              {draftTrace.usedByRevisions.map((rev) => (
                                <Pressable
                                  key={rev.id}
                                  type='button'
                                  onClick={() => jumpToNode(rev.id)}
                                  className='block text-xs font-semibold text-studio-accent-text hover:underline cursor-pointer text-left'
                                >
                                  {rev.summary}
                                </Pressable>
                              ))}
                            </div>
                          )}
                          {draftTrace.downloadedByRevisions.length > 0 && (
                            <div className='pt-1.5 border-t border-studio-line-soft space-y-1'>
                              <span className='text-studio-ink-subtle block'>
                                {t('provenance.report.draftDownloadedIntoLabel')}
                              </span>
                              {draftTrace.downloadedByRevisions.map((rev) => (
                                <Pressable
                                  key={rev.id}
                                  type='button'
                                  onClick={() => jumpToNode(rev.id)}
                                  className='block text-xs font-semibold text-studio-accent-text hover:underline cursor-pointer text-left'
                                >
                                  {rev.summary}
                                </Pressable>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : trace ? (
                  <div className='space-y-3 pt-1'>
                    {/* Status Bar of selected Revision */}
                    <div className='flex items-center justify-between gap-2 flex-wrap'>
                      <div className='flex items-center gap-2'>
                        <span className='text-xs text-studio-ink-muted'>
                          {t(ORIGIN_LABEL_KEY[trace.origin])}
                        </span>
                      </div>
                      <div className='flex items-center gap-1 text-xs text-studio-ink-muted'>
                        <span>{formatDateTime(trace.revision.timestamp)}</span>
                      </div>
                    </div>

                    {/* Visual Step-by-Step Lineage Flow */}
                    <div className='grid grid-cols-1 gap-5 text-xs @2xl:grid-cols-2 @2xl:gap-8'>
                      {/* Left Column: AI Genesis */}
                      <div className='space-y-2'>
                        <span className='text-xs font-bold text-studio-ink flex items-center gap-1'>
                          {t('provenance.report.aiGenesisTitle')}
                        </span>
                        {trace.origin === 'AiCandidate' ? (
                          <div className='space-y-2' data-testid='ai-candidate-provenance'>
                            <p className='text-xs text-studio-ink-muted'>
                              {t('provenance.report.aiCandidateNote')}
                            </p>
                            {trace.aiDownloadedDrafts.length > 0 && (
                              <div className='space-y-2' data-testid='ai-download-provenance'>
                                <div className='inline-flex items-center gap-1.5 font-semibold text-studio-ink'>
                                  <span>{t('provenance.report.aiDownloadTitle')}</span>
                                </div>
                                <ul className='space-y-2'>
                                  {trace.aiDownloadedDrafts.map((dl) => (
                                    <li key={dl.id} className='space-y-1'>
                                      <Pressable
                                        type='button'
                                        onClick={() => jumpToNode(dl.id)}
                                        className='font-semibold text-studio-accent-text hover:underline cursor-pointer text-left'
                                      >
                                        {dl.summary}
                                      </Pressable>
                                      {str(detail(dl, 'prompt')) && (
                                        <p className='text-studio-ink-muted break-words'>
                                          {str(detail(dl, 'prompt'))}
                                        </p>
                                      )}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </div>
                        ) : trace.run ? (
                          <div className='space-y-1.5'>
                            <div className='flex justify-between gap-4'>
                              <span className='shrink-0 text-studio-ink-subtle'>
                                {t('provenance.report.workflowLabel')}
                              </span>
                              <span className='font-bold text-studio-ink'>
                                {str(detail(trace.run, 'workflowType'))}
                              </span>
                            </div>
                            <div className='flex justify-between gap-4'>
                              <span className='shrink-0 text-studio-ink-subtle'>
                                {t('provenance.report.aiModelLabel')}
                              </span>
                              <span className='font-medium text-studio-ink'>
                                {str(detail(trace.run, 'provider'))} •{' '}
                                {str(detail(trace.run, 'model'))}
                              </span>
                            </div>
                            <div className='flex justify-between gap-4'>
                              <span className='shrink-0 text-studio-ink-subtle'>
                                {t('provenance.report.requestedByLabel')}
                              </span>
                              <span className='font-medium text-studio-ink'>
                                {str(detail(trace.run, 'requestedBy'))}
                              </span>
                            </div>
                            {trace.step && (
                              <div className='flex justify-between gap-4'>
                                <span className='shrink-0 text-studio-ink-subtle'>
                                  {t('provenance.report.agentPromptLabel')}
                                </span>
                                <span className='font-mono text-studio-ink-muted text-xs'>
                                  {str(detail(trace.step, 'agent'))} (
                                  {str(detail(trace.step, 'promptRef')) ?? '—'})
                                </span>
                              </div>
                            )}
                          </div>
                        ) : trace.suggestion && isAiImageDraft(trace.suggestion) ? (
                          renderAiImageDraftDetails(
                            trace.suggestion,
                            trace.parentDrafts,
                            trace.draftInputs,
                          )
                        ) : trace.aiDownloadedDrafts.length > 0 ? (
                          <div className='space-y-2' data-testid='ai-download-provenance'>
                            <div className='inline-flex items-center gap-1.5 font-semibold text-studio-ink'>
                              <span>{t('provenance.report.aiDownloadTitle')}</span>
                            </div>
                            {(
                              detail(trace.revision, 'production') as
                                Record<string, unknown> | undefined
                            )?.aiDownloadDeclined === true && (
                              <p className='text-xs text-studio-ink-muted italic'>
                                {t('provenance.report.aiDownloadDeclinedNote')}
                              </p>
                            )}
                            <ul className='space-y-2'>
                              {trace.aiDownloadedDrafts.map((dl) => (
                                <li key={dl.id} className='space-y-1'>
                                  <Pressable
                                    type='button'
                                    onClick={() => jumpToNode(dl.id)}
                                    className='font-semibold text-studio-accent-text hover:underline cursor-pointer text-left'
                                  >
                                    {dl.summary}
                                  </Pressable>
                                  {(str(detail(dl, 'provider')) || str(detail(dl, 'model'))) && (
                                    <div className='text-studio-ink-subtle'>
                                      {[str(detail(dl, 'provider')), str(detail(dl, 'model'))]
                                        .filter(Boolean)
                                        .join(' • ')}
                                      {str(detail(dl, 'seed'))
                                        ? ` · seed ${str(detail(dl, 'seed'))}`
                                        : ''}
                                    </div>
                                  )}
                                  {str(detail(dl, 'prompt')) && (
                                    <p className='text-studio-ink-muted break-words'>
                                      {str(detail(dl, 'prompt'))}
                                    </p>
                                  )}
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : trace.suggestion ? (
                          <div className='space-y-1.5'>
                            <p className='font-semibold text-studio-ink'>
                              {trace.suggestion.summary}
                            </p>
                            {(str(detail(trace.suggestion, 'provider')) ||
                              str(detail(trace.suggestion, 'model'))) && (
                              <div className='flex justify-between gap-4'>
                                <span className='shrink-0 text-studio-ink-subtle'>
                                  {t('provenance.report.aiModelLabel')}
                                </span>
                                <span className='font-medium text-studio-ink'>
                                  {[
                                    str(detail(trace.suggestion, 'provider')),
                                    str(detail(trace.suggestion, 'model')),
                                  ]
                                    .filter(Boolean)
                                    .join(' • ')}
                                </span>
                              </div>
                            )}
                          </div>
                        ) : (
                          <p className='text-xs text-studio-ink-subtle italic'>
                            {trace.origin === 'NoAiDetected'
                              ? t('provenance.report.noAiDetectedNote')
                              : trace.origin === 'Unassessed'
                                ? t('provenance.report.unassessedRevisionNote')
                                : trace.origin === 'AI'
                                  ? t('provenance.report.aiOriginNoDraftNote')
                                  : t('provenance.report.manualRevisionNote')}
                          </p>
                        )}
                      </div>

                      {/* Right Column: Human Review & Decision */}
                      <div className='space-y-2'>
                        <span className='text-xs font-bold text-studio-ink flex items-center gap-1'>
                          {t('provenance.report.reviewRightsTitle')}
                        </span>
                        <div className='space-y-1.5'>
                          {trace.decision ? (
                            <>
                              <div className='flex justify-between gap-4'>
                                <span className='shrink-0 text-studio-ink-subtle'>
                                  {t('provenance.report.decidedByLabel')}
                                </span>
                                <span className='font-bold text-studio-ink'>
                                  {str(detail(trace.decision, 'decidedBy'))}
                                </span>
                              </div>
                              <div className='flex justify-between gap-4'>
                                <span className='shrink-0 text-studio-ink-subtle'>
                                  {t('provenance.report.decisionLabel')}
                                </span>
                                <span className='font-bold text-studio-ink'>
                                  {str(detail(trace.decision, 'decision'))}
                                </span>
                              </div>
                              <div className='flex justify-between gap-4'>
                                <span className='shrink-0 text-studio-ink-subtle'>
                                  {t('provenance.report.modificationLevelLabel')}
                                </span>
                                <span className='font-medium text-studio-ink'>
                                  {str(detail(trace.decision, 'modificationLevel')) ?? 'None'}
                                </span>
                              </div>
                            </>
                          ) : null}
                          <div className='flex justify-between gap-4'>
                            <span className='shrink-0 text-studio-ink-subtle'>
                              {t('provenance.report.createdByLabel')}
                            </span>
                            <span className='font-bold text-studio-ink'>
                              {formatAuthor(detail(trace.revision, 'createdBy'))}
                            </span>
                          </div>
                          {traceEvidenceLevel && (
                            <div
                              className='flex justify-between gap-4'
                              data-testid='revision-evidence-level'
                            >
                              <span className='shrink-0 text-studio-ink-subtle'>
                                {t('provenance.report.evidenceLevelLabel')}
                              </span>
                              <span className='font-semibold text-studio-ink'>
                                {t(`provenance.report.evidenceLevels.${traceEvidenceLevel}`)}
                              </span>
                            </div>
                          )}
                          {detail(trace.revision, 'role') != null && (
                            <div className='flex justify-between gap-4'>
                              <span className='shrink-0 text-studio-ink-subtle'>
                                {t('provenance.report.roleLabel')}
                              </span>
                              <span className='font-semibold text-studio-ink'>
                                {String(detail(trace.revision, 'role'))}
                              </span>
                            </div>
                          )}
                          <div className='flex justify-between gap-4'>
                            <span className='shrink-0 text-studio-ink-subtle'>
                              {t('provenance.report.packagedInLabel')}
                            </span>
                            <span className='font-semibold text-studio-ink'>
                              {trace.snapshots.length > 0
                                ? trace.snapshots.map((s) => s.summary).join(', ')
                                : t('provenance.report.notInSnapshot')}
                            </span>
                          </div>
                          {trace.previousVersion && (
                            <div className='flex justify-between items-center pt-1 border-t border-studio-line-soft'>
                              <span className='shrink-0 text-studio-ink-subtle'>
                                {t('provenance.report.previousVersionLabel')}
                              </span>
                              <Pressable
                                type='button'
                                onClick={() => setTraceId(trace.previousVersion!.id)}
                                className='text-xs font-bold text-studio-accent-text hover:underline cursor-pointer truncate max-w-[180px]'
                                title={trace.previousVersion.summary}
                              >
                                {trace.previousVersion.summary}
                              </Pressable>
                            </div>
                          )}
                          {(() => {
                            const prod = detail(trace.revision, 'production') as
                              Record<string, unknown> | undefined;
                            if (!prod) return null;
                            return (
                              <div className='pt-2 mt-2 border-t border-studio-line-soft/80 space-y-1.5'>
                                <span className='text-xs font-bold text-studio-ink'>
                                  {t('provenance.report.executionDetailsTitle')}
                                </span>
                                {prod.aiSource != null && (
                                  <div className='flex justify-between gap-4'>
                                    <span className='shrink-0 text-studio-ink-subtle'>
                                      {trace.origin === 'AiCandidate' || prod.isAiCandidate === true
                                        ? t('provenance.report.sourceFieldLabel')
                                        : t('provenance.report.aiSourceLabel')}
                                    </span>
                                    <span className='font-semibold text-studio-ink'>
                                      {(trace.origin === 'AiCandidate' ||
                                        prod.isAiCandidate === true) &&
                                      String(prod.aiSource) === 'AiDownload'
                                        ? t('provenance.report.originAiCandidate')
                                        : t(
                                            `provenance.report.aiSources.${String(prod.aiSource)}`,
                                            String(prod.aiSource),
                                          )}
                                    </span>
                                  </div>
                                )}
                                {(prod.aiMarkClearedBy != null || prod.aiMarkClearedAt != null) && (
                                  <div className='flex justify-between gap-4'>
                                    <span className='shrink-0 text-studio-ink-subtle'>
                                      {t('provenance.report.aiMarkClearedLabel')}
                                    </span>
                                    <span className='font-medium text-studio-ink text-right'>
                                      {[
                                        prod.aiMarkClearedBy != null
                                          ? formatAuthor(prod.aiMarkClearedBy)
                                          : undefined,
                                        str(prod.aiMarkClearedAt)
                                          ? formatDateTime(str(prod.aiMarkClearedAt))
                                          : undefined,
                                      ]
                                        .filter(Boolean)
                                        .join(' · ')}
                                    </span>
                                  </div>
                                )}
                                {typeof prod.aiBackgroundKept === 'boolean' && (
                                  <div className='flex justify-between gap-4'>
                                    <span className='shrink-0 text-studio-ink-subtle'>
                                      {t('provenance.report.aiBackgroundKeptLabel')}
                                    </span>
                                    <span className='font-medium text-studio-ink text-right'>
                                      {prod.aiBackgroundKept
                                        ? t('provenance.report.aiBackgroundKeptYes')
                                        : t('provenance.report.aiBackgroundKeptNo')}
                                      {prod.aiBackgroundAnsweredBy != null
                                        ? ` · ${formatAuthor(prod.aiBackgroundAnsweredBy)}`
                                        : ''}
                                    </span>
                                  </div>
                                )}
                                {prod.aiDownloadDeclined === true && (
                                  <div className='flex justify-between gap-4'>
                                    <span className='shrink-0 text-studio-ink-subtle'>
                                      {t('provenance.report.aiDownloadDeclinedLabel')}
                                    </span>
                                    <span className='font-medium text-studio-ink'>
                                      {t('provenance.report.aiDownloadDeclinedValue')}
                                    </span>
                                  </div>
                                )}
                                {prod.stage != null && (
                                  <div className='flex justify-between gap-4'>
                                    <span className='shrink-0 text-studio-ink-subtle'>
                                      {t('provenance.report.stageLabel')}
                                    </span>
                                    <span className='font-semibold text-studio-ink'>
                                      {String(prod.stage)}
                                    </span>
                                  </div>
                                )}
                                {prod.pageNumber != null && (
                                  <div className='flex justify-between gap-4'>
                                    <span className='shrink-0 text-studio-ink-subtle'>
                                      {t('provenance.report.locationLabel')}
                                    </span>
                                    <span className='font-semibold text-studio-ink'>
                                      {t('provenance.report.pageLabel', {
                                        number: String(prod.pageNumber),
                                      })}
                                      {prod.patchPanelNumber != null
                                        ? ` · ${t('provenance.report.draftKinds.PatchWithPanel', {
                                            number: String(prod.patchPanelNumber),
                                          })}`
                                        : prod.panelNumber != null
                                          ? t('provenance.report.panelNumberSuffix', {
                                              number: String(prod.panelNumber),
                                            })
                                          : prod.panelId
                                            ? t('provenance.report.panelSuffix')
                                            : ''}
                                    </span>
                                  </div>
                                )}
                                {prod.fileName != null && (
                                  <div className='flex justify-between gap-4'>
                                    <span className='shrink-0 text-studio-ink-subtle'>
                                      {t('provenance.report.imageFileLabel')}
                                    </span>
                                    <span
                                      className='font-mono text-studio-ink truncate max-w-[180px]'
                                      title={String(prod.fileName)}
                                    >
                                      {String(prod.fileName)}
                                    </span>
                                  </div>
                                )}
                                {prod.action != null && (
                                  <div className='flex justify-between gap-4'>
                                    <span className='shrink-0 text-studio-ink-subtle'>
                                      {t('provenance.report.actionLabel')}
                                    </span>
                                    <span className='font-medium text-studio-ink'>
                                      {String(prod.action)}
                                      {Number(prod.count) > 1
                                        ? t('provenance.report.timesCount', {
                                            count: Number(prod.count),
                                          })
                                        : ''}
                                    </span>
                                  </div>
                                )}
                                {prod.status != null && (
                                  <div className='flex justify-between gap-4'>
                                    <span className='shrink-0 text-studio-ink-subtle'>
                                      {t('provenance.report.reviewStatusLabel')}
                                    </span>
                                    <span className='font-bold text-studio-ink'>
                                      {String(prod.status)}
                                    </span>
                                  </div>
                                )}
                                {prod.decisionComment != null &&
                                  String(prod.decisionComment).trim() !== '' && (
                                    <div className='flex justify-between gap-4'>
                                      <span className='shrink-0 text-studio-ink-subtle'>
                                        {t('provenance.report.commentLabel')}
                                      </span>
                                      <span
                                        className='text-studio-ink-muted italic truncate max-w-[180px]'
                                        title={String(prod.decisionComment)}
                                      >
                                        "{String(prod.decisionComment)}"
                                      </span>
                                    </div>
                                  )}
                              </div>
                            );
                          })()}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : null}
              </section>

              <section className='space-y-3'>
                <div className='flex items-baseline justify-between gap-3'>
                  <SectionTitle>{t('provenance.report.timelineTitle')}</SectionTitle>
                  {report.timeline.length > 0 && (
                    <span className='text-xs text-studio-ink-muted'>
                      {t('provenance.report.eventsRecorded', { count: report.timeline.length })}
                    </span>
                  )}
                </div>
                {report.timeline.length === 0 ? (
                  <p className='text-xs text-studio-ink-muted'>{t('provenance.report.noEvents')}</p>
                ) : (
                  <ol className='divide-y divide-studio-line-soft border-t border-studio-line-soft'>
                    {report.timeline.map((ev, i) => {
                      const isExpanded = !!expandedTimeline[i];
                      const isLong =
                        ev.summary.length > 140 ||
                        ev.summary.includes('|') ||
                        ev.summary.includes('\n');
                      return (
                        <li
                          key={`${ev.entityId}-${ev.eventType}-${i}`}
                          className='flex gap-3 py-2.5 text-xs'
                        >
                          <span
                            aria-hidden='true'
                            className={cn(
                              'mt-1 size-2 shrink-0',
                              EVENT_DOT[eventTone(ev.eventType)],
                            )}
                          />
                          <div className='min-w-0 flex-1'>
                            <div className='flex justify-between gap-3'>
                              <span className='font-bold text-studio-ink'>
                                {EVENT_LABEL[ev.eventType] ?? ev.eventType}
                              </span>
                              <time
                                dateTime={ev.timestamp}
                                className='shrink-0 text-studio-ink-muted'
                              >
                                {formatDateTime(ev.timestamp)}
                              </time>
                            </div>
                            <p className='mt-0.5 break-words whitespace-pre-line text-studio-ink-muted'>
                              {isLong && !isExpanded ? `${ev.summary.slice(0, 130)}…` : ev.summary}
                            </p>
                            {isLong && (
                              <Pressable
                                aria-expanded={isExpanded}
                                onClick={() => toggleTimeline(i)}
                                className='mt-1 font-semibold text-studio-accent-text hover:underline'
                              >
                                {t(
                                  isExpanded
                                    ? 'provenance.report.collapse'
                                    : 'provenance.report.viewDetails',
                                )}
                              </Pressable>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </section>
            </>
          )}
        </div>
      )}

      {/* Lịch sử canvas từng trang (CF4 4.3) */}
      {tab === 'pages' && <PageHistoryPanel chapterId={chapterId} viewerRole={viewerRole} />}

      {tab === 'runs' &&
        (runsError ? (
          <ErrorBox text={runsError} />
        ) : !runs ? (
          <Loading text={t('provenance.runs.loading')} />
        ) : runs.length === 0 ? (
          <EmptyState size='sm' title={t('provenance.runs.empty')} />
        ) : (
          <>
            <p className='text-xs text-studio-ink-muted'>
              {t('provenance.runs.listHeader', { total: runsTotal })}
            </p>
            <ul className='mt-3 divide-y divide-studio-line-soft border-t border-studio-line-soft'>
              {runs.map((r) => {
                const isExpanded = !!expandedRuns[r.id];
                const briefText = r.brief || t('provenance.runs.noBrief');
                const isLong = briefText.length > 150;
                const failed = r.status === 'Failed' || r.status === 'Interrupted';
                return (
                  <li key={r.id} className='space-y-1 py-3 text-xs'>
                    <div className='flex justify-between gap-3'>
                      <span className='flex min-w-0 items-center gap-2 font-bold text-studio-ink'>
                        <span
                          aria-hidden='true'
                          className={cn(
                            'size-2 shrink-0',
                            failed
                              ? 'bg-studio-danger'
                              : r.status === 'Completed'
                                ? 'bg-studio-ink'
                                : 'bg-studio-accent',
                          )}
                        />
                        <span>{t(`provenance.runStatus.${r.status}`, r.status)}</span>
                        <span className='truncate font-normal text-studio-ink-muted'>
                          {r.workflowType}
                        </span>
                      </span>
                      <time dateTime={r.createdAt} className='shrink-0 text-studio-ink-muted'>
                        {formatDateTime(r.createdAt)}
                      </time>
                    </div>
                    <p className='break-words whitespace-pre-line text-studio-ink'>
                      {isLong && !isExpanded ? `${briefText.slice(0, 140)}…` : briefText}
                    </p>
                    {isLong && (
                      <Pressable
                        aria-expanded={isExpanded}
                        onClick={() => toggleRunExpand(r.id)}
                        className='font-semibold text-studio-accent-text hover:underline'
                      >
                        {isExpanded
                          ? t('provenance.runs.collapse')
                          : t('provenance.runs.viewFullContent', { count: briefText.length })}
                      </Pressable>
                    )}
                    <p className='text-studio-ink-muted'>
                      {[
                        [r.provider, r.model].filter(Boolean).join(' '),
                        t('provenance.runs.stepsCount', { count: r.stepCount }),
                        t('provenance.runs.suggestionsCount', { count: r.suggestionCount }),
                        !!r.acceptedCount &&
                          t('provenance.runs.acceptedCount', { count: r.acceptedCount }),
                        !!r.rejectedCount &&
                          t('provenance.runs.rejectedCount', { count: r.rejectedCount }),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    {r.errorCode && (
                      <p className='text-studio-danger'>
                        {t('provenance.runs.errorCode', { code: r.errorCode })}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        ))}
    </div>
  );
};
