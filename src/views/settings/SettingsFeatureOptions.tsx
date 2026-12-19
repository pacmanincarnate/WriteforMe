/**
 * @module views/settings/SettingsFeatureOptions
 * Optional pipeline safeguards, shown in the Pipeline tab: checks on the Off / Flag / Auto-Fix
 * scale first, then plain switches. They read and write the
 * feature options store directly, so they need no props from the shell.
 */

import React from 'react';
import { ChoiceBar, Switch } from '@/components/common';
import { AUTO_APPROVE_LORE_LABEL, VIEW_LABELS } from '@/config';
import { CHARACTER_LINES_CHOICES, isCharacterLinesMode } from '@/domain/cast';
import { CHECK_MODE_CHOICES, type CheckMode } from '@/domain/checks/checkMode';
import { useFeatureOptionsStore, type FeatureOptions } from '@/stores';

type OptionOfType<T> = {
    [K in keyof FeatureOptions]: FeatureOptions[K] extends T ? K : never;
}[keyof FeatureOptions];

const LOG = VIEW_LABELS.logs;

/** One line per state that does something: what the check does with what it finds. Off needs none. */
const CHECKS: Array<{ key: OptionOfType<CheckMode>; title: string; help: Record<Exclude<CheckMode, 'off'>, string> }> = [
    {
        key: 'secretLeakCheck',
        title: 'Secret Leak Check',
        help: {
            flag: `A secret told before its reveal is noted in the ${LOG}. Adds a call per scene.`,
            fix: 'A secret told before its reveal is rewritten out of the passage. Adds a call per scene.'
        }
    },
    {
        key: 'deadCharacterCheck',
        title: 'Dead Character Check',
        help: {
            flag: `A scene that names someone dead is noted in the ${LOG}. No extra call.`,
            fix: 'A sentence that has a dead character alive is rewritten. Adds a call only when one is named.'
        }
    },
    {
        key: 'phraseHabitWatch',
        title: 'Repeated Phrase Watch',
        help: {
            flag: `Wording used in three or more recent scenes is noted in the ${LOG}. No extra call.`,
            fix: 'The writer is told not to reuse wording from three or more recent scenes. No extra call.'
        }
    }
];

/** `inverted`: the switch shows on when the stored option is off. */
const TOGGLES: Array<{ key: OptionOfType<boolean>; title: string; help: string; inverted?: boolean }> = [
    {
        key: 'reviewNewLore',
        inverted: true,
        title: AUTO_APPROVE_LORE_LABEL,
        help: 'While writing, the model picks up new world facts. With this on, they go straight into the story\u2019s lore. With it off, each one waits on the World page until you approve or dismiss it, and is not used in later scenes while it waits.'
    },
    {
        key: 'bookendsOutline',
        title: 'Bookends Outline',
        help: 'Experimental. Fixes the story\u2019s last scene, inciting incident and midpoint before planning acts and sequences, then plans toward them. Adds five short calls per outline. Takes effect the next time a story is outlined.'
    }
];

export const SettingsFeatureOptions: React.FC = () => {
    const options = useFeatureOptionsStore((s) => s.options);
    const setOption = useFeatureOptionsStore((s) => s.setOption);
    return (
        <>
            {CHECKS.map(({ key, title, help }) => {
                const mode = options[key];
                return (
                    <div key={key} className="p-4 bg-inset border border-edge-strong rounded-xl space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                            <span className="text-xs font-bold text-ink-900 uppercase tracking-wider font-mono">
                                {title}
                            </span>
                            <ChoiceBar
                                name={title}
                                value={mode}
                                options={CHECK_MODE_CHOICES}
                                onChange={(next) => setOption(key, next)}
                            />
                        </div>
                        {mode !== 'off' && <p className="text-xs text-ink-500">{help[mode]}</p>}
                    </div>
                );
            })}
            {TOGGLES.map(({ key, title, help, inverted }) => {
                const on = inverted ? !options[key] : options[key];
                return (
                    <div
                        key={key}
                        className="flex items-center justify-between p-4 bg-inset border border-edge-strong rounded-xl"
                    >
                        <div className="space-y-0.5 pr-4">
                            <span className="text-xs font-bold text-ink-900 uppercase tracking-wider font-mono">
                                {title}
                            </span>
                            <p className="text-xs text-ink-500">{help}</p>
                        </div>
                        <Switch checked={on} onChange={() => setOption(key, !options[key])} name={title} />
                    </div>
                );
            })}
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
