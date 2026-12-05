import { ContributorChapterFrame } from './ContributorChapterFrame';

/** Giữ tên export cho route hiện có; nội dung là khung chương chung (CTR-05). */
export function AuthorChapterProductionView({ role }: { role: 'WRITER' | 'ARTIST' }) {
  return <ContributorChapterFrame role={role} />;
}
