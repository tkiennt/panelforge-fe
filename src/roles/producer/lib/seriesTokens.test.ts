import { describe, it, expect } from 'vitest';
import { getSeriesToken, SERIES_COLOR_TOKENS } from './seriesTokens';

describe('getSeriesToken', () => {
  it('assigns color tokens stably according to ordered series ids', () => {
    const ids = ['s-1', 's-2', 's-3', 's-4', 's-5', 's-6', 's-7', 's-8'];

    expect(getSeriesToken('s-1', ids)).toEqual(SERIES_COLOR_TOKENS[0]);
    expect(getSeriesToken('s-2', ids)).toEqual(SERIES_COLOR_TOKENS[1]);
    expect(getSeriesToken('s-8', ids)).toEqual(SERIES_COLOR_TOKENS[7]);
  });

  it('wraps around tokens when there are more than 8 series in studio', () => {
    const ids = ['s-1', 's-2', 's-3', 's-4', 's-5', 's-6', 's-7', 's-8', 's-9', 's-10'];

    expect(getSeriesToken('s-9', ids)).toEqual(SERIES_COLOR_TOKENS[0]);
    expect(getSeriesToken('s-10', ids)).toEqual(SERIES_COLOR_TOKENS[1]);
  });

  it('falls back to stable hash when orderedIds is not provided or series not in list', () => {
    const token1 = getSeriesToken('standalone-series');
    const token2 = getSeriesToken('standalone-series');
    expect(token1).toEqual(token2);

    const tokenFromEmpty = getSeriesToken('', []);
    expect(tokenFromEmpty).toEqual(SERIES_COLOR_TOKENS[0]);
  });
});
