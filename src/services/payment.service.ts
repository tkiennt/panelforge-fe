// src/services/payment.service.ts
// Hợp đồng API khớp với WorkspacePaymentsController, PlatformPaymentsController + PaymentDtos.cs (backend .NET 9).
import axiosClient from '../api/axiosClient';
import type { PagedResult } from './chapter.service';
import type { ReaderTimeseriesDto, ReaderTimeseriesParams } from './workspace.service';

/** WorkspacePaymentsSummaryDto */
export interface PackageSalesBucket {
  day: string;
  type: string;
  status: PaymentTransactionStatus;
  plan?: string | null;
  orders: number;
  revenueVnd: number;
}
export interface WorkspacePaymentSummaryDto {
  packageSales?: PackageSalesBucket[] | null;
  totalRevenueVnd: number;
  totalTopupsVnd: number;
  totalUnlockRevenueVnd: number;
  pendingCount: number;
  totalUnlockedChapters: number;
  paidTransactionsCount: number;
  /** Q52: phần tiền mở khoá chuyển thẳng vào tài khoản Studio (Producer đối soát). Phần còn lại vào tài khoản nền tảng. */
  studioAccountRevenueVnd?: number;
  pendingStudioCount?: number;
  /** Doanh thu mở khoá đã duyệt theo ngôn ngữ ấn bản; đơn cũ không ghi ngôn ngữ tính là bản gốc. */
  byLanguage?: PaymentLanguageRevenueDto[] | null;
}

/** PaymentLanguageRevenueDto */
export interface PaymentLanguageRevenueDto {
  language: string;
  revenueVnd: number;
  unlockCount: number;
}

/** Khớp enum BE `PaymentTransactionType`; `VipSubscription` chỉ còn ở giao dịch cũ (OPS-11 đã gỡ VIP). */
export type PaymentTransactionType =
  'Topup' | 'ChapterUnlock' | 'VipSubscription' | 'Refund' | 'StudioPackage' | 'StudioResources';
export type PaymentTransactionStatus = 'Pending' | 'Approved' | 'Rejected' | 'Expired';
export type PaymentStatusFilter = 'All' | PaymentTransactionStatus;

/** WorkspacePaymentItemDto */
export interface PaymentTransactionDto {
  id: string;
  orderCode: string;
  readerName: string;
  readerEmail: string;
  readerAvatarUrl?: string | null;
  type: PaymentTransactionType;
  seriesId?: string | null;
  seriesTitle?: string | null;
  chapterId?: string | null;
  chapterNumber?: number | null;
  chapterTitle?: string | null;
  amountVnd: number;
  status: PaymentTransactionStatus;
  qrImageUrl: string;
  createdAt: string;
  confirmedAt?: string | null;
  confirmedByName?: string | null;
  rejectionReason?: string | null;
  /** Q52: true = tiền vào tài khoản Studio, Producer/Owner Studio đối soát; false = tài khoản nền tảng, Admin đối soát. */
  paidToStudio?: boolean;
}

/** WorkspacePaymentsResponseDto (raw shape returned by the API) */
export interface WorkspacePaymentsResponseDto {
  summary: WorkspacePaymentSummaryDto;
  transactions: PagedResult<PaymentTransactionDto>;
}

/** Flattened shape consumed by the UI. */
export interface WorkspacePaymentsPagedResult extends PagedResult<PaymentTransactionDto> {
  summary: WorkspacePaymentSummaryDto;
}

/** Tài khoản ngân hàng nhận VietQR: của nền tảng (Q13) hoặc của một Studio (Q52), cùng dạng. */
export interface PlatformBankAccountDto {
  bankBin: string;
  bankName: string;
  accountNo: string;
  accountName: string;
  /** false: chưa cấu hình, server đang dùng SePay:DefaultBank. */
  isConfigured: boolean;
  changedAt?: string | null;
  changedByName?: string | null;
}

/** PlatformBankAccountResponseDto */
export interface PlatformBankAccountResponseDto {
  current: PlatformBankAccountDto;
  history: PlatformBankAccountDto[];
}

