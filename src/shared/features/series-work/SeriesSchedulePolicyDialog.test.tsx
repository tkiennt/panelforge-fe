import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nProvider } from '@/lib/i18n';
import { ToastProvider } from '@/shared/context/ToastContext';
import { seriesService } from '@/services/series.service';
import { seriesWorkService, workConflictReason } from '@/services/seriesWork.service';
import { workspaceService } from '@/services/workspace.service';
import { SeriesHeader } from '@/shared/features/series-header/SeriesHeader';
import { blockedReasonLabel } from './assignableMembers';
import { SeriesSchedulePolicyDialog } from './SeriesSchedulePolicyDialog';

vi.mock('@/services/series.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/series.service')>();
  return {
    ...actual,
    seriesService: {
      getSeriesById: vi.fn(),
      setSchedulePolicy: vi.fn(),
    },
  };
});

vi.mock('@/services/workspace.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/workspace.service')>();
  return { ...actual, workspaceService: { getMyWorkspaces: vi.fn(), fetchMyWorkspaces: vi.fn() } };
});

vi.mock('@/services/seriesWork.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/seriesWork.service')>()),
  seriesWorkService: { getWorkSlots: vi.fn(), getAssignableMembers: vi.fn() },
}));

const renderDialog = (
  props: Partial<React.ComponentProps<typeof SeriesSchedulePolicyDialog>> = {},
) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
  const onClose = props.onClose ?? vi.fn();
  const result = render(
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <ToastProvider>
          <SeriesSchedulePolicyDialog
            isOpen={props.isOpen ?? true}
            onClose={onClose}
            seriesId={props.seriesId ?? 'ser-1'}
            series={
              props.series ?? {
                workspaceId: 'ws-1',
                slaPreset: 'Monthly',
                reviewerLockPolicy: 'SeriesScoped',
              }
            }
          />
        </ToastProvider>
      </I18nProvider>
    </QueryClientProvider>,
  );
  return { ...result, invalidateSpy, onClose };
};

const renderHeader = (role: string) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <I18nProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/overview']}>
            <Routes>
              <Route
                path='/workspaces/:workspaceId/series/:seriesId'
                element={<SeriesHeader role={role} />}
              >
                <Route path='overview' element={<div />} />
              </Route>
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </I18nProvider>
    </QueryClientProvider>,
  );

describe('SeriesSchedulePolicyDialog (plan 43 B4)', () => {
  beforeEach(() => {
    localStorage.setItem('panelforge_lang', 'vi');
    vi.clearAllMocks();
    vi.mocked(seriesService.getSeriesById).mockResolvedValue({
      id: 'ser-1',
      workspaceId: 'ws-1',
      title: 'Kiếm Sĩ Mưa',
      slaPreset: 'Monthly',
      reviewerLockPolicy: 'SeriesScoped',
    } as never);
    vi.mocked(seriesService.setSchedulePolicy).mockResolvedValue({
      id: 'ser-1',
      workspaceId: 'ws-1',
      title: 'Kiếm Sĩ Mưa',
      slaPreset: 'Weekly',
      reviewerLockPolicy: 'ChapterScoped',
    } as never);
    vi.mocked(workspaceService.getMyWorkspaces).mockResolvedValue([]);
    vi.mocked(workspaceService.fetchMyWorkspaces).mockResolvedValue([]);
    vi.mocked(seriesWorkService.getWorkSlots).mockResolvedValue([]);
    vi.mocked(seriesWorkService.getAssignableMembers).mockResolvedValue([]);
  });

  it('saves the selected reminder cadence and reviewer lock enums and invalidates the series query', async () => {
    const user = userEvent.setup();
    const { invalidateSpy, onClose } = renderDialog();

    await user.click(screen.getByTestId('schedule-policy-sla'));
    expect(screen.getByText('Nhắc khi bài chờ duyệt 12 giờ')).toHaveClass('text-xs');
    expect(screen.getByText('Nhắc khi bài chờ duyệt 24 giờ')).toHaveClass('text-xs');
    expect(screen.getByText('Nhắc khi bài chờ duyệt 48 giờ')).toHaveClass('text-xs');
    await user.click(screen.getByRole('option', { name: /Hằng tuần/ }));

    await user.click(screen.getByTestId('schedule-policy-reviewer-lock'));
    expect(screen.getByText('Không nhận Vẽ, Chữ, Dịch ở bộ này')).toHaveClass('text-xs');
    expect(screen.getByText('Chỉ chặn ở chương đã duyệt')).toHaveClass('text-xs');
    await user.click(screen.getByRole('option', { name: /Theo chương/ }));

    await user.click(screen.getByTestId('schedule-policy-save'));

    await waitFor(() => {
      expect(seriesService.setSchedulePolicy).toHaveBeenCalledWith('ser-1', {
        slaPreset: 'Weekly',
        reviewerLockPolicy: 'ChapterScoped',
      });
    });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['series', 'ser-1'] });
    expect(onClose).toHaveBeenCalled();
  });

  it('toasts the backend error message when saving fails', async () => {
    const user = userEvent.setup();
    vi.mocked(seriesService.setSchedulePolicy).mockRejectedValueOnce(
      new Error('Chỉ Producer mới được đổi cài đặt'),
    );
    const { onClose } = renderDialog();

    await user.click(screen.getByTestId('schedule-policy-save'));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Chỉ Producer mới được đổi cài đặt');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('shows the settings button in SeriesHeader only to Producer', async () => {
    const user = userEvent.setup();
    const { unmount } = renderHeader('PRODUCER');

    const button = await screen.findByTestId('series-header-schedule-policy');
    await user.click(button);
    expect(await screen.findByTestId('series-schedule-policy-dialog')).toBeInTheDocument();

    unmount();
    renderHeader('WRITER');
    await screen.findByRole('heading', { name: 'Kiếm Sĩ Mưa' });
    expect(screen.queryByTestId('series-header-schedule-policy')).not.toBeInTheDocument();
  });

  it('maps REVIEWER_LOCKED_CHAPTER to C-02c in vi and en and detects 409 code', () => {
    localStorage.setItem('panelforge_lang', 'vi');
    expect(blockedReasonLabel('REVIEWER_LOCKED_CHAPTER')).toBe('Đã duyệt chương này');
    localStorage.setItem('panelforge_lang', 'en');
    expect(blockedReasonLabel('REVIEWER_LOCKED_CHAPTER')).toBe('Reviewed this chapter');

    expect(
      workConflictReason({ response: { status: 409, data: { code: 'REVIEWER_LOCKED_CHAPTER' } } }),
    ).toBe('REVIEWER_LOCKED_CHAPTER');
  });
});
