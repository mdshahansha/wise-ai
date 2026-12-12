import { Monitor, Moon, Sun } from 'lucide-react';
import { useThemeStore, type Skin, type ThemePreference } from '../theme/themeStore';

const OPTIONS: { value: ThemePreference; label: string; Icon: typeof Sun }[] = [
  { value: 'light', label: 'Light theme', Icon: Sun },
  { value: 'dark', label: 'Dark theme', Icon: Moon },
  { value: 'system', label: 'System theme', Icon: Monitor },
];

export function ThemeSwitcher() {
  const preference = useThemeStore((s) => s.preference);
  const setPreference = useThemeStore((s) => s.setPreference);
  return (
    <div className="segmented" role="radiogroup" aria-label="Theme">
      {OPTIONS.map(({ value, label, Icon }) => (
        <button key={value} role="radio" aria-checked={preference === value} aria-label={label} title={label}
          onClick={() => setPreference(value)}>
          <Icon size={15} />
        </button>
      ))}
    </div>
  );
}

const SKINS: { value: Skin; label: string; hint: string }[] = [
  { value: 'grandline', label: 'Grand Line', hint: 'Straw-hat red and sun gold' },
  { value: 'supernova', label: 'Supernova', hint: 'Violet and cyan on deep space' },
  { value: 'doomsday', label: 'Doomsday', hint: 'Command deck: obsidian, electric blue, cyan' },
];

/** Pick the app's look. Light/dark/system still applies inside each look. */
export function SkinPicker() {
  const skin = useThemeStore((s) => s.skin);
  const setSkin = useThemeStore((s) => s.setSkin);
  return (
    <div className="skin-picker" role="radiogroup" aria-label="Look">
      {SKINS.map((o) => (
        <button key={o.value} role="radio" aria-checked={skin === o.value} className="skin-option" onClick={() => setSkin(o.value)}>
          <span className={`skin-swatch skin-swatch-${o.value}`} aria-hidden />
          <span><span className="skin-name">{o.label}</span><span className="skin-hint">{o.hint}</span></span>
        </button>
      ))}
    </div>
  );
}
