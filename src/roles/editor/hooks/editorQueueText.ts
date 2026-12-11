import type { EditorQueueItem } from '@/types/editorDashboard';
import { formatPageRange } from '@/shared/ui/dashboard/format';
import { getLanguageName } from '@/shared/ui/dashboard/statusTokens';
import { workStageLabel } from '@/shared/lib/workDisplay';

/** Giá trị enum BibleCategory backend trả về; dịch sang tên hiển thị thay vì in nguyên chữ tiếng Anh. */
const BIBLE_CATEGORY_KEYS: Record<string, string> = {
  character: 'char',
  location: 'loc',
  prop: 'prop',
  terminology: 'term',
  stylerule: 'style',
  plotfact: 'plot',
};

export interface QueueItemDescription {
  title: string;
  subtitle: string;
}

export type QueueTranslateFn = (
  key: string,
  paramsOrFallback?: Record<string, string | number> | string,
  fallback?: string,
) => string;

/**
 * Dựng title / subtitle hiển thị cho EditorQueueItem bằng hàm dịch t().
 * Tuân thủ spec E02:
 * - Bible: Tiêu đề entryName (không kèm mã), Phụ đề "Thiết lập {category}" / "Thiết lập Bible"
 * - Script: Tiêu đề "Ch.{chapter} · Kịch bản", Phụ đề chapterTitle hoặc "Chờ duyệt kịch bản"
 * - Pencil / Page: Tiêu đề "Ch.{chapter} · Tr.{pageRange}" hoặc "Ch.{chapter} · {stageName}",
 *   Phụ đề "{count} trang phác thảo · {stageName} đang chờ bạn duyệt" / "{count} trang · {stageName} đang chờ bạn duyệt"
 * - Dispute: Tiêu đề "Ch.{chapter} · Tr.{page}", Phụ đề disputeReason
 * - Resubmitted: Tiêu đề "Ch.{chapter} · Nộp lại", Phụ đề feedbackText
 * - Translation: Tiêu đề "Ch.{chapter} · {tên ngôn ngữ}", Phụ đề "Chờ duyệt bản dịch"
 */
