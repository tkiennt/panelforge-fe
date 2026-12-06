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

describe('TranslationDeskCanvas – chế độ xem SFX (TASK-14.1)', () => {
  const sfxSource = {
    ...source,
    elementId: 'sfx-1',
    elementType: 'SOUND_EFFECT',
    x: 400,
    y: 400,
    zIndex: 2,
    text: 'RẦM',
  };
  const sfxPage = {
    ...page,
    sourceElements: [sfxSource],
    untranslatedSourceElementIds: [],
  } as unknown as TranslationWorkspacePageDto;
  const sfxCell: TranslationCell = {
    key: 'sfx-1',
    order: 1,
    element: {
      ...sfxSource,
      sourceElementId: 'sfx-1',
      text: 'BOOM',
      sourceText: 'RẦM',
      isSourceChanged: false,
      version: 1,
    } as TranslationCell['element'],
    source: sfxSource,
    speakerId: null,
    isSfx: true,
    isVirtual: false,
  };
  const renderMode = (sfxView: 'original' | 'translated' | 'overlay') =>
    render(
      <TranslationDeskCanvas
        page={sfxPage}
        cells={[sfxCell]}
        drafts={{}}
        fits={new Map()}
        zoom={1}
        selectedKey={null}
        hoveredKey={null}
        readOnly
        showSourceText={false}
        sideBySide={false}
        sfxView={sfxView}
        originalLabel='Gốc'
        translationLabel='Dịch'
        onSelect={vi.fn()}
        onCommitBox={vi.fn()}
        onCommitRotation={vi.fn()}
        onCommitTail={vi.fn()}
      />,
    );

  it('Dịch: chỉ có SFX dịch', () => {
    renderMode('translated');
    expect(screen.getByTestId('translation-balloon-sfx-1')).toHaveTextContent('BOOM');
    expect(screen.queryByText('RẦM')).not.toBeInTheDocument();
  });

  it('Gốc: ẩn SFX dịch, hiện SFX gốc rõ', () => {
    renderMode('original');
    expect(screen.queryByTestId('translation-balloon-sfx-1')).not.toBeInTheDocument();
    const original = screen.getByText('RẦM').closest('[style*="opacity"]') as HTMLElement;
    expect(original.style.opacity).toBe('1');
  });

  it('Song song: SFX gốc mờ nằm dưới SFX dịch', () => {
    renderMode('overlay');
    expect(screen.getByTestId('translation-balloon-sfx-1')).toHaveTextContent('BOOM');
    const original = screen.getByText('RẦM').closest('[style*="opacity"]') as HTMLElement;
    expect(original.style.opacity).toBe('0.35');
    expect(original.style.zIndex).toBe('0');
  });
});
