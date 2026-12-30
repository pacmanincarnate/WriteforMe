/**
 * @module views/settings/SettingsView
 * Settings (`view === 'settings'`): one tab at a time, named in `config/settingsTabs`.
 */

import React from 'react';
import { SETTINGS_TABS, VIEW_LABELS, type SettingsTabId } from '@/config';
import { Cpu, Database, Feather, FileText, Headphones, Image, Paintbrush } from '@/components';
import { SettingsAppearanceTab } from './SettingsAppearanceTab';
import { SettingsAudioTab } from './SettingsAudioTab';
import { SettingsDataTab } from './SettingsDataTab';
import { SettingsModelsTab } from './SettingsModelsTab';
import { SettingsPicturesTab } from './SettingsPicturesTab';
import { SettingsPipelineTab } from './SettingsPipelineTab';
import { SettingsPromptsTab } from './SettingsPromptsTab';
import type { SettingsViewProps } from './settingsTypes';

const TAB_ICONS: Record<SettingsTabId, typeof Cpu> = {
    models: Cpu,
    pipeline: Feather,
    prompts: FileText,
    pictures: Image,
    audio_drama: Headphones,
    appearance: Paintbrush,
    danger: Database
};

export const SettingsView: React.FC<SettingsViewProps> = (props) => {
    const { view, settingsTab, setSettingsTab } = props;

    if (view !== 'settings') {
        return null;
    }

    return (
        <div className="max-w-4xl mx-auto py-8 animate-fade-in pb-24">
            <h2 className="text-2xl font-bold font-serif text-ink-900 tracking-tight mb-6">
                {VIEW_LABELS.settings}
            </h2>

            <nav
                aria-label={VIEW_LABELS.settings}
                className="grid grid-cols-[repeat(4,auto)] sm:grid-cols-4 lg:grid-cols-7 gap-1 sm:gap-1.5 p-1.5 bg-mist-100 border border-edge-strong rounded-2xl mb-6 shadow-2xs"
            >
                {SETTINGS_TABS.map(({ id, label }) => {
                    const TabIcon = TAB_ICONS[id];
                    return (
                        <button
                            key={id}
                            type="button"
                            onClick={() => setSettingsTab(id)}
                            aria-current={settingsTab === id ? 'page' : undefined}
                            className={`min-w-0 whitespace-nowrap min-h-11 md:min-h-[2.375rem] py-2 px-1 sm:px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                                settingsTab === id
                                    ? 'bg-btn text-btn-ink shadow-2xs'
                                    : 'text-ink-600 hover:text-ink-900 hover:bg-mist-200/60'
                            }`}
                        >
                            <TabIcon size={14} aria-hidden="true" className="max-sm:hidden" />
                            {label}
                        </button>
                    );
                })}
            </nav>

            {settingsTab === 'models' && <SettingsModelsTab {...props} />}
            {settingsTab === 'pipeline' && <SettingsPipelineTab {...props} />}
            {settingsTab === 'prompts' && <SettingsPromptsTab />}
            {settingsTab === 'pictures' && <SettingsPicturesTab {...props} />}
            {settingsTab === 'audio_drama' && <SettingsAudioTab {...props} />}
            {settingsTab === 'appearance' && <SettingsAppearanceTab />}
            {settingsTab === 'danger' && <SettingsDataTab {...props} />}
        </div>
    );
};