export function describeQueueItem(
  item: EditorQueueItem,
  t: QueueTranslateFn,
  lang = 'vi',
): QueueItemDescription {
  const stageLabel = item.stageName
    ? workStageLabel(item.stageName, lang === 'en' ? 'en' : 'vi')
    : item.stageName;
  const tr = (
    subKey: string,
    params?: Record<string, string | number>,
    fallback?: string,
  ): string => {
    const candidates = [
      `review.queue.${subKey}`,
      `queue.${subKey}`,
      `review:queue.${subKey}`,
      subKey,
    ];

    for (const key of candidates) {
      const res = t(key, params, fallback);
      if (res && res !== key && (!fallback || res !== fallback)) {
        return res;
      }
    }

    for (const key of candidates) {
      const res = t(key, params, fallback);
      if (res && res !== key) {
        return res;
      }
    }

    let text = fallback ?? '';
    if (params) {
      for (const [pKey, pVal] of Object.entries(params)) {
        text = text.replace(new RegExp(`\\{${pKey}\\}`, 'g'), String(pVal ?? ''));
      }
    }
    return text;
  };

  if (item.waitingReason === 'changeRequestOpen') {
    return {
      title: tr(
        'changeRequestOpenTitle',
        { chapter: item.chapterNumber ?? 0 },
        `Ch.${item.chapterNumber} · Yêu cầu sửa`,
      ),
      subtitle: item.fromUserName
        ? tr('waitingFixBy', { name: item.fromUserName }, `Chờ ${item.fromUserName} sửa`)
        : tr('waitingFix', undefined, 'Chờ người nhận sửa'),
    };
  }

  switch (item.kind) {
    case 'Bible': {
      const title = item.entryName || tr('bibleDefaultTitle', undefined, 'Mục thiết lập');
      const categoryKey = item.category
        ? BIBLE_CATEGORY_KEYS[String(item.category).toLowerCase()]
        : undefined;
      const category = categoryKey
        ? tr(`bibleCategory.${categoryKey}`, undefined, item.category)
        : item.category;
      const subtitle = category
        ? tr('bibleCategorySubtitle', { category }, `Bible · ${category}`)
        : tr('bibleDefaultSubtitle', undefined, 'Bible');
      return { title, subtitle };
    }

    case 'Script': {
      const title =
        item.chapterNumber != null
          ? tr(
              'scriptChapterTitle',
              { chapter: item.chapterNumber },
              `Ch.${item.chapterNumber} · Kịch bản`,
            )
          : tr('scriptDefaultTitle', undefined, 'Kịch bản');
      const subtitle =
        item.chapterTitle || tr('scriptDefaultSubtitle', undefined, 'Chờ duyệt kịch bản');
      return { title, subtitle };
    }

    case 'Pencil': {
      const pageRange = formatPageRange(item.pageNumbers);
      const title = pageRange
        ? tr(
            'gridPageTitle',
            { chapter: item.chapterNumber ?? 0, pages: pageRange },
            `Ch.${item.chapterNumber} · ${pageRange}`,
          )
        : tr(
            'gridStageTitle',
            { chapter: item.chapterNumber ?? 0, stage: stageLabel ?? '' },
            `Ch.${item.chapterNumber} · ${stageLabel ?? ''}`,
          );

      const count = item.pageCount ?? item.pageNumbers?.length ?? 0;
      let subtitle = stageLabel ?? tr('layoutDefaultSubtitle', undefined, 'Bố cục chờ duyệt');
      if (count > 0 && stageLabel) {
        subtitle = tr(
          'layoutStagePagesSubtitle',
          { count, stage: stageLabel },
          `${count} trang phác thảo · ${stageLabel} đang chờ bạn duyệt`,
        );
      } else if (count > 0) {
        subtitle = tr('layoutPagesSubtitle', { count }, `${count} trang phác thảo`);
      }
      return { title, subtitle };
    }

    case 'Page': {
      const pageRange = formatPageRange(item.pageNumbers);
      const title = pageRange
        ? tr(
            'gridPageTitle',
            { chapter: item.chapterNumber ?? 0, pages: pageRange },
            `Ch.${item.chapterNumber} · ${pageRange}`,
          )
        : tr(
            'gridStageTitle',
            { chapter: item.chapterNumber ?? 0, stage: stageLabel ?? '' },
            `Ch.${item.chapterNumber} · ${stageLabel ?? ''}`,
          );

      const count = item.pageCount ?? item.pageNumbers?.length ?? 0;
      let subtitle =
        stageLabel ?? tr('pageDefaultSubtitle', undefined, 'Trang hoàn thiện chờ duyệt');
      if (count > 0 && stageLabel) {
        subtitle = tr(
          'pageStagePagesSubtitle',
          { count, stage: stageLabel },
          `${count} trang · ${stageLabel} đang chờ bạn duyệt`,
        );
      } else if (count > 0) {
        subtitle = tr('pagePagesSubtitle', { count }, `${count} trang chờ duyệt`);
      }
      return { title, subtitle };
    }

    case 'Dispute': {
      const page = item.pageNumbers?.[0];
      const title =
        page != null
          ? tr(
              'disputePageTitle',
              { chapter: item.chapterNumber ?? 0, page },
              `Ch.${item.chapterNumber} · Tr.${page}`,
            )
          : tr(
              'disputeChapterTitle',
              { chapter: item.chapterNumber ?? 0 },
              `Ch.${item.chapterNumber} · Tranh luận`,
            );
      const subtitle =
        item.disputeReason ||
        tr('disputeDefaultSubtitle', undefined, 'Đang có tranh luận cần giải quyết');
      return { title, subtitle };
    }

    case 'Resubmitted': {
      const title = tr(
        'resubmittedTitle',
        { chapter: item.chapterNumber ?? 0 },
        `Ch.${item.chapterNumber} · Nộp lại`,
      );
      const subtitle =
        item.feedbackText ||
        tr('resubmittedDefaultSubtitle', undefined, 'Đã sửa theo yêu cầu, chờ bạn kiểm tra lại');
      return { title, subtitle };
    }

    case 'Translation': {
      const language = item.language ? getLanguageName(item.language, lang) : '';
      const title = tr(
        'translationTitle',
        { chapter: item.chapterNumber ?? 0, lang: language },
        `Ch.${item.chapterNumber} · ${language}`,
      );
      const subtitle = tr('translationDefaultSubtitle', undefined, 'Chờ duyệt bản dịch');
      return { title, subtitle };
    }

    default: {
      return {
        title: item.title || (item.chapterNumber != null ? `Ch.${item.chapterNumber}` : ''),
        subtitle: item.subtitle || stageLabel || '',
      };
    }
  }
}
