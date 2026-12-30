/**
 * @module config/settingsTabs
 * The tabs of Settings, in their order. The ids are stored; the labels are what the author reads,
 * here and wherever another page names a tab.
 */

export const SETTINGS_TABS = [
    { id: 'models', label: 'Models' },
    { id: 'pipeline', label: 'Writing' },
    { id: 'prompts', label: 'Prompts' },
    { id: 'pictures', label: 'Pictures' },
    { id: 'audio_drama', label: 'Audio' },
    { id: 'appearance', label: 'Appearance' },
    { id: 'danger', label: 'Data' }
] as const;

export type SettingsTabId = (typeof SETTINGS_TABS)[number]['id'];
