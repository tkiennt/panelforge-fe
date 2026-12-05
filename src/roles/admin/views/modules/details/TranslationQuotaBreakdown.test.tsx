import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TranslationQuotaBreakdown } from './TranslationQuotaBreakdown';

describe('TranslationQuotaBreakdown', () => {
  it('displays usage by provider and the shared token balance once', () => {
    render(
      <TranslationQuotaBreakdown
        resources={{
          translationProviderUsage: [
            { provider: 'Azure', meter: 'TranslationCharacters', used: 20, reserved: 3 },
            { provider: 'Gemini', meter: 'TranslationTokens', used: 9, reserved: 0 },
            { provider: 'OpenAI', meter: 'TranslationTokens', used: 0, reserved: 8 },
          ],
          translationTokens: { used: 9, reserved: 8, quota: 25, remaining: 8, exhausted: false },
        }}
      />,
    );

    const providerRow = (name: string) => within(screen.getByText(name).parentElement!);
    expect(
      providerRow('Azure Translator').getByText('Đã dùng 20 ký tự · Đang giữ 3 ký tự'),
    ).toBeInTheDocument();
    expect(
      providerRow('Google Gemini').getByText('Đã dùng 9 token · Đang giữ 0 token'),
    ).toBeInTheDocument();
    expect(
      providerRow('OpenAI').getByText('Đã dùng 0 token · Đang giữ 8 token'),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Còn 8 token / 25 token')).toHaveLength(1);
  });

  it('shows zero usage for known units and leaves the OpenAI unit undetermined', () => {
    render(<TranslationQuotaBreakdown resources={{ translationProviderUsage: [] }} />);

    expect(screen.getByText('Đã dùng 0 ký tự · Đang giữ 0 ký tự')).toBeInTheDocument();
    expect(screen.getByText('Đã dùng 0 token · Đang giữ 0 token')).toBeInTheDocument();
    expect(screen.getByText('Chưa xác định đơn vị')).toBeInTheDocument();
    expect(screen.getAllByText('Không giới hạn')).toHaveLength(2);
  });
});
