/** Phím tắt trên trang bỏ qua khi người dùng đang gõ (ô nhập, vùng soạn thảo) hoặc đang ghép chữ IME. */
export function shouldIgnoreCanvasKey(e: KeyboardEvent): boolean {
  if (e.isComposing || e.keyCode === 229) return true;
  const el = document.activeElement as HTMLElement | null;
  return (
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(el?.tagName?.toUpperCase() || '') ||
    Boolean(el?.isContentEditable)
  );
}
