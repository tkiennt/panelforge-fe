/** Chỉ nhận đường dẫn trong app; `//host` hay `/\host` là chuyển hướng ra trang ngoài. */
export const safeRedirectTarget = (raw: string | null | undefined): string | undefined =>
  raw && raw.startsWith('/') && !raw.startsWith('//') && !raw.startsWith('/\\') ? raw : undefined;
