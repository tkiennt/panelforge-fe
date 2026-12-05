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