/** StudioBankAccountResponseDto (Q52). `current = null`: Studio chưa khai, độc giả chuyển vào tài khoản nền tảng. */
export interface StudioBankAccountResponseDto {
  current: PlatformBankAccountDto | null;
  history: PlatformBankAccountDto[];
  /** Người xem là Producer/Owner; Publisher chỉ xem. */
  canEdit: boolean;
}

/** UpdatePlatformBankAccountRequest — bắt buộc mã 2FA (TOTP 6 số hoặc mã khôi phục). */
export interface UpdatePlatformBankAccountRequest {
  bankBin: string;
  bankName: string;
  accountNo: string;
  accountName: string;
  twoFactorCode: string;
}

export interface GetPaymentsParams {
  packageType?: string;
  from?: string;
  to?: string;
  status?: PaymentStatusFilter;
  seriesId?: string;
  search?: string;
  pageIndex?: number;
  pageSize?: number;
}

const EMPTY_SUMMARY: WorkspacePaymentSummaryDto = {
  totalRevenueVnd: 0,
  totalTopupsVnd: 0,
  totalUnlockRevenueVnd: 0,
  pendingCount: 0,
  totalUnlockedChapters: 0,
  paidTransactionsCount: 0,
};

const paymentsBase = (workspaceId?: string | null) =>
  workspaceId ? `/workspaces/${workspaceId}/payments` : '/platform/payments';

export const paymentService = {
  /**
   * KPI + danh sách giao dịch VietQR/Ví. `workspaceId = null`: toàn nền tảng (GET /api/platform/payments, gồm đơn nạp Ví);
   * có workspaceId: GET /api/workspaces/{workspaceId}/payments.
   */
  async getPayments(
    workspaceId: string | null,
    params?: GetPaymentsParams,
  ): Promise<WorkspacePaymentsPagedResult> {
    const query = { ...params, status: params?.status === 'All' ? undefined : params?.status };
    const res = await axiosClient.get<WorkspacePaymentsResponseDto>(
      workspaceId ? `/workspaces/${workspaceId}/payments` : '/platform/payments',
      { params: query },
    );
    const page = res.data?.transactions;
    return {
      items: page?.items ?? [],
      totalCount: page?.totalCount ?? 0,
      pageIndex: page?.pageIndex ?? params?.pageIndex ?? 1,
      pageSize: page?.pageSize ?? params?.pageSize ?? 20,
      totalPages: Math.max(1, page?.totalPages ?? 1),
      summary: res.data?.summary ?? EMPTY_SUMMARY,
    };
  },

  /**
   * Duyệt tay giao dịch VietQR. Có workspaceId: Producer/Owner duyệt tiền vào tài khoản Studio (Q52);
   * không có: Admin duyệt tiền vào tài khoản nền tảng. Máy chủ kiểm quyền theo nơi tiền về.
   */
  async approvePayment(
    transactionId: string,
    workspaceId?: string | null,
  ): Promise<{ message: string }> {
    const res = await axiosClient.post<{ message: string }>(
      `${paymentsBase(workspaceId)}/${transactionId}/approve`,
      {},
    );
    return res.data;
  },

  /** POST .../payments/{transactionId}/reject — body: RejectPaymentRequest; cùng quyền với duyệt. */
  async rejectPayment(
    transactionId: string,
    reason?: string,
    workspaceId?: string | null,
  ): Promise<{ message: string }> {
    const res = await axiosClient.post<{ message: string }>(
      `${paymentsBase(workspaceId)}/${transactionId}/reject`,
      { reason: reason?.trim() || null },
    );
    return res.data;
  },

  /** GET /workspaces/{id}/payments/bank-account — tài khoản Studio nhận tiền mở khoá (Q52). */
  async getStudioBankAccount(workspaceId: string): Promise<StudioBankAccountResponseDto> {
    const res = await axiosClient.get<StudioBankAccountResponseDto>(
      `/workspaces/${workspaceId}/payments/bank-account`,
    );
    return {
      current: res.data?.current ?? null,
      history: res.data?.history ?? [],
      canEdit: !!res.data?.canEdit,
    };
  },

  /** PUT /workspaces/{id}/payments/bank-account — chỉ Producer/Owner, bắt buộc mã 2FA. */
  async updateStudioBankAccount(
    workspaceId: string,
    request: UpdatePlatformBankAccountRequest,
  ): Promise<PlatformBankAccountDto> {
    const res = await axiosClient.put<PlatformBankAccountDto>(
      `/workspaces/${workspaceId}/payments/bank-account`,
      request,
    );
    return res.data;
  },

  /** GET /platform/payments/bank-account — tài khoản nhận tiền đang dùng + lịch sử. */
  async getPlatformBankAccount(): Promise<PlatformBankAccountResponseDto> {
    const res = await axiosClient.get<PlatformBankAccountResponseDto>(
      '/platform/payments/bank-account',
    );
    return res.data;
  },

  /** PUT /platform/payments/bank-account — chỉ Admin, bắt buộc mã 2FA. */
  async updatePlatformBankAccount(
    request: UpdatePlatformBankAccountRequest,
  ): Promise<PlatformBankAccountDto> {
    const res = await axiosClient.put<PlatformBankAccountDto>(
      '/platform/payments/bank-account',
      request,
    );
    return res.data;
  },
};

