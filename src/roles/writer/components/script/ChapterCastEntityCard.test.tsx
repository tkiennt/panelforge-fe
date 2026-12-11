import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ChapterCastEntityCard } from './ChapterCastEntityCard';
import type { ChapterCastItemDto } from '@/services/chapterCast.service';

const baseEntity: ChapterCastItemDto = {
  bibleEntryId: 'naruto',
  code: 'CHR-01',
  name: 'Naruto',
  category: 'Character',
  isStub: false,
  isCrowd: false,
  source: 'Speaker',
  bibleStatus: 'Approved',
  chosenByWriter: false,
  inheritedFromChapterNumber: 2,
  boundRevision: {
    revisionId: 'r-def',
    versionNumber: 1,
    variantLabel: 'Mặc định',
    status: 'CanonLocked',
    isCanonLocked: true,
  },
  panelRevisions: [],
  mentions: [],
  availableRevisions: [
    {
      revisionId: 'r-def',
      versionNumber: 1,
      variantLabel: 'Mặc định',
      status: 'CanonLocked',
      isCanonLocked: true,
    },
    {
      revisionId: 'r-skip',
      versionNumber: 1,
      variantLabel: 'Timeskip',
      status: 'Draft',
      isCanonLocked: false,
    },
  ],
};

describe('ChapterCastEntityCard', () => {
  it('chương kế thừa hiện đúng bản đang gắn trong ô chọn và ẩn bản nháp cũ dưới bản đã khoá', () => {
    const entity: ChapterCastItemDto = {
      ...baseEntity,
      boundRevision: { ...baseEntity.boundRevision!, revisionId: 'r-v2', versionNumber: 2 },
      availableRevisions: [
        {
          revisionId: 'r-v2',
          versionNumber: 2,
          variantLabel: 'Mặc định',
          status: 'CanonLocked',
          isCanonLocked: true,
        },
        {
          revisionId: 'r-v1',
          versionNumber: 1,
          variantLabel: 'Mặc định',
          status: 'Draft',
          isCanonLocked: false,
        },
        {
          revisionId: 'r-skip',
          versionNumber: 3,
          variantLabel: 'Timeskip',
          status: 'Draft',
          isCanonLocked: false,
        },
      ],
    };
    render(<ChapterCastEntityCard entity={entity} canEdit onChangeRevision={vi.fn()} />);
    expect(screen.getByRole('combobox')).toHaveValue('r-v2');
    expect(screen.queryByRole('option', { name: /v1/ })).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Timeskip/ })).toBeInTheDocument();
  });

  it('hiện nguồn kế thừa từ chương trước', () => {
    render(<ChapterCastEntityCard entity={baseEntity} canEdit={false} />);
    expect(screen.getByText('Kế thừa từ chương 2')).toBeInTheDocument();
    expect(screen.getByText('Đã khoá')).toBeInTheDocument();
    expect(screen.queryByText('+ Thời kỳ mới…')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('hiện trạng thái đầy đủ của từng thời kỳ trong ô chọn', () => {
    render(<ChapterCastEntityCard entity={baseEntity} canEdit onChangeRevision={vi.fn()} />);
    expect(
      screen.getByRole('option', { name: /Timeskip.*Nháp – chờ Artist vẽ/ }),
    ).toBeInTheDocument();
  });

  it('lỗi 409 khi tạo thời kỳ giữ nguyên lựa chọn hiện tại và hiện thông báo server', async () => {
    const error: any = new Error('Tên thời kỳ đã tồn tại.');
    error.status = 409;
    const onCreateEra = vi.fn().mockRejectedValue(error);
    const onChange = vi.fn();
    render(
      <ChapterCastEntityCard
        entity={baseEntity}
        canEdit
        onChangeRevision={onChange}
        onCreateEra={onCreateEra}
      />,
    );

    const select = screen.getByRole('combobox');
    expect(select).toHaveValue('r-def');
    fireEvent.change(select, { target: { value: '__new-era__' } });
    fireEvent.change(screen.getByLabelText(/Tên thời kỳ/), { target: { value: '  Timeskip  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));

    expect(onCreateEra).toHaveBeenCalledWith('naruto', { stageName: 'Timeskip' });
    expect(await screen.findByText('Tên thời kỳ đã tồn tại.')).toBeInTheDocument();
    expect(select).toHaveValue('r-def');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('Writer đổi bản chương (kể cả bản chưa khoá) và thấy chương sau kế thừa cùng cảnh báo', async () => {
    const onChange = vi.fn().mockResolvedValue({
      chapterId: 'c3',
      bibleEntryId: 'naruto',
      boundRevisionId: 'r-skip',
      chosenByWriter: true,
      affectedChapterNumbers: [4, 5],
      warnings: ['Chương 6 đã đóng băng kịch bản với bản khác.'],
    });
    render(<ChapterCastEntityCard entity={baseEntity} canEdit onChangeRevision={onChange} />);

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'r-skip' } });

    expect(onChange).toHaveBeenCalledWith('naruto', 'r-skip');
    await waitFor(() =>
      expect(screen.getByText('Các chương phía sau sẽ kế thừa: Ch. 4, 5')).toBeInTheDocument(),
    );
    expect(screen.getByText('Chương 6 đã đóng băng kịch bản với bản khác.')).toBeInTheDocument();
  });

  it('Writer bấm "Về bản kế thừa" để bỏ lựa chọn', () => {
    const onChange = vi.fn().mockResolvedValue(null);
    render(
      <ChapterCastEntityCard
        entity={{
          ...baseEntity,
          chosenByWriter: true,
          inheritedFromChapterNumber: null,
          boundRevision: {
            ...baseEntity.boundRevision!,
            revisionId: 'r-skip',
            variantLabel: 'Timeskip',
          },
        }}
        canEdit
        onChangeRevision={onChange}
      />,
    );
    expect(screen.getByText('Writer chọn')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Về bản kế thừa/ }));
    expect(onChange).toHaveBeenCalledWith('naruto', null);
  });

  describe('Q23 điểm 6: xem trước trước khi đổi bản', () => {
    const preview = {
      chapterId: 'c3',
      bibleEntryId: 'naruto',
      boundRevisionId: 'r-skip',
      chosenByWriter: true,
      affectedChapterNumbers: [4, 5],
      warnings: ['Chương 6 đã đóng băng kịch bản với bản khác.'],
    };

    it('chọn bản chỉ xem trước, xác nhận mới gọi lệnh đổi', async () => {
      const onPreview = vi.fn().mockResolvedValue(preview);
      const onChange = vi.fn().mockResolvedValue(preview);
      render(
        <ChapterCastEntityCard
          entity={baseEntity}
          canEdit
          onChangeRevision={onChange}
          onPreviewRevision={onPreview}
        />,
      );

      fireEvent.change(screen.getByRole('combobox'), { target: { value: 'r-skip' } });

      expect(onPreview).toHaveBeenCalledWith('naruto', 'r-skip');
      const box = await screen.findByTestId('chapter-cast-revision-preview');
      expect(box).toHaveTextContent('Các chương phía sau sẽ kế thừa: Ch. 4, 5');
      expect(box).toHaveTextContent('Chương 6 đã đóng băng kịch bản với bản khác.');
      expect(box).toHaveTextContent('Cảnh báo không chặn việc đổi bản.');
      expect(onChange).not.toHaveBeenCalled();

      // Cảnh báo không chặn: nút xác nhận vẫn bấm được
      fireEvent.click(screen.getByRole('button', { name: 'Xác nhận đổi bản' }));
      expect(onChange).toHaveBeenCalledWith('naruto', 'r-skip');
      await waitFor(() =>
        expect(screen.queryByTestId('chapter-cast-revision-preview')).not.toBeInTheDocument(),
      );
    });

    it('huỷ ở bước xem trước thì không đổi gì', async () => {
      const onPreview = vi.fn().mockResolvedValue(preview);
      const onChange = vi.fn();
      render(
        <ChapterCastEntityCard
          entity={baseEntity}
          canEdit
          onChangeRevision={onChange}
          onPreviewRevision={onPreview}
        />,
      );

      fireEvent.change(screen.getByRole('combobox'), { target: { value: 'r-skip' } });
      await screen.findByTestId('chapter-cast-revision-preview');
      fireEvent.click(screen.getByRole('button', { name: 'Huỷ' }));

      expect(screen.queryByTestId('chapter-cast-revision-preview')).not.toBeInTheDocument();
      expect(onChange).not.toHaveBeenCalled();
    });

    it('về bản kế thừa cũng xem trước, báo khi không chương nào bị ảnh hưởng', async () => {
      const onPreview = vi.fn().mockResolvedValue({
        ...preview,
        chosenByWriter: false,
        affectedChapterNumbers: [],
        warnings: [],
      });
      const onChange = vi.fn().mockResolvedValue(null);
      render(
        <ChapterCastEntityCard
          entity={{ ...baseEntity, chosenByWriter: true, inheritedFromChapterNumber: null }}
          canEdit
          onChangeRevision={onChange}
          onPreviewRevision={onPreview}
        />,
      );

      fireEvent.click(screen.getByRole('button', { name: /Về bản kế thừa/ }));

      expect(onPreview).toHaveBeenCalledWith('naruto', null);
      expect(await screen.findByTestId('chapter-cast-revision-preview')).toHaveTextContent(
        'Không chương nào khác bị ảnh hưởng.',
      );
      fireEvent.click(screen.getByRole('button', { name: 'Xác nhận đổi bản' }));
      expect(onChange).toHaveBeenCalledWith('naruto', null);
    });
  });
});
