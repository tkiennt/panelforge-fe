import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TranslationDeskCanvas } from './TranslationDeskCanvas';
import type { TranslationCell } from '@/roles/letterer/lib/translationCells';
import type { TranslationWorkspacePageDto } from '@/services/chapter-edition.service';

const source = {
  elementId: 'src-1',
  elementType: 'SPEECH_BALLOON',
  x: 50,
  y: 50,
  width: 200,
  height: 100,
  zIndex: 1,
  rotation: 0,
  text: 'Lời thoại gốc',
};

const page = {
  pageId: 'p-1',
  canEdit: true,
  pageNumber: 1,
  widthPx: 1200,
  heightPx: 1800,
  sourceElements: [source],
  elements: [],
  warnings: [],
  untranslatedSourceElementIds: ['src-1'],
} as unknown as TranslationWorkspacePageDto;

const cell = (text: string): TranslationCell => ({
  key: 'src-1',
  order: 1,
  element: {
    ...source,
    sourceElementId: 'src-1',
    text,
    sourceText: source.text,
    isSourceChanged: false,
    version: 0,
  } as TranslationCell['element'],
  source,
  speakerId: null,
  isSfx: false,
  isVirtual: true,
});

const renderCanvas = (text: string) =>
  render(
    <TranslationDeskCanvas
      page={page}
      cells={[cell(text)]}
      drafts={{}}
      fits={new Map()}
      zoom={1}
      selectedKey={null}
      hoveredKey={null}
      readOnly={false}
      showSourceText={false}
      sideBySide={false}
      originalLabel='Gốc'
      translationLabel='Dịch'
      onSelect={vi.fn()}
      onCommitBox={vi.fn()}
      onCommitRotation={vi.fn()}
      onCommitTail={vi.fn()}
    />,
  );

describe('TranslationDeskCanvas', () => {
  it('bóng chưa dịch hiện chữ gốc thay cho nhãn chưa dịch', () => {
    renderCanvas('');
    const balloon = screen.getByTestId('translation-balloon-src-1');
    expect(balloon).toHaveTextContent('Lời thoại gốc');
  });

  it('bóng đã dịch hiện bản dịch', () => {
    renderCanvas('Finally done!');
    const balloon = screen.getByTestId('translation-balloon-src-1');
    expect(balloon).toHaveTextContent('Finally done!');
    expect(balloon).not.toHaveTextContent('Lời thoại gốc');
  });
});
