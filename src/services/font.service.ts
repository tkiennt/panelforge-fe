import axiosClient from '@/api/axiosClient';
import { API_ENDPOINTS } from '@/api/endpoints';

export type SfxSizeLevel = 'S' | 'M' | 'L' | 'XL';
export const SFX_SIZE_LEVELS: readonly SfxSizeLevel[] = ['S', 'M', 'L', 'XL'];

export interface FontCatalogItemDto {
  family: string;
  forDialogue: boolean;
  forSfx: boolean;
  scripts: string[];
  license: string;
}

export interface FontCatalogDto {
  fonts: FontCatalogItemDto[];
  sfxSizeFractions: Record<SfxSizeLevel, number>;
  minFontSize: number;
  maxFontSize: number;
}

/** Hệ chữ cần có để viết một ngôn ngữ, khớp `FontCatalog.ScriptOf` ở BE. */
export const scriptOfLanguage = (language: string) =>
  language === 'vi' ? 'vietnamese' : language === 'ja' ? 'japanese' : 'latin';

/** Quy bậc cỡ SFX ra px theo chiều cao trang, kẹp như `SfxSizeLevels.ToPixels` ở BE. */
export const sfxSizeToPx = (catalog: FontCatalogDto, level: SfxSizeLevel, pageHeightPx: number) =>
  Math.min(
    catalog.maxFontSize,
    Math.max(catalog.minFontSize, Math.round(pageHeightPx * catalog.sfxSizeFractions[level])),
  );

export const fontService = {
  getCatalog: async (): Promise<FontCatalogDto> => {
    const { data } = await axiosClient.get<FontCatalogDto>(API_ENDPOINTS.FONTS);
    return data;
  },
};

export const fontKeys = {
  catalog: ['fonts', 'catalog'] as const,
};
