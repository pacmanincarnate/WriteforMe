/**
 * @module views/settings/SettingsReasoning
 * How much each pipeline step may think before it answers, in Model Options under the primary
 * model. Off sends no thinking budget for that step.
 */

import React from 'react';
import type { SettingsReasoningProps } from './types';

const LEVELS = [
    { value: 0, label: 'Off' },
    { value: 2048, label: 'Low (2k)' },
    { value: 4096, label: 'Medium (4k)' },
    { value: 8192, label: 'High (8k)' },
    { value: 16384, label: 'X-High (16k)' },
    { value: 32768, label: 'Ultra (32k)' }
] as const;

export const SettingsReasoning: React.FC<SettingsReasoningProps> = ({
    thinkingBudgetStoryArc,
    setThinkingBudgetStoryArc,
    thinkingBudgetAct,
    setThinkingBudgetAct,
    setEnableThinkingAct,
    thinkingBudgetScene,
    setThinkingBudgetScene,
    setEnableThinkingScene,
    thinkingBudgetWriting,
    setThinkingBudgetWriting,
    setEnableThinkingWriting
}) => {
    const steps = [
        { id: 'story-arc', label: 'Story arc', value: thinkingBudgetStoryArc, set: setThinkingBudgetStoryArc, enable: setEnableThinkingAct },
        { id: 'act', label: 'Act planner', value: thinkingBudgetAct, set: setThinkingBudgetAct, enable: setEnableThinkingAct },
        { id: 'scene', label: 'Scene planner', value: thinkingBudgetScene, set: setThinkingBudgetScene, enable: setEnableThinkingScene },
        { id: 'writing', label: 'Writer', value: thinkingBudgetWriting, set: setThinkingBudgetWriting, enable: setEnableThinkingWriting }
    ];
    return (
        <fieldset className="pt-5 border-t border-edge-strong min-w-0">
            <legend className="float-left w-full mb-3 text-sm font-bold text-ink-900 font-serif tracking-tight">
                Reasoning
            </legend>
            <div className="clear-both grid grid-cols-2 lg:grid-cols-4 gap-3">
                {steps.map((step) => (
                    <label key={step.id} className="min-w-0 space-y-1 text-xs font-bold text-ink-700">
                        <span className="block">{step.label}</span>
                        <select
                            value={step.value}
                            onChange={(e) => {
                                const next = parseInt(e.target.value, 10);
                                step.set(next);
                                step.enable(next > 0);
                            }}
                            className="w-full bg-surface border border-edge-strong rounded-lg px-2.5 py-1.5 text-xs font-normal text-ink-800 outline-none focus:border-gold transition-colors"
                        >
                            {LEVELS.map((level) => (
                                <option key={level.value} value={level.value}>
                                    {level.label}
                                </option>
                            ))}
                        </select>
                    </label>
                ))}
            </div>
        </fieldset>
    );
};
