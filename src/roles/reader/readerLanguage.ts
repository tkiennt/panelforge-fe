const PREFERENCE_KEY = 'preferred_reading_language';

export const ORIGINAL_READER_LANGUAGE = 'vi';

export function readReaderLanguage(): string {
  try {
    return localStorage.getItem(PREFERENCE_KEY)?.trim().toLowerCase() || ORIGINAL_READER_LANGUAGE;
  } catch {
    return ORIGINAL_READER_LANGUAGE;
  }
}

export function saveReaderLanguage(code: string) {
  try {
    localStorage.setItem(PREFERENCE_KEY, code);
  } catch {
    // A URL still carries the requested edition when storage is unavailable.
  }
}