export const POPULAR_VIETNAM_BANKS = [
  { bin: '970422', code: 'MB', name: 'MB Bank' },
  { bin: '970436', code: 'VCB', name: 'Vietcombank' },
  { bin: '970407', code: 'TCB', name: 'Techcombank' },
  { bin: '970416', code: 'ACB', name: 'ACB' },
  { bin: '970418', code: 'BIDV', name: 'BIDV' },
  { bin: '970415', code: 'CTG', name: 'VietinBank' },
  { bin: '970423', code: 'TPB', name: 'TPBank' },
  { bin: '970432', code: 'VPB', name: 'VPBank' },
  { bin: '970405', code: 'VBA', name: 'Agribank' },
  { bin: '970403', code: 'STB', name: 'Sacombank' },
  { bin: '970448', code: 'OCB', name: 'OCB' },
  { bin: '970443', code: 'SHB', name: 'SHB' },
  { bin: '970437', code: 'HDB', name: 'HDBank' },
  { bin: '970441', code: 'VIB', name: 'VIB' },
];

/** Bỏ dấu tiếng Việt + viết hoa — định dạng tên chủ tài khoản ngân hàng / VietQR. */
export function toBankAccountName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9 ]/g, '')
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

/** Ảnh VietQR (img.vietqr.io, template compact2). */
export function buildVietQrImageUrl(opts: {
  bankBin: string;
  bankAccountNo: string;
  amount: number;
  addInfo: string;
  accountName: string;
}): string {
  const { bankBin, bankAccountNo, amount, addInfo, accountName } = opts;
  return `https://img.vietqr.io/image/${encodeURIComponent(bankBin)}-${encodeURIComponent(
    bankAccountNo,
  )}-compact2.png?amount=${amount}&addInfo=${encodeURIComponent(addInfo)}&accountName=${encodeURIComponent(
    accountName,
  )}`;
}

// ─── Ngôn ngữ bản phát hành (ContentLanguages) ───────────────────────────────

/** vi = bản gốc Studio (Q49c); en, ja = bản dịch. Khớp `ContentLanguages` của BE. */
export type ContentLanguage = 'vi' | 'en' | 'ja';
export const CONTENT_LANGUAGES: ContentLanguage[] = ['vi', 'en', 'ja'];
export const TRANSLATION_LANGUAGES: ContentLanguage[] = ['en', 'ja'];

export const isContentLanguage = (code: string | null | undefined): code is ContentLanguage =>
  CONTENT_LANGUAGES.includes(code as ContentLanguage);

// ─── Publisher: Manage chương (PublisherMonetizationController) ──────────────

/**
 * ChapterLanguageStatusDto — một ấn bản ngôn ngữ của chương kèm quy định thương mại do Publisher đặt (BR-33).
 * Mỗi ấn bản có loại Free/Trả phí, giá VNĐ và N trang đầu xem trước riêng.
 */
