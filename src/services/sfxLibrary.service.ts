import axiosClient from '@/api/axiosClient';
import { API_ENDPOINTS } from '@/api/endpoints';

export type SfxCategory =
  | 'Impact'
  | 'Explosion'
  | 'Motion'
  | 'Mechanical'
  | 'Nature'
  | 'Body'
  | 'Emotion'
  | 'Silence'
  | 'Voice'
  | 'Comedic';

export type SfxSizeLevel = 'S' | 'M' | 'L' | 'XL';
export const SFX_SIZE_LEVELS: readonly SfxSizeLevel[] = ['S', 'M', 'L', 'XL'];

export interface SfxVariantDto {
  id: string;
  language: string;
  text: string;
  reading?: string | null;
  meaning?: string | null;
  isPrimary: boolean;
  fontFamily: string;
  sizeLevel: SfxSizeLevel;
}

export interface SfxEntryDto {
  id: string;
  key: string;
  category: SfxCategory;
  intensity: number;
  usageNote?: string | null;
  isArchived: boolean;
  version: number;
  variants: SfxVariantDto[];
}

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

export const SFX_CATEGORIES: readonly SfxCategory[] = [
  'Impact',
  'Explosion',
  'Motion',
  'Mechanical',
  'Nature',
  'Body',
  'Emotion',
  'Silence',
  'Voice',
  'Comedic',
];

export interface SearchSfxParams {
  q?: string;
  category?: SfxCategory;
  language?: string;
  limit?: number;
  /** Chỉ Admin: kèm mục đã lưu trữ. */
  includeArchived?: boolean;
}

export interface SfxVariantRequest {
  language: string;
  text: string;
  reading?: string | null;
  meaning?: string | null;
  isPrimary: boolean;
  fontFamily: string;
  sizeLevel: SfxSizeLevel;
}

export interface SfxEntryRequest {
  key?: string;
  category: SfxCategory;
  intensity: number;
  usageNote?: string | null;
  variants: SfxVariantRequest[];
  expectedVersion?: number;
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

export const sfxLibraryService = {
  search: async (params: SearchSfxParams): Promise<SfxEntryDto[]> => {
    const { data } = await axiosClient.get<SfxEntryDto[]>(API_ENDPOINTS.SFX_LIBRARY.ENTRIES, {
      params,
    });
    return data;
  },

  create: async (req: SfxEntryRequest): Promise<SfxEntryDto> => {
    const { data } = await axiosClient.post<SfxEntryDto>(API_ENDPOINTS.SFX_LIBRARY.ENTRIES, req);
    return data;
  },

  update: async (id: string, req: SfxEntryRequest): Promise<SfxEntryDto> => {
    const { data } = await axiosClient.put<SfxEntryDto>(API_ENDPOINTS.SFX_LIBRARY.ENTRY(id), req);
    return data;
  },

  setArchived: async (id: string, archived: boolean, expectedVersion: number): Promise<SfxEntryDto> => {
    const { data } = await axiosClient.put<SfxEntryDto>(API_ENDPOINTS.SFX_LIBRARY.ENTRY_ARCHIVED(id), {
      archived,
      expectedVersion,
    });
    return data;
  },

  getFontCatalog: async (): Promise<FontCatalogDto> => {
    const { data } = await axiosClient.get<FontCatalogDto>(API_ENDPOINTS.SFX_LIBRARY.FONTS);
    return data;
  },
};

export const sfxLibraryKeys = {
  all: ['sfx-library'] as const,
  search: (params: SearchSfxParams) => ['sfx-library', 'search', params] as const,
  fonts: ['sfx-library', 'fonts'] as const,
};
