import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { AIConfigurationView } from './AIConfigurationView';
import { adminService, AiRouteSaveError, type AiRouteDto } from '@/services/admin.service';

const renderView = () => render(<AIConfigurationView />);

vi.mock('@/services/admin.service', async () => {
  const actual = await vi.importActual<typeof import('@/services/admin.service')>(
    '@/services/admin.service',
  );
  return {
    AiRouteSaveError: actual.AiRouteSaveError,
    adminService: {
      getWorkspaces: vi.fn(),
      getWorkspaceAiConfig: vi.fn(),
      updateWorkspaceAiConfig: vi.fn(),
      getAiProviders: vi.fn(),
      createAiProvider: vi.fn(),
      updateAiProvider: vi.fn(),
      deleteAiProvider: vi.fn(),
      getAiProviderModels: vi.fn(),
      testAiProvider: vi.fn(),
      getAiRoutes: vi.fn(),
      updateAiRoute: vi.fn(),
      getAiUsage: vi.fn(),
      getAiUsageRecords: vi.fn(),
      exportAiUsage: vi.fn(),
    },
    downloadBlob: vi.fn(),
  };
});

const MOCK_PROVIDERS = [
  {
    id: 'cred-gemini-1',
    name: 'Gemini Chính',
    providerType: 'Gemini',
    accountId: null,
    keyHint: '••••9a1f',
    textModel: 'gemini-3.8-flash',
    imageModel: 'gemini-2.5-flash-image',
    isEnabled: true,
    routeUses: [],
    createdAt: '2026-11-25T00:00:00Z',
  },
  {
    id: 'cred-cf-1',
    name: 'Cloudflare Dự phòng',
    providerType: 'Cloudflare',
    accountId: 'cf-acc-123',
    keyHint: '••••77bc',
    textModel: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    imageModel: null,
    isEnabled: true,
    routeUses: [],
    createdAt: '2026-11-25T00:00:00Z',
  },
];

const apiOf = (p: (typeof MOCK_PROVIDERS)[number]) => ({
  id: p.id,
  name: p.name,
  providerType: p.providerType,
  model: p.textModel,
  fallbackModel: null,
  isEnabled: p.isEnabled,
  dataUse: 'Unknown' as const,
  logRetentionDays: null,
});

const ROUTES: AiRouteDto[] = [
  {
    capability: 'Text',
    primary: apiOf(MOCK_PROVIDERS[0]),
    fallback: apiOf(MOCK_PROVIDERS[1]),
    lastFallbackAt: '2026-12-08T03:00:00Z',
    fallbackCount24h: 3,
    version: 7,
  },
  { capability: 'Image', primary: null, fallback: null, fallbackCount24h: 0, version: null },
  { capability: 'Translation', primary: null, fallback: null, fallbackCount24h: 0, version: null },
];

const optionValues = (select: HTMLElement) =>
  Array.from((select as HTMLSelectElement).options).map((o) => o.value);

const openRoutesTab = async () => {
  renderView();
  fireEvent.click(screen.getByRole('tab', { name: /Tuyến & dự phòng|Routes & fallback/i }));
  return screen.findByTestId('ai-route-Text');
};

