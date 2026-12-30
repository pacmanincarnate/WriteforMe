/**
 * @module views/settings/SettingsAppearanceTab
 * Colours, sizes, the font of the interface and motion (`settingsTab === 'appearance'`). All of
 * them take effect at once and are kept in this browser. See docs/APPEARANCE_SIZE.md.
 */

import { ChoiceBar, SettingGroup, SettingMenu, SettingRow, SettingSlider } from '@/components';
import {
    COLOR_SCHEME_TITLE,
    INTERFACE_FONTS,
    INTERFACE_FONT_LABEL,
    MOTION_LABEL,
    MOTION_OPTIONS,
    READER_TEXT_SIZE,
    READER_TEXT_SIZE_LABEL,
    UI_SCALE,
    UI_SCALE_LABEL,
    cleanInterfaceFont,
    maxUiScaleForWidth
} from '@/config';
import { useSettingsStore } from '@/stores';
import { ColorSchemePicker } from './ColorSchemePicker';

const MOTION_CHOICES = MOTION_OPTIONS.map(({ id, label }) => ({ value: id, label }));

export function SettingsAppearanceTab() {
    const uiScale = useSettingsStore((s) => s.uiScale);
    const setUiScale = useSettingsStore((s) => s.setUiScale);
    const maxUiScale = maxUiScaleForWidth(window.innerWidth);
    const readerSettings = useSettingsStore((s) => s.readerSettings);
    const updateReaderSetting = useSettingsStore((s) => s.updateReaderSetting);
    const interfaceFont = useSettingsStore((s) => s.interfaceFont);
    const setInterfaceFont = useSettingsStore((s) => s.setInterfaceFont);
    const motion = useSettingsStore((s) => s.motion);
    const setMotion = useSettingsStore((s) => s.setMotion);

    return (
        <SettingGroup>
            <SettingRow title={COLOR_SCHEME_TITLE} below={<ColorSchemePicker />} />
            <SettingRow title={UI_SCALE_LABEL}>
                <SettingSlider
                    name={UI_SCALE_LABEL}
                    value={Math.min(uiScale, maxUiScale)}
                    range={{ ...UI_SCALE, max: maxUiScale }}
                    format={(size) => `${size}%`}
                    onChange={setUiScale}
                    applyOnRelease
                />
            </SettingRow>
            <SettingRow title={READER_TEXT_SIZE_LABEL}>
                <SettingSlider
                    name={READER_TEXT_SIZE_LABEL}
                    value={readerSettings.fontSize}
                    range={READER_TEXT_SIZE}
                    format={String}
                    onChange={(size) => updateReaderSetting('fontSize', size)}
                />
            </SettingRow>
            <SettingRow title={INTERFACE_FONT_LABEL}>
                <SettingMenu
                    name={INTERFACE_FONT_LABEL}
                    value={interfaceFont}
                    onChange={(font) => setInterfaceFont(cleanInterfaceFont(font))}
                >
                    {INTERFACE_FONTS.map(({ id, label }) => (
                        <option key={id} value={id}>
                            {label}
                        </option>
                    ))}
                </SettingMenu>
            </SettingRow>
            <SettingRow title={MOTION_LABEL}>
                <ChoiceBar
                    size="sm"
                    name={MOTION_LABEL}
                    value={motion}
                    options={MOTION_CHOICES}
                    onChange={setMotion}
                />
            </SettingRow>
        </SettingGroup>
    );
}
