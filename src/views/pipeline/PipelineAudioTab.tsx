/**
 * @module views/pipeline/PipelineAudioTab
 * The Audio tab of Live Progress, laid out as the Story tab is: how much is recorded and what comes
 * next, who reads, and the written scenes. See `docs/STORY_PROGRESS.md`.
 */

import { PipelineAudioHero } from './PipelineAudioHero';
import { PipelineAudioMap } from './PipelineAudioMap';
import { PipelineRows } from './PipelineRows';
import type { PipelineAudioTabProps } from './pipelineTypes';

export function PipelineAudioTab(props: PipelineAudioTabProps) {
    const { castCount, voicedCount, engine } = props.audioProgress;
    return (
        <div className="space-y-4 sm:space-y-6 animate-fade-in">
            <PipelineAudioHero {...props} />
            <PipelineRows
                isPair
                rows={[
                    {
                        id: 'voices',
                        label: 'Voices',
                        detail:
                            castCount > 0
                                ? `${voicedCount} of ${castCount} ${castCount === 1 ? 'character' : 'characters'}`
                                : '',
                        onOpen: () => props.setView('cast')
                    },
                    {
                        id: 'engine',
                        label: 'Voice engine',
                        detail: engine,
                        onOpen: () => {
                            props.setSettingsTab('audio_drama');
                            props.setView('settings');
                        }
                    }
                ]}
            />
            <PipelineAudioMap {...props} />
        </div>
    );
}