export interface ChapterLanguageStatusDto {
  language: ContentLanguage;
  translatedPages: number;
  /** Ấn bản đã phát hành cho Reader. */
  isAvailable: boolean;
  /** Trạng thái ấn bản (Draft | InReview | EditorApproved | Approved | Published); null = chưa có ấn bản. */
  editionStatus?: string | null;
  /** D4: Publisher đã chốt Free/Trả phí; false → chưa được phát hành / hẹn giờ. */
  isMonetizationConfigured: boolean;
  isPricingConfigured?: boolean;
  publishBlockers?: (
    'RequiresHandoff' | 'RequiresApproval' | 'MissingPricing' | 'InvalidPrice' | 'InvalidPreview'
  )[];
  isPaid: boolean;
  priceVnd: number;
  /** N trang đầu người chưa mua được xem (Free = 0). */
  freePreviewPages: number;
  /** IMP-6.1: Producer đã bàn giao ấn bản này. */
  isHandedOver?: boolean;
  sentBackAt?: string | null;
  sendBackReason?: string | null;
}

/** ManagedPageDto */
export interface ManagedPageDto {
  pageId: string;
  pageNumber: number;
  imageUrls: Partial<Record<ContentLanguage, string | null>>;
}

/** ChapterManageDto */
export interface ChapterManageDto {
  chapterId: string;
  seriesId: string;
  chapterNumber: number;
  title?: string | null;
  isPublished: boolean;
  languages: ChapterLanguageStatusDto[];
  pages: ManagedPageDto[];
  minPriceVnd: number;
  maxPriceVnd: number;
}

/** SetEditionMonetizationRequest (BR-33 / D4). */
export interface SetEditionMonetizationRequest {
  isPaid: boolean;
  /** Trả phí: giá VNĐ nguyên trong [minPriceVnd, maxPriceVnd]. Free: 0. */
  priceVnd: number;
  /** Trả phí: 0 ≤ N < tổng số trang. Free: bỏ qua. */
  freePreviewPages: number;
  /** Bắt buộc khi đổi loại hoặc giá của ấn bản đã phát hành. */
  reason?: string;
}

// ─── Publisher: dashboard series ─────────────────────────────────────────────

/** InsightStatsDto */
export interface InsightStatsDto {
  views: number;
  uniqueReaders: number;
  chapterPurchases: number;
  purchases: number;
  revenueVnd: number;
  ratingAverage: number;
  ratingCount: number;
}

/** ChapterInsightDto */
export interface ChapterInsightDto {
  chapterId: string;
  chapterNumber: number;
  title?: string | null;
  status: string;
  isPublished: boolean;
  isLocked: boolean;
  priceVnd: number;
  pageCount: number;
  /** Số trang xem trước hiệu lực (chỉ có tác dụng với chương trả phí). */
  previewPages: number;
  availableLanguages: ContentLanguage[];
  stats: InsightStatsDto;
}

/** SeriesInsightsDto */
export interface SeriesInsightsDto {
  seriesId: string;
  title: string;
  coverUrl?: string | null;
  workspaceId: string;
  workspaceName: string;
  language?: ContentLanguage | null;
  totals: InsightStatsDto;
  byLanguage: { language: ContentLanguage; stats: InsightStatsDto }[];
  chapters: ChapterInsightDto[];
}

// ─── Doanh thu Publisher / lượt đọc Producer ─────────────────────────────────

/** PublisherSeriesRevenueDto */
export interface PublisherSeriesRevenueDto {
  seriesId: string;
  seriesTitle: string;
  coverUrl?: string | null;
  workspaceId: string;
  workspaceName: string;
  totalRevenueVnd: number;
  chapterRevenueVnd: number;
  pendingCount: number;
  chapterUnlocks: number;
  totalViews: number;
  uniqueReaders: number;
}

/** PublisherRevenueDto */
export interface PublisherRevenueDto {
  summary: {
    totalRevenueVnd: number;
    chapterRevenueVnd: number;
    pendingCount: number;
    totalViews: number;
    topupRevenueVnd?: number;
    /** D11: bán gói Mở Studio (doanh thu nền tảng, chỉ có khi không lọc Studio / tên truyện). */
    studioPackageRevenueVnd?: number;
    /** D12: Producer mua thêm dung lượng / token AI bằng Ví. */
    studioResourcesRevenueVnd?: number;
  };
  series: PublisherSeriesRevenueDto[];
  /** GAP-06: doanh thu mở khoá, lượt mở khoá và lượt đọc theo ấn bản ngôn ngữ (gồm ấn bản dịch). */
  byLanguage?: PublisherLanguageRevenueDto[] | null;
}

