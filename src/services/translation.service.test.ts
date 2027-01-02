import { describe, expect, it } from 'vitest';
import * as translationModule from './translation.service';

describe('translationService', () => {
  it('does not expose retired translateText or /translations/translate helpers', () => {
    expect('translateText' in translationModule).toBe(false);
    expect('translateText' in translationModule.translationService).toBe(false);
    expect('isAutoTranslateSupportedPair' in translationModule).toBe(false);
  });
});
