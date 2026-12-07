import { useQuery } from '@tanstack/react-query';
import axiosClient from '@/api/axiosClient';
import { API_ENDPOINTS } from '@/api/endpoints';

/** Một ngôn ngữ nội dung trong danh mục BE (`GET /api/languages`, TASK-56.1). */
export interface ContentLanguageDto {
  code: string;
  nativeName: string;
  nameVi: string;
  nameEn: string;
  /** Ngôn ngữ gốc của mọi Series (Q48c: luôn `vi`). */
  isOriginal: boolean;
}

export const languageService = {
  getContentLanguages: async (): Promise<ContentLanguageDto[]> => {
    const { data } = await axiosClient.get<ContentLanguageDto[]>(API_ENDPOINTS.LANGUAGES);
    return data;
  },
};

/** Danh mục ngôn ngữ nội dung; không đổi trong phiên nên nạp một lần. */
export const useContentLanguages = () =>
  useQuery({
    queryKey: ['content-languages'],
    queryFn: languageService.getContentLanguages,
    staleTime: Infinity,
  });

/** Tên ngôn ngữ theo giao diện, kèm mã (vd. "Tiếng Nhật (JA)"). */
export const contentLanguageLabel = (language: ContentLanguageDto, uiLang: string) =>
  `${uiLang === 'en' ? language.nameEn : language.nameVi} (${language.code.toUpperCase()})`;
