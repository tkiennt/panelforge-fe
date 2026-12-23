import React from 'react';

/** Render văn bản có highlight đoạn trích màu vàng giống Google Docs / mẫu thiết kế */
export function renderQuotedHighlight(
  fullText: string,
  quotedText?: string | null,
): React.ReactNode {
  if (!quotedText || !quotedText.trim() || !fullText.includes(quotedText.trim())) {
    return fullText;
  }
  const needle = quotedText.trim();
  const idx = fullText.indexOf(needle);
  if (idx === -1) return fullText;

  const before = fullText.slice(0, idx);
  const match = fullText.slice(idx, idx + needle.length);
  const after = fullText.slice(idx + needle.length);

  return (
    <>
      {before}
      <mark className='select-text rounded-xs bg-[var(--studio-status-warning-soft)] px-0.5 text-studio-ink'>
        {match}
      </mark>
      {after}
    </>
  );
}
