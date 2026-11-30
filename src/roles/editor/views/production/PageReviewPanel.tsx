import React from 'react';
import { Link } from 'react-router-dom';
import type { PanelDto, StageTaskDto } from '@/types';
import type { ChangeRequestDto, ChangeRequestStatus } from '@/types/pipeline';
import type { ReviewLayer, BlockReason } from './pageReviewRules';
import { Button } from '@/shared/ui/Button';
import { Skeleton } from '@/shared/ui/Skeleton';
import { StatusPill } from '@/shared/ui/dashboard/StatusPill';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';

export interface PageReviewPanelProps {
  pageNumber: number;
  panels: PanelDto[];
  selectedPanelIds: string[];
  onSelectPanel: (panelId: string) => void;
  selectedLayer: ReviewLayer;
  onLayerChange: (layer: ReviewLayer) => void;
  comment: string;
  onCommentChange: (text: string) => void;
  isGate1Review: boolean;
  canReview: boolean;
  isSubmitting: boolean;
  approvalBlockText: string | null;
  approvalBlockReason: BlockReason | null;
  requestChangesBlockText: string | null;
  requestChangesBlockReason: BlockReason | null;
  approvableStagesText: string;
  onApprove: () => void;
  onRequestChanges: () => void;
  changeRequests: ChangeRequestDto[];
  v3ReworkTasks: StageTaskDto[];
  totalPageOpenCount: number;
  isCrLoading: boolean;
  isCrError: boolean;
  isTaskGridLoading?: boolean;
  isTaskGridError: boolean;
  onRetryCr: () => void;
  onRetryTaskGrid?: () => void;
  isMeError?: boolean;
  onRetryMe?: () => void;
  isSubmissionsError?: boolean;
  onRetrySubmissions?: () => void;
  isPanelsError?: boolean;
  onRetryPanels?: () => void;
  panelNumberMap: Map<string, number>;
  onOpenHistory: () => void;
  currentPhase: string;
  reviewerNotice?: string | null;
  backendError?: string | null;
  onClearBackendError?: () => void;
  isV2Chapter?: boolean;
  v2LegacyTaskUrl?: string | null;
  isNoProductionTasks?: boolean;
}

