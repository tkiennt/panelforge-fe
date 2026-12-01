export type BibleCategoryKey = 'char' | 'loc' | 'prop' | 'term' | 'style' | 'plot';

const CATEGORY_BY_ENUM: Record<string, BibleCategoryKey> = {
  character: 'char',
  location: 'loc',
  prop: 'prop',
  terminology: 'term',
  stylerule: 'style',
  plotfact: 'plot',
};

export const toCategoryKey = (category: string | number): BibleCategoryKey =>
  CATEGORY_BY_ENUM[String(category).toLowerCase()] ?? 'term';
