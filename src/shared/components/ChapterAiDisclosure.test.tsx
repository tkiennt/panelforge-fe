import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { I18nProvider, translate } from '@/lib/i18n';
import { ChapterAiDisclosure, formatChapterAiDisclosure } from './ChapterAiDisclosure';

describe('ChapterAiDisclosure', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  const tVi = (key: string, params?: Record<string, string | number>) =>
    translate(key, params, 'vi');
  const tEn = (key: string, params?: Record<string, string | number>) =>
    translate(key, params, 'en');

  it('giữ đúng thứ tự Backend trả, dịch slug pencil/ink/color và dùng name cho slug lạ', () => {
    expect(
      formatChapterAiDisclosure(
        {
          aiStages: [
            { slug: 'color', name: 'Coloring' },
            { slug: 'pencil', name: 'Sketch' },
            { slug: 'custom-bg', name: 'Hậu cảnh 3D' },
          ],
          translationAiAssisted: false,
        },
        tVi,
      ),
    ).toBe('Có AI hỗ trợ: Tô màu, Phác thảo, Hậu cảnh 3D');

    expect(
      formatChapterAiDisclosure(
        {
          aiStages: [
            { slug: 'ink', name: 'Inking' },
            { slug: 'custom-bg', name: '3D Background' },
          ],
          translationAiAssisted: true,
        },
        tEn,
      ),
    ).toBe('AI-assisted: Ink, 3D Background · AI-assisted translation');
  });

  it('ẩn nhãn khi aiStages rỗng hoặc null và translationAiAssisted false hoặc null', () => {
    expect(
      formatChapterAiDisclosure({ aiStages: [], translationAiAssisted: false }, tVi),
    ).toBeNull();
    expect(
      formatChapterAiDisclosure({ aiStages: null, translationAiAssisted: null }, tVi),
    ).toBeNull();
    expect(
      formatChapterAiDisclosure({ aiStages: [], translationAiAssisted: null }, tVi),
    ).toBeNull();
    expect(formatChapterAiDisclosure(null, tVi)).toBeNull();
  });

  it('render đúng ở variant reader và modal, chuyển sang tiếng Anh theo I18nProvider', () => {
    const { container, rerender } = render(
      <ChapterAiDisclosure chapter={{ aiStages: [], translationAiAssisted: null }} />,
    );
    expect(container.firstChild).toBeNull();

    localStorage.setItem('panelforge_lang', 'en');
    rerender(
      <I18nProvider>
        <ChapterAiDisclosure
          variant='modal'
          chapter={{
            aiStages: [
              { slug: 'pencil', name: 'Phác thảo' },
              { slug: 'ink', name: 'Đi nét' },
            ],
            translationAiAssisted: true,
          }}
        />
      </I18nProvider>,
    );
    expect(screen.getByTestId('reader-ai-disclosure')).toHaveTextContent(
      'AI-assisted: Pencil, Ink · AI-assisted translation',
    );
  });
});
