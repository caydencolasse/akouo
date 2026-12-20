// Languages Whisper can transcribe (ISO 639-1 codes used by whisper.cpp).
export const SPOKEN_LANGUAGES: { code: string; name: string }[] = [
  { code: 'auto', name: 'Auto-detect' },
  { code: 'af', name: 'Afrikaans' }, { code: 'ar', name: 'العربية (Arabic)' }, { code: 'hy', name: 'Հայերեն (Armenian)' },
  { code: 'az', name: 'Azərbaycan (Azerbaijani)' }, { code: 'be', name: 'Беларуская (Belarusian)' }, { code: 'bs', name: 'Bosanski (Bosnian)' },
  { code: 'bg', name: 'Български (Bulgarian)' }, { code: 'ca', name: 'Català (Catalan)' }, { code: 'zh', name: '中文 (Chinese)' },
  { code: 'hr', name: 'Hrvatski (Croatian)' }, { code: 'cs', name: 'Čeština (Czech)' }, { code: 'da', name: 'Dansk (Danish)' },
  { code: 'nl', name: 'Nederlands (Dutch)' }, { code: 'en', name: 'English' }, { code: 'et', name: 'Eesti (Estonian)' },
  { code: 'fi', name: 'Suomi (Finnish)' }, { code: 'fr', name: 'Français (French)' }, { code: 'gl', name: 'Galego (Galician)' },
  { code: 'de', name: 'Deutsch (German)' }, { code: 'el', name: 'Ελληνικά (Greek)' }, { code: 'he', name: 'עברית (Hebrew)' },
  { code: 'hi', name: 'हिन्दी (Hindi)' }, { code: 'hu', name: 'Magyar (Hungarian)' }, { code: 'is', name: 'Íslenska (Icelandic)' },
  { code: 'id', name: 'Bahasa Indonesia' }, { code: 'it', name: 'Italiano (Italian)' }, { code: 'ja', name: '日本語 (Japanese)' },
  { code: 'kn', name: 'ಕನ್ನಡ (Kannada)' }, { code: 'kk', name: 'Қазақ (Kazakh)' }, { code: 'ko', name: '한국어 (Korean)' },
  { code: 'lv', name: 'Latviešu (Latvian)' }, { code: 'lt', name: 'Lietuvių (Lithuanian)' }, { code: 'mk', name: 'Македонски (Macedonian)' },
  { code: 'ms', name: 'Bahasa Melayu (Malay)' }, { code: 'mr', name: 'मराठी (Marathi)' }, { code: 'mi', name: 'Māori' },
  { code: 'ne', name: 'नेपाली (Nepali)' }, { code: 'no', name: 'Norsk (Norwegian)' }, { code: 'fa', name: 'فارسی (Persian)' },
  { code: 'pl', name: 'Polski (Polish)' }, { code: 'pt', name: 'Português (Portuguese)' }, { code: 'ro', name: 'Română (Romanian)' },
  { code: 'ru', name: 'Русский (Russian)' }, { code: 'sr', name: 'Српски (Serbian)' }, { code: 'sk', name: 'Slovenčina (Slovak)' },
  { code: 'sl', name: 'Slovenščina (Slovenian)' }, { code: 'es', name: 'Español (Spanish)' }, { code: 'sw', name: 'Kiswahili (Swahili)' },
  { code: 'sv', name: 'Svenska (Swedish)' }, { code: 'tl', name: 'Tagalog' }, { code: 'ta', name: 'தமிழ் (Tamil)' },
  { code: 'th', name: 'ไทย (Thai)' }, { code: 'tr', name: 'Türkçe (Turkish)' }, { code: 'uk', name: 'Українська (Ukrainian)' },
  { code: 'ur', name: 'اردو (Urdu)' }, { code: 'vi', name: 'Tiếng Việt (Vietnamese)' }, { code: 'cy', name: 'Cymraeg (Welsh)' }
]

export function languageName(code: string): string {
  return SPOKEN_LANGUAGES.find((l) => l.code === code)?.name ?? code
}

// Languages the app's own interface is translated into.
export const UI_LANGUAGES: { code: string; name: string }[] = [
  { code: 'en', name: 'English' },
  { code: 'es', name: 'Español' },
  { code: 'fr', name: 'Français' },
  { code: 'de', name: 'Deutsch' },
  { code: 'pt', name: 'Português' },
  { code: 'ja', name: '日本語' },
  { code: 'zh', name: '中文' }
]
