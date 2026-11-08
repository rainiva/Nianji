import { DEFAULT_FONT_STYLE, type FontStyle } from '../domain/FontPreferences';
import { fontFamilies } from '../presentation/FontPrefs';

/** Runtime projection only: SettingsService owns persistence; pages observe these two roles. */
@ObservedV2
export class FontSignal {
  @Trace title: string = fontFamilies(DEFAULT_FONT_STYLE).title;
  @Trace name: string = fontFamilies(DEFAULT_FONT_STYLE).name;
}

export const fontSignal: FontSignal = new FontSignal();

/** Shared by startup, committed setting changes and restore (which bypasses individual setters). */
export function applyFontStyle(style: FontStyle): void {
  const families = fontFamilies(style);
  fontSignal.title = families.title;
  fontSignal.name = families.name;
}
