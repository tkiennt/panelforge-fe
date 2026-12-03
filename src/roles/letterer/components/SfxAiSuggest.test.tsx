import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { SfxAiSuggest } from './SfxAiSuggest';
import type { SfxSuggestionDto } from '@/services/chapter-edition.service';

const suggestion: SfxSuggestionDto = {
  provider: 'Gemini',
  isFallbackUsed: false,
  sourceText: 'BỤP',
  reading: 'bup',
  meaning: 'a punch landing',
  options: [
    { text: 'THUD', acceptanceToken: 't1' },
    { text: 'WHAM', acceptanceToken: 't2' },
  ],
  gloss: 'punch',
  library: [{ text: 'THUD', reading: null, meaning: 'dull hit' }],
};

describe('SfxAiSuggest (TASK-14.9)', () => {
  it('chỉ gọi AI khi bấm, không đổi bóng dịch cho tới khi bấm Dùng', async () => {
    const request = vi.fn().mockResolvedValue(suggestion);
    const onUse = vi.fn();
    const onKeep = vi.fn();
    render(<SfxAiSuggest request={request} onUse={onUse} onKeepWithGloss={onKeep} />);
    expect(request).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('sfx-ai-ask'));
    await waitFor(() => expect(screen.getAllByTestId('sfx-ai-option')).toHaveLength(2));
    expect(onUse).not.toHaveBeenCalled();
    expect(screen.getByText(/dull hit/)).toBeInTheDocument();

    fireEvent.click(screen.getAllByTestId('sfx-ai-option')[1]);
    expect(onUse).toHaveBeenCalledWith('WHAM', 't2');

    fireEvent.click(screen.getByTestId('sfx-ai-keep'));
    expect(onKeep).toHaveBeenCalledWith('punch');
  });

  it('báo lỗi khi Series không có provider LLM', async () => {
    const request = vi.fn().mockRejectedValue(new Error('no llm'));
    render(<SfxAiSuggest request={request} onUse={vi.fn()} onKeepWithGloss={vi.fn()} />);
    fireEvent.click(screen.getByTestId('sfx-ai-ask'));
    expect(await screen.findByRole('alert')).toHaveTextContent('no llm');
    expect(screen.queryByTestId('sfx-ai-option')).toBeNull();
  });
});
