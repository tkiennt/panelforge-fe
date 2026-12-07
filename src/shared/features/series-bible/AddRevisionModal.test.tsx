import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { AddRevisionModal } from './AddRevisionModal';
import { groupRevisionsIntoVariants } from './revisionVariants';

const entity = {
  id: 'entry-1',
  name: 'AKIRA',
  code: 'CHR_AKIRA',
  category: 'Character',
  description: 'Kiếm sĩ áo choàng xanh',
  subtitle: '',
  attributes: {},
  gallery: [],
} as any;

const revision = (stageName: string | null) =>
  ({
    id: `rev-${stageName ?? 'default'}`,
    bibleEntryId: 'entry-1',
    versionNumber: 1,
    stageName,
    variantLabel: stageName ?? '',
    reviewStatus: 'Draft',
    snapshotJson: '{}',
    events: [],
  }) as any;

const renderArtistSubmit = (stageName: string | null) => {
  const onConfirmArtistSubmit = vi.fn();
  const existingVariants = groupRevisionsIntoVariants([revision(stageName)]);
  render(
    <AddRevisionModal
      isOpen
      revisionTarget={entity}
      supersedeTarget={null}
      existingVariants={existingVariants}
      isArtistConceptSubmit
      isArtistResubmit={false}
      isArtist
      isProducer={false}
      revisionReworkFeedback={null}
      initialVariantLabel={existingVariants[0].variantLabel}
      initialName='AKIRA'
      initialSubtitle=''
      initialSummary='Nộp bản vẽ Concept Art'
      initialDescription='Kiếm sĩ áo choàng xanh'
      initialReferenceImageUrl='/api/series/s-1/bible/assets/abc'
      expectedVersionNumber={1}
      savingRevision={false}
      uploadingRevImage={false}
      onUploadImage={vi.fn()}
      onClose={vi.fn()}
      onSubmit={vi.fn()}
      onConfirmArtistSubmit={onConfirmArtistSubmit}
    />,
  );
  fireEvent.click(screen.getByTestId('save-revision-submit-btn'));
  return onConfirmArtistSubmit;
};

describe('AddRevisionModal – biến thể có sẵn (BIB-02, Q23)', () => {
  it('biến thể mặc định (stageName null) gửi variantLabel rỗng, không gửi nhãn đã dịch', () => {
    const onConfirm = renderArtistSubmit(null);

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm.mock.calls[0][0].variantLabel).toBe('');
  });

  it('biến thể có tên gửi đúng stageName gốc', () => {
    const onConfirm = renderArtistSubmit('Lúc nhỏ');

    expect(onConfirm.mock.calls[0][0].variantLabel).toBe('Lúc nhỏ');
  });
});