export const PageReviewPanel: React.FC<PageReviewPanelProps> = ({
  pageNumber,
  panels = [],
  selectedPanelIds = [],
  onSelectPanel,
  selectedLayer,
  onLayerChange,
  comment = '',
  onCommentChange,
  isGate1Review = false,
  canReview = false,
  isSubmitting = false,
  approvalBlockText,
  approvalBlockReason,
  requestChangesBlockText,
  requestChangesBlockReason,
  approvableStagesText = '',
  onApprove,
  onRequestChanges,
  changeRequests = [],
  v3ReworkTasks = [],
  totalPageOpenCount = 0,
  isCrLoading = false,
  isCrError = false,
  isTaskGridLoading = false,
  isTaskGridError = false,
  onRetryCr,
  onRetryTaskGrid,
  isMeError = false,
  onRetryMe,
  isSubmissionsError = false,
  onRetrySubmissions,
  isPanelsError = false,
  onRetryPanels,
  panelNumberMap = new Map(),
  onOpenHistory,
  currentPhase,
  reviewerNotice,
  backendError,
  onClearBackendError,
  isV2Chapter = false,
  v2LegacyTaskUrl,
  isNoProductionTasks = false,
}) => {
  const { t } = useTranslation();

  const resolveCrStatus = (status: ChangeRequestStatus) => {
    const s = String(status);
    if (s === 'Open') {
      return { status: 'fix' as const, label: t('production.crStatus.open', 'Đang mở') };
    }
    if (s === 'Resolved') {
      return { status: 'review' as const, label: t('production.crStatus.resolved', 'Đã xử lý') };
    }
    if (s === 'Verified') {
      return { status: 'done' as const, label: t('production.crStatus.verified', 'Đã xác nhận') };
    }
    if (s === 'Rejected') {
      return { status: 'todo' as const, label: t('production.crStatus.rejected', 'Đã từ chối') };
    }
    return { status: 'todo' as const, label: s };
  };

  const resolveFrameLabel = (cr: ChangeRequestDto) => {
    if (!cr.panelId) {
      return t('production.review.fullPage', 'Cả trang');
    }
    const panelNum = panelNumberMap.get(cr.panelId);
    if (panelNum != null) {
      return `K${panelNum}`;
    }
    return t('production.review.frame', 'Khung');
  };

  const layerLabel =
    selectedLayer === 'Layout'
      ? t('production.review.layerLayout', 'Bố cục')
      : selectedLayer === 'Lettering'
        ? t('production.review.layerLettering', 'Chữ')
        : t('production.review.layerArtwork', 'Tranh');

  const isReviewDataLoading = isCrLoading || isTaskGridLoading;
  const isReviewDataError = isCrError || isTaskGridError;
  const isReviewDataPending = isReviewDataLoading || isReviewDataError;
  const isPublished = currentPhase === 'published';

  return (
    <div className='bg-white border border-stone-200/90 rounded-xl p-4 sticky top-4 space-y-3.5 shadow-xs'>
      {/* Tiêu đề & Số phiếu đang mở */}
      <div className='flex items-center justify-between pb-2.5 border-b border-stone-200'>
        <h3 className='text-sm font-bold text-stone-900 flex items-center gap-1.5'>
          <span>{t('production.review.changeRequestsTitle', 'Yêu cầu sửa')}</span>
          {isReviewDataLoading ? (
            <small className='text-xs font-normal text-stone-500'>
              · {t('production.loading', 'Đang tải...')}
            </small>
          ) : isReviewDataError ? (
            <small className='text-xs font-normal text-rose-500'>
              · {t('production.error', 'Lỗi')}
            </small>
          ) : isV2Chapter ? null : (
            <small className='text-xs font-normal text-stone-500'>
              ·{' '}
              {t(
                'production.review.openCount',
                { count: totalPageOpenCount },
                `${totalPageOpenCount} đang mở`,
              )}
            </small>
          )}
        </h3>
      </div>

      {/* Thông báo lỗi backend (403, 409...) hiển thị trong panel cho tới khi thao tác lại */}
      {backendError && (
        <div
          className='p-2.5 rounded-lg border border-rose-200 bg-rose-50 text-xs text-rose-800'
          data-testid='backend-error-notice'
        >
          <div className='flex items-center justify-between font-bold'>
            <span>{t('common.error', 'Lỗi')}</span>
            {onClearBackendError && (
              <button
                type='button'
                onClick={onClearBackendError}
                className='text-rose-500 hover:text-rose-800 text-xs font-bold cursor-pointer'
              >
                ×
              </button>
            )}
          </div>
          <p className='mt-1'>{backendError}</p>
        </div>
      )}

      {/* Thông báo lỗi từng nguồn với nút thử lại */}
      {isMeError && (
        <div
          className='p-2.5 rounded-lg border border-rose-200 bg-rose-50 text-xs text-rose-800 flex items-center justify-between gap-2'
          data-testid='me-error-notice'
        >
          <span>{t('production.review.meErrorTitle', 'Không thể tải thông tin người dùng')}</span>
          {onRetryMe && (
            <button
              type='button'
              onClick={onRetryMe}
              className='text-xs font-bold underline hover:no-underline cursor-pointer shrink-0'
            >
              {t('production.retry', 'Thử lại')}
            </button>
          )}
        </div>
      )}

      {isSubmissionsError && (
        <div
          className='p-2.5 rounded-lg border border-rose-200 bg-rose-50 text-xs text-rose-800 flex items-center justify-between gap-2'
          data-testid='submissions-error-notice'
        >
          <span>{t('production.review.submissionsErrorTitle', 'Không thể tải lần nộp')}</span>
          {onRetrySubmissions && (
            <button
              type='button'
              onClick={onRetrySubmissions}
              className='text-xs font-bold underline hover:no-underline cursor-pointer shrink-0'
            >
              {t('production.retry', 'Thử lại')}
            </button>
          )}
        </div>
      )}

      {isPanelsError && (
        <div
          className='p-2.5 rounded-lg border border-rose-200 bg-rose-50 text-xs text-rose-800 flex items-center justify-between gap-2'
          data-testid='panels-error-notice'
        >
          <span>{t('production.review.panelsErrorTitle', 'Không thể tải danh sách khung')}</span>
          {onRetryPanels && (
            <button
              type='button'
              onClick={onRetryPanels}
              className='text-xs font-bold underline hover:no-underline cursor-pointer shrink-0'
            >
              {t('production.retry', 'Thử lại')}
            </button>
          )}
        </div>
      )}

      {isTaskGridError && (
        <div
          className='p-2.5 rounded-lg border border-rose-200 bg-rose-50 text-xs text-rose-800 flex items-center justify-between gap-2'
          data-testid='grid-error-notice'
        >
          <span>{t('production.review.taskGridErrorTitle', 'Không thể tải lưới sản xuất')}</span>
          {onRetryTaskGrid && (
            <button
              type='button'
              onClick={onRetryTaskGrid}
              className='text-xs font-bold underline hover:no-underline cursor-pointer shrink-0'
            >
              {t('production.retry', 'Thử lại')}
            </button>
          )}
        </div>
      )}

      {/* Thông báo phân công cũ */}
      {isV2Chapter && (
        <div
          className='p-3 rounded-lg border border-amber-200 bg-amber-50 text-xs text-amber-900 space-y-2'
          data-testid='v2-chapter-notice'
        >
          <p className='font-semibold'>
            {t(
              'production.review.v2ChapterNotice',
              'Chương này sử dụng quy trình phân công trước đây.',
            )}
          </p>
          {v2LegacyTaskUrl && (
            <Link
              to={v2LegacyTaskUrl}
              className='inline-block px-3 py-1.5 font-bold rounded-lg bg-amber-600 text-white hover:bg-amber-700 transition-colors'
            >
              {t('production.review.openV2Review', 'Mở màn duyệt việc')}
            </Link>
          )}
        </div>
      )}

      {/* Thông báo chương chưa có việc sản xuất */}
      {isNoProductionTasks && (
        <div
          className='p-3 rounded-lg border border-stone-200 bg-stone-50 text-xs text-stone-700'
          data-testid='no-production-tasks-notice'
        >
          <p className='font-semibold'>
            {t('production.review.noProductionTasks', 'Chương chưa có việc sản xuất')}
          </p>
        </div>
      )}

      {/* Thông báo Editor khác đang duyệt */}
      {reviewerNotice && (
        <div
          className='p-2.5 rounded-lg border border-amber-200 bg-amber-50 text-xs text-amber-800 font-semibold'
          data-testid='reviewer-notice'
        >
          {reviewerNotice}
        </div>
      )}

      {/* 1. Khối duyệt bố cục Gate 1 */}
      {!isReviewDataPending &&
        !isV2Chapter &&
        isGate1Review &&
        currentPhase === 'production' &&
        canReview && (
          <div className='p-2.5 rounded-lg border-l-4 border-l-orange-500 bg-orange-50/50 border border-orange-200 text-xs'>
            <b className='text-orange-900'>
              {t('production.review.gate1ReviewHeading', 'Duyệt bố cục (phác thảo)')}
            </b>
            <p className='text-orange-800 text-xs mt-1'>
              {t(
                'production.review.gate1ReviewDesc',
                'Phác thảo quyết định bố cục khung. Đi nét, Tô màu, Chữ của trang này chỉ bắt đầu sau khi bạn duyệt.',
              )}
            </p>
          </div>
        )}

      {/* Chế độ chỉ xem: khi không có quyền duyệt hoặc chương V2/Hậu kỳ/Đã phát hành thì KHÔNG hiện form */}
      {canReview && !isV2Chapter && (
        <>
          {/* 2. Khung đã chọn */}
          <div className='space-y-1.5' data-testid='selected-panels-container'>
            <div className='flex items-center justify-between text-xs font-semibold text-stone-700'>
              <span>{t('production.review.selectedPanels', 'Khung đã chọn')}:</span>
              {selectedPanelIds.length > 0 && (
                <button
                  type='button'
                  disabled={isSubmitting}
                  onClick={() => {
                    for (const pid of [...selectedPanelIds]) {
                      onSelectPanel(pid);
                    }
                  }}
                  className={cn(
                    'text-stone-400 text-xs underline',
                    isSubmitting
                      ? 'cursor-not-allowed opacity-50'
                      : 'hover:text-stone-600 cursor-pointer',
                  )}
                >
                  {t('common.clear', 'Bỏ chọn tất cả')}
                </button>
              )}
            </div>

            {selectedPanelIds.length === 0 ? (
              <p className='text-xs text-stone-400 italic' data-testid='no-panels-selected'>
                {t('production.review.noPanelsSelected', 'Chưa chọn khung nào')}
              </p>
            ) : (
              <div className='flex flex-wrap gap-1.5' data-testid='selected-panels-chips'>
                {selectedPanelIds.map((pid) => {
                  const p = panels.find((item) => item.id === pid);
                  const num = p?.panelNumber ?? panelNumberMap.get(pid);
                  return (
                    <span
                      key={pid}
                      className='inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-orange-50 text-orange-700 border border-orange-200'
                    >
                      <span>
                        {num != null
                          ? t('production.review.frameWithNumber', { num }, `Khung ${num}`)
                          : t('production.review.frame', 'Khung')}
                      </span>
                      <button
                        type='button'
                        disabled={isSubmitting}
                        onClick={() => onSelectPanel(pid)}
                        className={cn(
                          'font-bold ml-0.5',
                          isSubmitting
                            ? 'text-orange-300 cursor-not-allowed'
                            : 'text-orange-500 hover:text-orange-800 cursor-pointer',
                        )}
                        aria-label={t(
                          'production.review.deselectPanelAria',
                          { num: num != null ? num : '' },
                          `Bỏ chọn khung ${num != null ? num : ''}`,
                        )}
                      >
                        ×
                      </button>
                    </span>
                  );
                })}
              </div>
            )}

            {/* Danh sách các khung để bấm chọn trực tiếp */}
            {panels.length > 0 && (
              <div className='pt-1 flex flex-wrap gap-1 items-center'>
                <span className='text-xs text-stone-400 mr-1'>
                  {t('production.review.clickPanelToSelect', 'Bấm khung để chọn')}:
                </span>
                {panels.map((p) => {
                  const isSelected = selectedPanelIds.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type='button'
                      disabled={isSubmitting}
                      onClick={() => onSelectPanel(p.id)}
                      aria-pressed={isSelected}
                      className={cn(
                        'px-2 py-0.5 rounded-md text-xs font-semibold border transition-colors',
                        isSubmitting && 'opacity-60 cursor-not-allowed',
                        !isSubmitting && 'cursor-pointer',
                        isSelected
                          ? 'bg-orange-500 text-white border-orange-600 shadow-xs'
                          : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100',
                      )}
                    >
                      K{p.panelNumber}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 3. Lớp */}
          <div className='space-y-1.5' data-testid='layer-selection-container'>
            <label className='block text-xs font-semibold text-stone-700'>
              {t('production.review.layer', 'Lớp')}:
            </label>
            {isGate1Review ? (
              <div className='inline-flex px-3 py-1 rounded-lg text-xs font-bold bg-orange-50 text-orange-700 border border-orange-200'>
                {t('production.review.layerLayout', 'Bố cục')}
              </div>
            ) : (
              <div className='flex rounded-lg border border-stone-200 p-0.5 bg-stone-50'>
                <button
                  type='button'
                  disabled={isSubmitting}
                  onClick={() => onLayerChange('Artwork')}
                  className={cn(
                    'flex-1 py-1 text-xs font-semibold rounded-md transition-all',
                    isSubmitting ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
                    selectedLayer === 'Artwork'
                      ? 'bg-white text-stone-900 shadow-xs'
                      : 'text-stone-500 hover:text-stone-700',
                  )}
                >
                  {t('production.review.layerArtwork', 'Tranh')}
                </button>
                <button
                  type='button'
                  disabled={isSubmitting}
                  onClick={() => onLayerChange('Lettering')}
                  className={cn(
                    'flex-1 py-1 text-xs font-semibold rounded-md transition-all',
                    isSubmitting ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
                    selectedLayer === 'Lettering'
                      ? 'bg-white text-stone-900 shadow-xs'
                      : 'text-stone-500 hover:text-stone-700',
                  )}
                >
                  {t('production.review.layerLettering', 'Chữ')}
                </button>
              </div>
            )}
          </div>

          {/* 5. Cần sửa gì? + Nút Yêu cầu sửa N khung */}
          <div className='space-y-2' data-testid='request-changes-section'>
            <textarea
              rows={3}
              value={comment}
              disabled={isSubmitting}
              onChange={(e) => onCommentChange(e.target.value)}
              placeholder={t('production.review.commentPlaceholder', 'Cần sửa gì?')}
              className='w-full rounded-lg border border-stone-200 p-2.5 text-xs text-stone-800 placeholder-stone-400 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-200 resize-none disabled:bg-stone-50 disabled:opacity-60'
            />
            <div>
              <button
                type='button'
                disabled={Boolean(requestChangesBlockReason) || isSubmitting}
                onClick={onRequestChanges}
                className={cn(
                  'w-full py-2 px-3 rounded-lg text-xs font-bold text-white transition-colors shadow-xs',
                  Boolean(requestChangesBlockReason) || isSubmitting
                    ? 'bg-rose-300 dark:bg-rose-900/40 text-rose-100 cursor-not-allowed'
                    : 'bg-rose-600 hover:bg-rose-700 cursor-pointer',
                )}
              >
                {t(
                  'production.review.requestChangesBtn',
                  {
                    count: selectedPanelIds.length,
                    layer: layerLabel,
                  },
                  `Yêu cầu sửa ${selectedPanelIds.length} khung · ${layerLabel}`,
                )}
              </button>
              {requestChangesBlockText && (
                <p
                  className='text-xs text-stone-500 mt-1 italic'
                  data-testid='request-changes-block-reason'
                >
                  {requestChangesBlockText}
                </p>
              )}
            </div>
          </div>
        </>
      )}

      {/* 6. Danh sách yêu cầu sửa của trang */}
      <div className='space-y-2 pt-2 border-t border-stone-200'>
        <h4 className='text-xs font-bold text-stone-700'>
          {t('production.review.changeRequestsListHeading', 'Danh sách yêu cầu sửa')}
        </h4>

        {isReviewDataLoading && (
          <div className='py-2 space-y-2' data-testid='cr-loading'>
            <Skeleton className='h-12 w-full rounded-lg' />
            <Skeleton className='h-12 w-full rounded-lg' />
          </div>
        )}

        {isCrError && (
          <div
            className='p-2 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700'
            data-testid='cr-error'
          >
            <p>{t('production.review.crError', 'Lỗi nạp yêu cầu sửa.')}</p>
            <button
              type='button'
              onClick={onRetryCr}
              className='mt-1 text-xs font-bold underline hover:no-underline cursor-pointer'
            >
              {t('production.retry', 'Thử lại')}
            </button>
          </div>
        )}

        {!isReviewDataLoading && !isCrError && (
          <div className='space-y-2 max-h-[30vh] overflow-y-auto' data-testid='cr-list'>
            {isTaskGridError && (
              <div
                className='p-2 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800'
                data-testid='grid-error-cr-notice'
              >
                {t(
                  'production.review.crIncompleteDueToGrid',
                  'Danh sách yêu cầu sửa chưa đầy đủ do thiếu dữ liệu lưới công việc.',
                )}
              </div>
            )}

            {isTaskGridError && changeRequests.length === 0 ? (
              <div
                className='text-xs text-stone-500 py-1 italic'
                data-testid='cr-grid-error-placeholder'
              >
                {t(
                  'production.review.crGridErrorPlaceholder',
                  'Chưa thể xác định đầy đủ yêu cầu sửa.',
                )}
              </div>
            ) : !isTaskGridError && changeRequests.length === 0 && v3ReworkTasks.length === 0 ? (
              <div className='text-xs text-stone-500 py-1' data-testid='no-crs'>
                {t('production.review.noCrForPage', 'Không có yêu cầu sửa cho trang này.')}
              </div>
            ) : (
              <>
                {changeRequests.map((cr) => {
                  const st = resolveCrStatus(cr.status);
                  return (
                    <div
                      key={cr.id}
                      className='p-2.5 rounded-lg border border-stone-200 bg-stone-50/60 text-xs space-y-1'
                    >
                      <div className='flex items-center justify-between gap-1'>
                        <span className='font-semibold text-stone-800 truncate'>
                          {resolveFrameLabel(cr)}
                        </span>
                        <StatusPill status={st.status} label={st.label} />
                      </div>
                      <p className='text-stone-600 line-clamp-2'>{cr.description}</p>
                      {cr.resolutionNote && (
                        <p className='text-emerald-700 text-xs italic bg-emerald-50 p-1.5 rounded-lg border border-emerald-200/60'>
                          {t(
                            'production.review.resolvedNote',
                            { note: cr.resolutionNote },
                            `Đã xử lý: ${cr.resolutionNote}`,
                          )}
                        </p>
                      )}
                    </div>
                  );
                })}

                {v3ReworkTasks.map((task) => (
                  <div
                    key={task.id}
                    className='p-2.5 rounded-lg border border-rose-200 bg-rose-50/40 text-xs space-y-1'
                  >
                    <div className='flex items-center justify-between'>
                      <span className='font-semibold text-rose-900'>
                        {t('production.review.v3ReworkTitle', 'Cần làm lại')}
                      </span>
                      <StatusPill status='fix' label={t('production.crStatus.rework', 'Cần sửa')} />
                    </div>
                    {task.lastDecisionComment && (
                      <p className='text-stone-700'>{task.lastDecisionComment}</p>
                    )}
                  </div>
                ))}
              </>
            )}
          </div>
        )}
      </div>

      {/* 7. Khối Duyệt trang (chỉ hiện khi canReview và không phải V2) */}
      {canReview && !isV2Chapter && (
        <div className='space-y-1.5 pt-2 border-t border-stone-200' data-testid='approve-section'>
          {approvableStagesText && !approvalBlockReason && (
            <p className='text-xs text-stone-500'>
              {t(
                'production.review.approvingStages',
                { stages: approvableStagesText },
                `Công đoạn sẽ duyệt: ${approvableStagesText}`,
              )}
            </p>
          )}
          <button
            type='button'
            disabled={Boolean(approvalBlockReason) || isSubmitting}
            onClick={onApprove}
            className={cn(
              'w-full py-2.5 px-3 rounded-lg text-xs font-bold text-white transition-colors shadow-xs',
              Boolean(approvalBlockReason) || isSubmitting
                ? 'bg-stone-200 text-stone-400 cursor-not-allowed'
                : 'bg-emerald-600 hover:bg-emerald-700 cursor-pointer',
            )}
          >
            {isGate1Review
              ? t('production.review.approveLayout', 'Duyệt bố cục · mở Đi nét')
              : t('production.review.approvePage', 'Duyệt trang')}
          </button>
          {approvalBlockText && (
            <p className='text-xs text-stone-500 mt-1 italic' data-testid='approval-block-reason'>
              {approvalBlockText}
            </p>
          )}
        </div>
      )}

      {/* Dòng trạng thái E10: chỉ hiện khi ở chế độ xem lại (không được duyệt) */}
      {!canReview && !isV2Chapter && (
        <div className='pt-2 border-t border-stone-200 text-xs text-stone-500'>
          {currentPhase === 'postProduction' ? (
            <p>
              {t('production.review.postProdNotice', 'Chương đã qua duyệt — chờ Producer chốt.')}
            </p>
          ) : isPublished ? (
            <p>{t('production.review.publishedNotice', 'Chương đã phát hành — chỉ xem.')}</p>
          ) : (
            <p>{t('production.review.readOnlyNotice', 'Chế độ xem lại — chỉ xem.')}</p>
          )}
        </div>
      )}

      {/* Nút Lịch sử trang N */}
      <Button
        variant='secondary'
        size='sm'
        disabled={isSubmitting}
        onClick={onOpenHistory}
        className='w-full'
      >
        {t('production.review.pageHistoryBtn', { page: pageNumber }, `Lịch sử trang ${pageNumber}`)}
      </Button>
    </div>
  );
};
