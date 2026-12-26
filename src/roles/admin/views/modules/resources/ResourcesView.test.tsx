import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ResourcesView } from './ResourcesView';
import { quotaService, AdminResourceOverviewDto } from '@/services/quota.service';

vi.mock('@/services/quota.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/quota.service')>();
  return {
    ...actual,
    quotaService: {
      getResources: vi.fn(),
      getPolicy: vi.fn(),
      updatePolicy: vi.fn(),
      reconcileStorage: vi.fn(),
      deleteOrphanFiles: vi.fn(),
    },
  };
});

const GB = 1024 ** 3;
const meter = (used: number, quota: number) => ({
  used,
  quota,
  isUnlimited: quota === 0,
  percentUsed: quota === 0 ? null : (used * 100) / quota,
});

const overview: AdminResourceOverviewDto = {
  totalStudios: 2,
  totalStorageUsedBytes: 9 * GB,
  totalTokensUsedThisMonth: 100,
  totalImagesThisMonth: 0,
  nearLimitStudios: 1,
  exhaustedStudios: 1,
  pendingRequests: 1,
  warningThresholdPercent: 80,
  totalRequestsThisMonth: 0,
  studios: [
    {
      workspaceId: 'ws-a',
      name: 'Studio Alpha',
      ownerName: 'An',
      ownerEmail: 'an@test.com',
      memberCount: 3,
      seriesCount: 1,
      createdAt: '2026-11-01T00:00:00Z',
      storage: meter(9 * GB, 10 * GB),
      aiTokens: meter(0, 1000),
      aiImages: meter(0, 0),
      aiRequests: meter(0, 0),
      requestsPerMinuteLimit: 0,
      aiNextResetAt: '2026-12-01T00:00:00Z',
      pendingRequestCount: 1,
      health: 'NearLimit',
    },
    {
      workspaceId: 'ws-b',
      name: 'Studio Beta',
      ownerName: 'Bình',
      ownerEmail: 'binh@test.com',
      memberCount: 1,
      seriesCount: 0,
      createdAt: '2026-11-02T00:00:00Z',
      storage: meter(0, 0),
      aiTokens: meter(100, 100),
      aiImages: meter(0, 0),
      aiRequests: meter(0, 0),
      requestsPerMinuteLimit: 0,
      aiNextResetAt: '2026-12-01T00:00:00Z',
      pendingRequestCount: 0,
      health: 'Exhausted',
    },
  ],
};

const renderAt = (route = '/admin?tab=resources') =>
  render(
    <MemoryRouter initialEntries={[route]}>
      <ResourcesView />
    </MemoryRouter>,
  );

describe('ResourcesView (Admin → Tài nguyên)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(quotaService.getResources).mockResolvedValue(overview);
  });

  it('hiển thị số liệu thật và trạng thái không chỉ bằng màu', async () => {
    renderAt();
    expect(await screen.findByRole('row', { name: /Studio Alpha/ })).toHaveTextContent('90%');
    expect(screen.getByRole('row', { name: /Studio Beta/ })).toHaveTextContent('100%');
    expect(screen.getByText('1 gần hết · 1 đã hết')).toBeInTheDocument();
    expect(screen.getByText('Gần hết')).toBeInTheDocument();
    expect(screen.getByText('Đã hết quota')).toBeInTheDocument();
  });

  it('lọc theo tìm kiếm và báo không có kết quả', async () => {
    renderAt();
    await screen.findByRole('row', { name: /Studio Alpha/ });
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'beta' } });
    expect(screen.queryByText('Studio Alpha')).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zzz' } });
    expect(screen.getByText('Không có Studio khớp bộ lọc.')).toBeInTheDocument();
  });

  it('hiển thị trang Studio tiếp theo khi danh sách có hơn 20 mục', async () => {
    vi.mocked(quotaService.getResources).mockResolvedValue({
      ...overview,
      totalStudios: 21,
      studios: Array.from({ length: 21 }, (_, index) => ({
        ...overview.studios[0],
        workspaceId: `ws-${index + 1}`,
        name: `Studio ${index + 1}`,
      })),
    });
    renderAt();

    expect(await screen.findByRole('row', { name: /^Studio 1\b/ })).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /Studio 21/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    expect(screen.getByRole('row', { name: /Studio 21/ })).toBeInTheDocument();
  });

  it('hiện lỗi kèm nút thử lại khi tải thất bại', async () => {
    vi.mocked(quotaService.getResources).mockRejectedValueOnce(new Error('Mất kết nối'));
    renderAt();
    expect(await screen.findByText('Mất kết nối')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByRole('row', { name: /Studio Alpha/ })).toBeInTheDocument();
  });
});