/** PublisherLanguageRevenueDto */
export interface PublisherLanguageRevenueDto {
  language: string;
  currency: string;
  revenueAmount: number;
  chapterUnlocks: number;
  views: number;
}

/** ChapterReaderStatsDto */
export interface ChapterReaderStatsDto {
  chapterId: string;
  chapterNumber: number;
  title?: string | null;
  isPublished: boolean;
  views: number;
  uniqueReaders: number;
}

/** SeriesReaderStatsDto */
export interface SeriesReaderStatsDto {
  seriesId: string;
  title: string;
  views: number;
  uniqueReaders: number;
  chapters: ChapterReaderStatsDto[];
}

/** WorkspaceReaderStatsDto */
export interface WorkspaceReaderStatsDto {
  totalViews: number;
  totalUniqueReaders: number;
  series: SeriesReaderStatsDto[];
}

export const monetizationService = {
  /** GET /api/publisher/series/{seriesId}/insights?language= (Publisher) — language undefined = tất cả. */
  async getSeriesInsights(
    seriesId: string,
    language?: ContentLanguage,
  ): Promise<SeriesInsightsDto> {
    const res = await axiosClient.get<SeriesInsightsDto>(`/publisher/series/${seriesId}/insights`, {
      params: language ? { language } : undefined,
    });
    return res.data;
  },

  /** GET /publisher/chapters/{chapterId}/manage */
  async getChapterManage(chapterId: string): Promise<ChapterManageDto> {
    const res = await axiosClient.get<ChapterManageDto>(`/publisher/chapters/${chapterId}/manage`);
    return res.data;
  },

  /**
   * PUT /publisher/chapters/{chapterId}/editions/{lang}/monetization — BR-33 / D4 (SetEditionMonetization):
   * loại Free/Trả phí, giá và N trang đầu xem trước của một ấn bản. Chỉ tài khoản Publisher.
   */
  async setEditionMonetization(
    chapterId: string,
    language: ContentLanguage,
    body: SetEditionMonetizationRequest,
  ): Promise<ChapterManageDto> {
    const res = await axiosClient.put<ChapterManageDto>(
      `/publisher/chapters/${chapterId}/editions/${language}/monetization`,
      body,
    );
    return res.data;
  },

  /** POST /chapters/{chapterId}/editions/{lang}/publish — phát hành ấn bản dịch đã được nghiệm thu (Approved). */
  async publishLanguageEdition(chapterId: string, language: ContentLanguage): Promise<void> {
    await axiosClient.post(`/chapters/${chapterId}/editions/${language}/publish`, {});
  },

  /** GET /api/publisher/revenue (Publisher/Admin) */
  async getPublisherRevenue(params?: {
    workspaceId?: string;
    search?: string;
  }): Promise<PublisherRevenueDto> {
    const res = await axiosClient.get<PublisherRevenueDto>('/publisher/revenue', { params });
    return res.data;
  },

  /** GET /api/publisher/revenue/timeseries (Publisher/Admin, BR-32) — lượt đọc và doanh thu theo kỳ. */
  async getRevenueTimeseries(
    params: ReaderTimeseriesParams & { workspaceId?: string },
  ): Promise<ReaderTimeseriesDto> {
    const res = await axiosClient.get<ReaderTimeseriesDto>('/publisher/revenue/timeseries', {
      params,
    });
    return res.data;
  },

  /** GET /workspaces/{workspaceId}/reader-stats (Producer) */
  async getReaderStats(workspaceId: string): Promise<WorkspaceReaderStatsDto> {
    const res = await axiosClient.get<WorkspaceReaderStatsDto>(
      `/workspaces/${workspaceId}/reader-stats`,
    );
    return res.data;
  },
};
