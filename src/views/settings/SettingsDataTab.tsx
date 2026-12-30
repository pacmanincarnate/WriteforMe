/**
 * @module views/settings/SettingsDataTab
 * A backup of the open story, and what throws work away (`settingsTab === 'danger'`).
 */

import { SettingGroup, SettingRow, StoryResetDropdown } from '@/components';
import { VIEW_LABELS } from '@/config';
import { hasStoryStarted } from '@/domain/lifecycle';
import type { SettingsDangerTabProps } from './settingsTypes';

const BUTTON =
    'min-h-11 md:min-h-[2.25rem] px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer';

export function SettingsDataTab(props: SettingsDangerTabProps) {
    const { story, availableSceneAudioMap, loading, handleExport, handleResetStoryStage, handleDeleteStory } =
        props;
    return (
        <div className="space-y-8 animate-fade-in">
            {hasStoryStarted(story) && (
                <SettingGroup title={story.title || 'Untitled Story'}>
                    <SettingRow
                        title="Backup file"
                        help={`The whole story without its pictures and audio. Import on the ${VIEW_LABELS.library} opens it again.`}
                    >
                        <button
                            type="button"
                            onClick={handleExport}
                            className={`${BUTTON} bg-surface hover:bg-lift border border-edge-strong text-ink-800`}
                        >
                            Export
                        </button>
                    </SettingRow>
                    <div className="py-3">
                        <StoryResetDropdown
                            story={story}
                            onResetStage={handleResetStoryStage}
                            availableSceneAudioMap={availableSceneAudioMap}
                            disabled={loading}
                            align="left"
                        />
                    </div>
                </SettingGroup>
            )}
            <SettingGroup>
                <div className="py-3">
                    <button
                        type="button"
                        onClick={() => void handleDeleteStory()}
                        className={`${BUTTON} -ml-3 text-blush-700 hover:bg-blush-tint`}
                    >
                        Delete all stories
                    </button>
                </div>
            </SettingGroup>
        </div>
    );
}
