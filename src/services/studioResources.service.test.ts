import { describe, it, expect, vi, beforeEach } from 'vitest';
import axiosClient from '../api/axiosClient';
import { studioResourcesService } from './studioResources.service';

vi.mock('../api/axiosClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/axiosClient')>();
  return { ...actual, default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } };
});

const get = vi.mocked(axiosClient.get);

describe('studioResourcesService.getMine', () => {
  beforeEach(() => vi.resetAllMocks());

  it('giữ maxStudios của gói mở Studio để chặn tạo Studio vượt giới hạn', async () => {
    get.mockResolvedValue({ data: { hasPool: true, studios: [], maxStudios: 3 } });

    const result = await studioResourcesService.getMine();

    expect(get).toHaveBeenCalledWith('/workspaces/resources');
    expect(result.maxStudios).toBe(3);
  });

  it('kho cũ không giới hạn số Studio trả maxStudios null', async () => {
    get.mockResolvedValue({ data: { hasPool: true, studios: [] } });

    expect((await studioResourcesService.getMine()).maxStudios).toBeNull();
  });
});
