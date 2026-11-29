/**
 * @module views/settings/SettingsFeatureOptions
 * Switches for optional pipeline safeguards, shown in the Pipeline tab. They read and write the
 * feature options store directly, so they need no props from the shell.
 */

import React from 'react';
import { CHARACTER_LINES_CHOICES, isCharacterLinesMode } from '@/domain/cast';
import { useFeatureOptionsStore, type FeatureOptions } from '@/stores';

type BooleanOption = { [K in keyof FeatureOptions]: FeatureOptions[K] extends boolean ? K : never }[keyof FeatureOptions];

const TOGGLES: Array<{ key: BooleanOption; title: string; help: string }> = [
    {
        key: 'secretLeakCheck',
        title: 'Secret Leak Check',
        help: 'After a scene is written, one extra call reads it for a secret told before its planned reveal, and rewrites only the passages that give it away. Runs only while the story has unrevealed secrets. Adds a call per scene.'
    },
    {
        key: 'phraseHabitWatch',
        title: 'Repeated Phrase Watch',
        help: 'Before a scene is written, the last six scenes are read in code for wording used in three or more of them, and the writer is told not to use it again. No extra model call.'
    },
    {
        key: 'deadCharacterCheck',
        title: 'Dead Character Check',
        help: 'After a scene is written, it is read in code for the name of anyone the story holds dead. Only if one is named, and the scene\u2019s plan did not ask for them, one extra call checks the paragraphs that name them and rewrites any sentence that has them alive. A scene that names no one dead costs nothing.'
    },
    {
        key: 'reviewNewLore',
        title: 'Review New Lore',
        help: 'While writing, the model picks up new world facts and adds them to the story\u2019s lore by itself. With this on, each new fact waits on the Lore page until you approve or dismiss it. A fact that is waiting is not used in later scenes.'
    },
    {
        key: 'promptCacheMarks',
        title: 'Prompt Cache Marks',
        help: 'For Claude models (directly or through OpenRouter): marks where the repeated start of the scene-writing prompt ends, so the writer\u2019s later turns and rewrites of the same scene read it from cache at about a tenth of the price. A scene written in a single turn and never rewritten pays about a quarter more for that part instead. Other services cache by themselves and ignore this.'
    }
];

export const SettingsFeatureOptions: React.FC = () => {
    const options = useFeatureOptionsStore((s) => s.options);
    const setOption = useFeatureOptionsStore((s) => s.setOption);
    return (
        <>
            {TOGGLES.map(({ key, title, help }) => (
                <div key={key} className="flex items-center justify-between p-4 bg-inset border border-edge-strong rounded-xl">
                    <div className="space-y-0.5 pr-4">
                        <span className="text-xs font-bold text-ink-900 uppercase tracking-wider font-mono">{title}</span>
                        <p className="text-xs text-ink-500">{help}</p>
                    </div>
                    <button
                        type="button"
                        onClick={() => setOption(key, !options[key])}
                        className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors ${
                            options[key] ? 'bg-btn' : 'bg-mist-300'
                        }`}
                        role="switch"
                        aria-checked={options[key]}
                        aria-label={`Toggle ${title}`}
                    >
                        <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-surface transition-transform shadow-sm ${
                                options[key] ? 'translate-x-6' : 'translate-x-1'
                            }`}
                        />
                    </button>
                </div>
            ))}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-4 bg-inset border border-edge-strong rounded-xl">
                <div className="space-y-0.5 pr-4 min-w-0">
                    <span className="text-xs font-bold text-ink-900 uppercase tracking-wider font-mono">
                        Characters Write Their Own Lines
                    </span>
                    <p className="text-xs text-ink-500">
                        Before a scene is written, each main character in it (up to four) is asked, as themselves and
                        knowing only what they know, what they want and what they would say. The writer is given those
                        lines to work in. Adds one call per character per scene, so it costs more and takes longer.
                    </p>
                </div>
                <select
                    value={options.characterLines}
                    onChange={(e) => {
                        if (isCharacterLinesMode(e.target.value)) setOption('characterLines', e.target.value);
                    }}
                    aria-label="Characters write their own lines"
                    className="self-start lg:self-auto w-auto max-w-full lg:max-w-xs shrink-0 px-2.5 py-1.5 rounded-lg border border-edge-strong bg-surface text-xs text-ink-900 outline-none"
                >
                    {CHARACTER_LINES_CHOICES.map((choice) => (
                        <option key={choice.value} value={choice.value}>
                            {choice.label}
                        </option>
                    ))}
                </select>
            </div>
        </>
    );
};
