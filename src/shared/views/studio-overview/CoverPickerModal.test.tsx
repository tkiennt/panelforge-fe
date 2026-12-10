import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/lib/i18n';
import { CoverPickerModal, UPLOAD_COVER_ID } from './SeriesModals';

const renderModal = (savingCoverId: string | null = null) => {
  const onUploadCover = vi.fn();
  render(
    <I18nProvider>
      <CoverPickerModal
        series={{ id: 's1', title: 'Trang Giấy Trắng' }}
        savingCoverId={savingCoverId}
        onClose={vi.fn()}
        onPickSystemCover={vi.fn()}
        onUploadCover={onUploadCover}
      />
    </I18nProvider>,
  );
  return onUploadCover;
};

describe('CoverPickerModal', () => {
  it('Producer tải ảnh bìa từ máy lên', async () => {
    const onUploadCover = renderModal();
    const file = new File(['img'], 'bia.png', { type: 'image/png' });

    await userEvent.upload(screen.getByTestId('series-cover-upload-input'), file);

    expect(onUploadCover).toHaveBeenCalledWith(file);
  });

  it('khoá nút tải lên khi đang lưu bìa', () => {
    renderModal(UPLOAD_COVER_ID);
    expect(screen.getByRole('button', { name: /Tải ảnh từ máy/ })).toBeDisabled();
  });
});