describe('AddRevisionModal – tạo biến thể mới', () => {
  it('dùng bố cục ngang và kế thừa đầy đủ dữ liệu nhân vật hiện tại', () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const currentCharacter = {
      ...entity,
      detailsJson: '{}',
      attributes: {
        age: '20',
        artistNotes: '- Chiều cao: 170 cm\n- Màu mắt: xanh',
      },
    } as any;

    render(
      <AddRevisionModal
        isOpen
        revisionTarget={currentCharacter}
        supersedeTarget={null}
        existingVariants={[]}
        isNewVariantInitial
        isArtistConceptSubmit={false}
        isArtistResubmit={false}
        isArtist={false}
        isProducer={false}
        revisionReworkFeedback={null}
        initialVariantLabel=''
        initialName='AKIRA'
        initialSubtitle=''
        initialSummary='Tạo biến thể thiết kế mới'
        initialDescription=''
        initialReferenceImageUrl='/api/series/s-1/bible/assets/reference'
        expectedVersionNumber={2}
        savingRevision={false}
        uploadingRevImage={false}
        onUploadImage={vi.fn()}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />,
    );

    expect(screen.getByTestId('revision-form-layout')).toHaveClass('lg:grid-cols-12');
    expect(screen.getByTestId('revision-name-readonly')).toHaveTextContent('AKIRA');
    expect(screen.queryByTestId('revision-age-input')).not.toBeInTheDocument();
    expect(screen.getByTestId('legacy-variant-age')).toHaveTextContent(
      'Tuổi đã ghi trước đây: 20 — hãy chuyển vào ghi chú',
    );
    expect(screen.getByTestId('spec-fields-editor').querySelector('textarea')).toHaveValue(
      '- Chiều cao: 170 cm\n- Màu mắt: xanh',
    );
    fireEvent.change(screen.getByTestId('revision-variant-label-input'), {
      target: { value: 'Trưởng thành' },
    });
    fireEvent.click(screen.getByTestId('save-revision-submit-btn'));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    const payload = onSubmit.mock.calls[0][0];
    expect(payload).toMatchObject({
      name: 'AKIRA',
      variantLabel: 'Trưởng thành',
      stageName: 'Trưởng thành',
      isNewVariant: true,
      referenceImageUrl: '/api/series/s-1/bible/assets/reference',
      age: '20',
    });
    expect(JSON.parse(payload.detailsJson)).toMatchObject({
      age: '20',
      artistNotes: '- Chiều cao: 170 cm\n- Màu mắt: xanh',
    });
  });
});

describe('AddRevisionModal – Artist chỉ đọc trường nội dung của Writer (TASK-41.7)', () => {
  it('hiển thị Name, Age và ArtistNotes ở dạng chỉ đọc và không cho Artist sửa khi nộp concept', () => {
    const onConfirm = vi.fn();
    const currentCharacter = {
      ...entity,
      detailsJson: '{}',
      attributes: {
        age: '12',
        artistNotes: 'Goku lúc nhỏ, mặc võ phục xanh',
      },
    } as any;

    render(
      <AddRevisionModal
        isOpen
        revisionTarget={currentCharacter}
        supersedeTarget={null}
        existingVariants={groupRevisionsIntoVariants([revision('Thiếu niên')])}
        isArtistConceptSubmit={false}
        isArtistResubmit={false}
        isArtist
        isProducer={false}
        revisionReworkFeedback={null}
        initialVariantLabel='Thiếu niên'
        initialName='GOKU'
        initialSubtitle=''
        initialSummary='Nộp concept Goku thiếu niên'
        initialDescription='Goku lúc nhỏ, mặc võ phục xanh'
        initialReferenceImageUrl='/api/series/s-1/bible/assets/goku-kid'
        expectedVersionNumber={1}
        savingRevision={false}
        uploadingRevImage={false}
        onUploadImage={vi.fn()}
        onClose={vi.fn()}
        onSubmit={onConfirm}
      />,
    );

    expect(screen.getByTestId('artist-writer-content-readonly')).toBeInTheDocument();
    expect(screen.getByTestId('revision-name-readonly')).toHaveTextContent('AKIRA');
    expect(screen.getByTestId('legacy-variant-age')).toHaveTextContent('12');
    expect(screen.getByTestId('artist-writer-notes-readonly')).toHaveTextContent(
      'Goku lúc nhỏ, mặc võ phục xanh',
    );
    expect(screen.queryByTestId('revision-name-input')).not.toBeInTheDocument();
    expect(screen.queryByTestId('spec-fields-editor')).not.toBeInTheDocument();
    expect(screen.queryByTestId('switch-to-new-variant')).not.toBeInTheDocument();

    fireEvent.change(screen.getByTestId('revision-summary-input'), {
      target: { value: 'Đã vẽ xong turnaround' },
    });
    fireEvent.click(screen.getByTestId('save-revision-submit-btn'));

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm.mock.calls[0][0]).toMatchObject({
      name: 'AKIRA',
      summary: 'Đã vẽ xong turnaround',
      age: '12',
    });
  });
});
