import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SfxInput } from './SfxInput';

vi.mock('@/services/font.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/font.service')>();
  return {
    ...actual,
    fontService: {
      getCatalog: vi.fn().mockResolvedValue({
        fonts: [
          {
            family: 'Bangers',
            forDialogue: false,
            forSfx: true,
            scripts: ['latin'],
            license: 'OFL',
          },
        ],
        sfxSizeFractions: { S: 0.025, M: 0.04, L: 0.06, XL: 0.085 },
        minFontSize: 8,
        maxFontSize: 400,
      }),
    },
  };
});

const renderInput = (props: Partial<React.ComponentProps<typeof SfxInput>> = {}) => {
  const onCommitText = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SfxInput
        value='BÙM'
        language='en'
        fontFamily='Bangers'
        fontSize={48}
        pageHeight={1200}
        onCommitText={onCommitText}
        onChangeStyle={vi.fn()}
        {...props}
      />
    </QueryClientProvider>,
  );
  return { onCommitText, input: screen.getByTestId('sfx-input-text') };
};

describe('SfxInput — SFX chỉ từ kịch bản hoặc chữ gõ tay, không có kho', () => {
  it('ghi chữ gõ tay khi nhấn Enter và không mở danh sách gợi ý', () => {
    const { onCommitText, input } = renderInput();
    fireEvent.change(input, { target: { value: ' RẦM ' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onCommitText).toHaveBeenCalledWith('RẦM');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('khoá chữ khi SFX gắn dòng kịch bản', () => {
    const { input } = renderInput({ textLocked: true });
    expect(input).toBeDisabled();
  });
});
