/**
 * Manifest các role trong hệ thống PanelForge
 * Nguồn duy nhất định nghĩa nhãn hiển thị, phạm vi (scope), thư mục và route mặc định của từng role.
 */

export interface RoleManifestItem {
  label: string;
  scope: 'system' | 'workspace' | 'external';
  folder: string;
  defaultRoute: string;
}

export const ROLE_MANIFEST = {
  ADMINISTRATOR: {
    label: 'Administrator',
    scope: 'system',
    folder: 'roles/admin',
    defaultRoute: '/admin',
  },
  PRODUCER: {
    label: 'Producer',
    scope: 'workspace',
    folder: 'roles/producer',
    // Spec §2.1/§2.2: vào Series mở Tổng quan series (overview)
    defaultRoute: 'overview',
  },
  WRITER: {
    label: 'Writer',
    scope: 'workspace',
    folder: 'roles/writer',
    // Plan 17 Q2: vào Series mở Tổng quan series, việc của tôi ở trên cùng
    defaultRoute: 'overview',
  },
  ARTIST: {
    label: 'Artist',
    scope: 'workspace',
    folder: 'roles/artist',
    defaultRoute: 'overview',
  },
  LETTERER: {
    label: 'Letterer',
    scope: 'workspace',
    folder: 'roles/letterer',
    defaultRoute: 'overview',
  },
  EDITOR: {
    label: 'Editor',
    scope: 'workspace',
    folder: 'roles/editor',
    defaultRoute: 'overview',
  },
  // Spec Q44: Publisher là vai cấp Studio, đi qua mô hình 4 cấp như các vai khác.
  PUBLISHER: {
    label: 'Publisher',
    scope: 'workspace',
    folder: 'roles/publisher',
    defaultRoute: 'overview',
  },
  READER: {
    label: 'Reader',
    scope: 'external',
    folder: 'roles/reader',
    defaultRoute: 'catalog',
  },
} as const;

export type AppRoleKey = keyof typeof ROLE_MANIFEST;

/**
 * Tạo đường dẫn điều hướng mặc định chuẩn hóa theo role và ngữ cảnh
 */
export function getRoleDefaultPath(
  role: string | number | null | undefined,
  workspaceId?: string | number | null,
  seriesId?: string | number | null,
): string {
  if (!role) return '/workspaces';
  const upperRole = String(role).toUpperCase();
  if (upperRole === 'ADMINISTRATOR') return '/admin';

  if (!workspaceId) return '/workspaces';
  if (!seriesId) return `/workspaces/${workspaceId}`;

  const manifest = ROLE_MANIFEST[upperRole as AppRoleKey];
  const subPath = manifest?.defaultRoute || 'dashboard';
  return `/workspaces/${workspaceId}/series/${seriesId}/${subPath}`;
}

/**
 * B1 (Kiên 29/12, PF-SPEC-ROUTING §5): mở một series thì vào thẳng chỗ làm việc của khe việc.
 * Vai không có trong bảng (Publisher) vào trang chủ series như cũ; Tổng quan vẫn mở được từ thanh tab.
 */
const SERIES_LANDING: Partial<Record<string, string>> = {
  PRODUCER: 'production',
  WRITER: 'script-pool',
  ARTIST: 'production',
  LETTERER: 'production',
  EDITOR: 'review-queue',
};

/** B4: người giữ nhiều khe trong một series vào chỗ của vai đứng trước trong thứ tự này. */
const LANDING_PRIORITY = ['PRODUCER', 'PUBLISHER', 'EDITOR', 'WRITER', 'ARTIST', 'LETTERER'];

export function getSeriesLandingPath(
  roles: readonly string[],
  workspaceId?: string | number | null,
  seriesId?: string | number | null,
): string {
  const held = roles.map((r) => r.toUpperCase());
  const role = LANDING_PRIORITY.find((r) => held.includes(r)) ?? held[0];
  const subPath = SERIES_LANDING[role ?? ''];
  if (!subPath || !workspaceId || !seriesId) return getRoleDefaultPath(role, workspaceId, seriesId);
  return `/workspaces/${workspaceId}/series/${seriesId}/${subPath}`;
}