describe('AIConfigurationView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(adminService.getAiProviders).mockResolvedValue(MOCK_PROVIDERS);
    vi.mocked(adminService.getAiRoutes).mockResolvedValue(ROUTES);
    vi.mocked(adminService.getWorkspaces).mockResolvedValue([
      {
        id: 'ws-1',
        name: 'Studio Moonlight',
        ownerId: 'u-1',
        createdAt: '2026-11-01T00:00:00Z',
        memberCount: 5,
        seriesCount: 1,
      } as any,
    ]);
    vi.mocked(adminService.getWorkspaceAiConfig).mockResolvedValue({
      id: 'cfg-1',
      workspaceId: 'ws-1',
      isEnabled: true,
      monthlyTokenQuota: 1000000,
      usedTokensCurrentMonth: 0,
      monthlyImageQuota: 0,
      usedImagesCurrentMonth: 0,
      createdAt: '2026-11-01T00:00:00Z',
      dailyImageQuota: 0,
      usedImagesToday: 0,
      routes: [],
    });
  });

  it('Studio không còn chọn API riêng: tab API chỉ có bật/tắt AI và hạn mức ảnh ngày', async () => {
    renderView();
    await screen.findByTestId('ai-studio-daily-image-quota');
    expect(screen.queryByLabelText(/API cho chữ|Text API/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/API cho ảnh|Image API/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/API mặc định cho chữ|Default text API/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Nhà cung cấp dịch/i)).not.toBeInTheDocument();
  });

  it('hiển thị danh sách API AI với keyHint (không lộ key) và gọi POST /test khi bấm Kiểm tra', async () => {
    vi.mocked(adminService.testAiProvider).mockResolvedValue({ ok: true });
    renderView();

    expect(await screen.findByText('Gemini Chính')).toBeInTheDocument();
    expect(screen.getByText('••••9a1f')).toBeInTheDocument();
    expect(screen.getByText('Cloudflare Dự phòng')).toBeInTheDocument();
    expect(screen.getByText('cf-acc-123')).toBeInTheDocument();

    const testButtons = screen.getAllByRole('button', { name: /Kiểm tra|Test/i });
    fireEvent.click(testButtons[0]);

    await waitFor(() => {
      expect(adminService.testAiProvider).toHaveBeenCalledWith('cred-gemini-1');
    });
  });

  it('bắt buộc Account ID khi thêm API Cloudflare và hiện lỗi 400 nếu key sai', async () => {
    vi.mocked(adminService.createAiProvider).mockRejectedValue(
      new Error('Cloudflare token không hợp lệ.'),
    );
    renderView();

    await screen.findByText('Gemini Chính');
    fireEvent.click(screen.getByRole('button', { name: /Thêm API|Add API/i }));

    fireEvent.change(screen.getByLabelText(/Tên hiển thị|Display name/i), {
      target: { value: 'CF Workers Mới' },
    });
    fireEvent.change(screen.getByLabelText(/Loại nhà cung cấp|Provider type/i), {
      target: { value: 'Cloudflare' },
    });
    fireEvent.change(screen.getByLabelText(/API Key \/ Token/i), {
      target: { value: 'bad-cf-token' },
    });

    // Chưa nhập Account ID -> chặn tại client
    fireEvent.click(screen.getByRole('button', { name: /Lưu API|Save API/i }));
    expect(adminService.createAiProvider).not.toHaveBeenCalled();

    // Nhập Account ID rồi gửi -> gọi BE và hiện lỗi 400 trong modal
    fireEvent.change(screen.getByLabelText(/Cloudflare Account ID/i), {
      target: { value: 'acc-999' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Lưu API|Save API/i }));

    expect(await screen.findByText('Cloudflare token không hợp lệ.')).toBeInTheDocument();
    expect(adminService.createAiProvider).toHaveBeenCalledWith({
      name: 'CF Workers Mới',
      providerType: 'Cloudflare',
      accountId: 'acc-999',
      apiKey: 'bad-cf-token',
      textModel: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
      imageModel: '@cf/black-forest-labs/flux-1-schnell',
    });
  });

  it('xử lý lỗi 409 khi xoá API vẫn còn Studio đang sử dụng', async () => {
    vi.mocked(adminService.deleteAiProvider).mockRejectedValue(
      new Error('Còn 2 Workspace đang dùng API này.'),
    );
    renderView();

    await screen.findByText('Gemini Chính');
    const deleteButtons = screen.getAllByRole('button', { name: /^Xoá$|^Delete$/i });
    fireEvent.click(deleteButtons[0]);

    fireEvent.click(screen.getByRole('button', { name: /Xoá API|Delete API/i }));

    expect(await screen.findByText('Còn 2 Workspace đang dùng API này.')).toBeInTheDocument();
    expect(adminService.deleteAiProvider).toHaveBeenCalledWith('cred-gemini-1');
  });

  it('khoá Xoá, không cho tắt và không cho bỏ model ảnh với API đang nằm trong tuyến Ảnh', async () => {
    vi.mocked(adminService.getAiProviders).mockResolvedValue([
      { ...MOCK_PROVIDERS[0], routeUses: [{ capability: 'Image', isFallback: false }] },
      MOCK_PROVIDERS[1],
    ]);

    renderView();
    await screen.findByText('Gemini Chính');
    expect(screen.getByText(/Chính · Ảnh/)).toBeInTheDocument();

    const deleteButtons = screen.getAllByRole('button', { name: /^Xoá$|^Delete$/i });
    expect(deleteButtons[0]).toBeDisabled();
    expect(deleteButtons[1]).not.toBeDisabled();

    fireEvent.click(screen.getAllByRole('button', { name: /^Sửa$|^Edit$/i })[0]);
    expect(
      screen.getByRole('checkbox', { name: /Cho phép sử dụng API này|Enable this API/i }),
    ).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/Model sinh ảnh|Image model/i), {
      target: { value: '   ' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Lưu API|Save API/i }));
    expect(await screen.findByText(/API đang làm tuyến Ảnh nên phải có model ảnh/i)).toBeInTheDocument();
    expect(adminService.updateAiProvider).not.toHaveBeenCalled();
  });

  it('Modal Sửa API Cloudflare tải model từ GET /models, nhóm Miễn phí (@cf) trước Cần credit, tìm kiếm được và tự rơi về gõ tay khi lỗi', async () => {
    vi.mocked(adminService.getAiProviderModels).mockResolvedValueOnce([
      {
        id: '@hf/nousresearch/hermes-2-pro-mistral-7b',
        kind: 'text',
        free: false,
        description: 'Partner model needing credit',
      },
      {
        id: '@cf/qwen/qwen2.5-coder-32b-instruct',
        kind: 'text',
        free: true,
        description: 'Qwen free coder',
      },
      {
        id: '@cf/black-forest-labs/flux-1-schnell',
        kind: 'image',
        free: true,
        description: 'Fast FLUX image model',
      },
    ]);
    vi.mocked(adminService.updateAiProvider).mockResolvedValue({
      ...MOCK_PROVIDERS[1],
      textModel: '@cf/qwen/qwen2.5-coder-32b-instruct',
      imageModel: '@cf/black-forest-labs/flux-1-schnell',
    });

    renderView();

    await screen.findByText('Cloudflare Dự phòng');
    const editButtons = screen.getAllByRole('button', { name: /^Sửa$|^Edit$/i });
    fireEvent.click(editButtons[1]); // Sửa Cloudflare Dự phòng

    await waitFor(() => {
      expect(adminService.getAiProviderModels).toHaveBeenCalledWith('cred-cf-1');
    });

    // Mở ô chọn Model văn bản (role=combobox)
    const textCombo = await screen.findByRole('combobox', { name: /Model văn bản|Text model/i });
    fireEvent.click(textCombo);

    // Nhóm Miễn phí (@cf) đứng trước nhóm Cần credit trong DOM
    const listbox = screen.getByRole('listbox');
    const html = listbox.innerHTML;
    expect(html.indexOf('Miễn phí (@cf)')).toBeGreaterThan(-1);
    expect(html.indexOf('Cần credit')).toBeGreaterThan(html.indexOf('Miễn phí (@cf)'));

    // Tìm kiếm theo từ khoá "qwen" và chọn model
    fireEvent.change(screen.getByPlaceholderText(/Tìm theo mã|Search by model/i), {
      target: { value: 'qwen' },
    });
    expect(screen.queryByText('@hf/nousresearch/hermes-2-pro-mistral-7b')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('option', { name: /qwen2\.5-coder-32b-instruct/i }));

    fireEvent.click(screen.getByRole('button', { name: /Lưu API|Save API/i }));
    await waitFor(() => {
      expect(adminService.updateAiProvider).toHaveBeenCalledWith(
        'cred-cf-1',
        expect.objectContaining({ textModel: '@cf/qwen/qwen2.5-coder-32b-instruct' }),
      );
    });

    // Mở lại khi GET /models lỗi -> vẫn cho gõ tay qua input text
    vi.mocked(adminService.getAiProviderModels).mockRejectedValueOnce(new Error('Network error'));
    fireEvent.click(screen.getAllByRole('button', { name: /^Sửa$|^Edit$/i })[1]);
    expect(
      await screen.findByText(/Không tải được danh sách model|Could not load model list/i),
    ).toBeInTheDocument();
    const fallbackInput = screen.getByLabelText(/Model văn bản|Text model/i);
    expect(fallbackInput.tagName).toBe('INPUT');
  });

  it('hiển thị cảnh báo đỏ "Lỗi giải mã khóa" khi API mất key ring Data Protection (keyDecryptable = false)', async () => {
    vi.mocked(adminService.getAiProviders).mockResolvedValue([
      {
        id: 'cred-broken',
        name: 'Gemini Mất Khóa',
        providerType: 'Gemini',
        keyHint: '',
        keyDecryptable: false,
        textModel: 'gemini-3.8-flash',
        imageModel: null,
        isEnabled: true,
        routeUses: [],
        createdAt: '2026-11-25T00:00:00Z',
      },
    ]);
    renderView();

    await waitFor(() => {
      expect(screen.getAllByText(/Lỗi giải mã khoá/i).length).toBeGreaterThanOrEqual(1);
    });
  });

  it('chặn lưu API key chứa chuỗi gợi ý ••••, khoảng trắng hoặc ký tự ngoài ASCII ngay trên form', async () => {
    renderView();
    await screen.findByText('Gemini Chính');

    fireEvent.click(screen.getByRole('button', { name: /Thêm API|Add API/i }));
    fireEvent.change(screen.getByLabelText(/Tên hiển thị|Display name/i), {
      target: { value: 'Gemini Kiểm Tra Key' },
    });

    const keyInput = screen.getByLabelText(/API Key \/ Token/i);

    // 1. Dán nhầm chuỗi mask ••••
    fireEvent.change(keyInput, { target: { value: '••••9a1f' } });
    fireEvent.click(screen.getByRole('button', { name: /Lưu API|Save API/i }));
    expect(await screen.findByText(/Không thể lưu chuỗi gợi ý ••••/i)).toBeInTheDocument();
    expect(adminService.createAiProvider).not.toHaveBeenCalled();

    // 2. Dán key có khoảng trắng / ký tự ngoài ASCII
    fireEvent.change(keyInput, { target: { value: 'AIzaSy co khoang trang' } });
    fireEvent.click(screen.getByRole('button', { name: /Lưu API|Save API/i }));
    expect(
      await screen.findByText(/không được chứa khoảng trắng hoặc ký tự ngoài ASCII/i),
    ).toBeInTheDocument();
    expect(adminService.createAiProvider).not.toHaveBeenCalled();
  });

  it('hiển thị biểu đồ tỷ lệ dùng quota AI theo top 10 Studio trong tab Báo cáo sử dụng', async () => {
    vi.mocked(adminService.getAiUsage).mockResolvedValue([
      {
        workspaceId: 'ws-1',
        workspaceName: 'Studio Moonlight',
        monthlyTokenQuota: 1000,
        usedTokensCurrentMonth: 750,
        usagePercent: 75,
        isEnabled: true,
        periodFrom: '',
        periodTo: '',
        callCount: 10,
        succeededCount: 10,
        failedCount: 0,
        blockedCount: 0,
        totalTokens: 750,
        totalCostUsd: 0.05,
        byFeature: [],
      },
    ]);
    vi.mocked(adminService.getAiUsageRecords).mockResolvedValue({
      items: [],
      totalCount: 0,
      page: 1,
      pageSize: 25,
    });

    renderView();

    fireEvent.click(screen.getByRole('tab', { name: /Báo cáo sử dụng|Usage reports/i }));

    expect(
      await screen.findByText(/Mức dùng AI theo Studio|AI quota by Studio/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /10 Studio dùng nhiều nhất trong kỳ|Top 10 studios with highest usage in period/i,
      ),
    ).toBeInTheDocument();
  });

  it('ẩn biểu đồ khi không có số liệu tỷ lệ sử dụng quota AI (> 0)', async () => {
    vi.mocked(adminService.getAiUsage).mockResolvedValue([
      {
        workspaceId: 'ws-1',
        workspaceName: 'Studio Moonlight',
        monthlyTokenQuota: 1000,
        usedTokensCurrentMonth: 0,
        usagePercent: 0,
        isEnabled: true,
        periodFrom: '',
        periodTo: '',
        callCount: 0,
        succeededCount: 0,
        failedCount: 0,
        blockedCount: 0,
        totalTokens: 0,
        totalCostUsd: 0,
        byFeature: [],
      },
    ]);
    vi.mocked(adminService.getAiUsageRecords).mockResolvedValue({
      items: [],
      totalCount: 0,
      page: 1,
      pageSize: 25,
    });

    renderView();

    fireEvent.click(screen.getByRole('tab', { name: /Báo cáo sử dụng|Usage reports/i }));

    await waitFor(() => {
      expect(adminService.getAiUsage).toHaveBeenCalled();
    });
    expect(
      screen.queryByText(/Tỷ lệ sử dụng quota AI theo Studio|AI quota usage by Studio/i),
    ).not.toBeInTheDocument();
  });

  it('cho phép Admin cấu hình hạn mức ảnh AI ngày (dailyImageQuota) và hiển thị cảnh báo 80% (TASK-425.20)', async () => {
    vi.mocked(adminService.getWorkspaceAiConfig).mockResolvedValueOnce({
      id: 'cfg-1',
      workspaceId: 'ws-1',
      isEnabled: true,
      monthlyTokenQuota: 1000000,
      usedTokensCurrentMonth: 100,
      monthlyImageQuota: 100,
      usedImagesCurrentMonth: 82,
      dailyImageQuota: 20,
      usedImagesToday: 17,
      imageQuotaWarning: true,
      routes: [],
      createdAt: '2026-11-01T00:00:00Z',
    });
    vi.mocked(adminService.updateWorkspaceAiConfig).mockResolvedValueOnce({
      id: 'cfg-1',
      workspaceId: 'ws-1',
      isEnabled: true,
      monthlyTokenQuota: 1000000,
      usedTokensCurrentMonth: 100,
      monthlyImageQuota: 100,
      usedImagesCurrentMonth: 82,
      dailyImageQuota: 50,
      usedImagesToday: 17,
      imageQuotaWarning: true,
      routes: [],
      createdAt: '2026-11-01T00:00:00Z',
    });

    renderView();

    const dailyInput = await screen.findByTestId('ai-studio-daily-image-quota');
    expect((dailyInput as HTMLInputElement).value).toBe('20');
    expect(screen.getByTestId('ai-summary-daily-images')).toHaveTextContent('17');
    expect(screen.getByTestId('admin-ai-image-quota-warning')).toBeInTheDocument();

    fireEvent.change(dailyInput, { target: { value: '50' } });
    fireEvent.click(screen.getByRole('button', { name: /Lưu cấu hình|Save configuration/i }));

    await waitFor(() => {
      expect(adminService.updateWorkspaceAiConfig).toHaveBeenCalledWith(
        'ws-1',
        expect.objectContaining({ dailyImageQuota: 50 }),
      );
    });
  });

  it('tab Tuyến hiện đủ 3 tuyến, chỉ liệt kê API hợp lệ theo loại việc và số lần dùng dự phòng', async () => {
    vi.mocked(adminService.getAiProviders).mockResolvedValue([
      ...MOCK_PROVIDERS,
      {
        id: 'cred-broken',
        name: 'Gemini Mất Khóa',
        providerType: 'Gemini',
        keyHint: '',
        keyDecryptable: false,
        textModel: 'gemini-3.8-flash',
        imageModel: 'gemini-2.5-flash-image',
        isEnabled: true,
        routeUses: [],
        createdAt: '2026-11-25T00:00:00Z',
      },
      {
        id: 'cred-off',
        name: 'OpenAI Tắt',
        providerType: 'OpenAI',
        keyHint: '••••0000',
        textModel: 'gpt-5-mini',
        imageModel: null,
        isEnabled: false,
        routeUses: [],
        createdAt: '2026-11-25T00:00:00Z',
      },
    ]);

    const textRow = await openRoutesTab();
    const imageRow = screen.getByTestId('ai-route-Image');
    const translationRow = screen.getByTestId('ai-route-Translation');

    const textPrimary = within(textRow).getByLabelText(/API chính|Primary API/i);
    expect((textPrimary as HTMLSelectElement).value).toBe('cred-gemini-1');
    expect(optionValues(textPrimary)).toEqual(['', 'cred-gemini-1', 'cred-cf-1']);
    expect(within(textRow).getByText(/3 lần trong 24 giờ|3 times in 24 hours/i)).toBeInTheDocument();

    // Ảnh cần model ảnh; Dịch chỉ nhận Gemini/OpenAI; API hỏng key hoặc đang tắt không xuất hiện
    expect(optionValues(within(imageRow).getByLabelText(/API chính|Primary API/i))).toEqual([
      '',
      'cred-gemini-1',
    ]);
    expect(
      optionValues(within(translationRow).getByLabelText(/API chính|Primary API/i)),
    ).toEqual(['', 'cred-gemini-1']);
    expect(within(imageRow).getByText(/Chưa đặt|Not set/i)).toBeInTheDocument();
  });

  it('lưu tuyến gửi PUT kèm version và chặn API dự phòng trùng API chính', async () => {
    vi.mocked(adminService.updateAiRoute).mockResolvedValue({
      ...ROUTES[0],
      fallback: null,
      version: 8,
    });
    const textRow = await openRoutesTab();

    fireEvent.change(within(textRow).getByLabelText(/API dự phòng|Fallback API/i), {
      target: { value: '' },
    });
    fireEvent.click(within(textRow).getByRole('button', { name: /Lưu tuyến|Save route/i }));

    await waitFor(() =>
      expect(adminService.updateAiRoute).toHaveBeenCalledWith('Text', {
        primaryCredentialId: 'cred-gemini-1',
        fallbackCredentialId: null,
        version: 7,
      }),
    );

    // Tuyến chưa có API chính: bấm Lưu khi chỉ chọn dự phòng -> báo lỗi, không gọi PUT
    vi.mocked(adminService.updateAiRoute).mockClear();
    const imageRow = screen.getByTestId('ai-route-Image');
    fireEvent.change(within(imageRow).getByLabelText(/API dự phòng|Fallback API/i), {
      target: { value: 'cred-gemini-1' },
    });
    fireEvent.click(within(imageRow).getByRole('button', { name: /Lưu tuyến|Save route/i }));
    expect(await within(imageRow).findByText(/Hãy chọn API chính|Choose a primary API/i)).toBeInTheDocument();
    expect(adminService.updateAiRoute).not.toHaveBeenCalled();
  });

  it('409 khi lưu tuyến: báo người khác vừa sửa và tải lại tuyến mới nhất', async () => {
    vi.mocked(adminService.updateAiRoute).mockRejectedValue(
      new AiRouteSaveError('Tuyến đã đổi.', 409),
    );
    const textRow = await openRoutesTab();
    expect(adminService.getAiRoutes).toHaveBeenCalledTimes(1);

    fireEvent.change(within(textRow).getByLabelText(/API dự phòng|Fallback API/i), {
      target: { value: '' },
    });
    fireEvent.click(within(textRow).getByRole('button', { name: /Lưu tuyến|Save route/i }));

    expect(
      await screen.findByText(/vừa được người khác sửa|Someone else just changed/i, {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    await waitFor(() => expect(adminService.getAiRoutes).toHaveBeenCalledTimes(2), { timeout: 5000 });
  });
});
