/**
 * @module views/settings/SettingsThinking
 * How long the model thinks before it answers: one choice for every step, or one for each.
 */

import { useState } from 'react';
import { ChoiceBar, SettingMenu, SettingRow } from '@/components';
import {
    THINKING_LEVELS,
    THINKING_PRESETS,
    budgetsOfPreset,
    thinkingPresetOf,
    type ThinkingBudgets,
    type ThinkingPreset,
    type ThinkingStep
} from '@/config';
import { useUiStore } from '@/stores';
import type { SettingsReasoningProps } from './settingsTypes';

const THINKING = 'Thinking before an answer';
const CHOICES = [...THINKING_PRESETS, { value: 'steps' as const, label: 'By step' }];
const STEPS: ReadonlyArray<{ id: ThinkingStep; label: string }> = [
    { id: 'act', label: 'Idea, cast and acts' },
    { id: 'storyArc', label: 'Story arc' },
    { id: 'scene', label: 'Sequences and scenes' },
    { id: 'writing', label: 'Text' }
];

export function SettingsThinking(props: SettingsReasoningProps) {
    const budgets: ThinkingBudgets = {
        act: props.enableThinkingAct ? props.thinkingBudgetAct : 0,
        storyArc: props.enableThinkingAct ? props.thinkingBudgetStoryArc : 0,
        scene: props.enableThinkingScene ? props.thinkingBudgetScene : 0,
        writing: props.enableThinkingWriting ? props.thinkingBudgetWriting : 0
    };
    const preset = thinkingPresetOf(budgets);
    const [isByStep, setIsByStep] = useState(preset === null);
    const ownLevels = useUiStore((s) => s.thinkingByStep);
    const setOwnLevels = useUiStore((s) => s.setThinkingByStep);

    const showsSteps = isByStep || preset === null;

    // A budget of 0 is off by itself. The switches stay on: the acts and the arc share one.
    const change = (next: ThinkingBudgets) => {
        props.setThinkingBudgetAct(next.act);
        props.setThinkingBudgetStoryArc(next.storyArc);
        props.setThinkingBudgetScene(next.scene);
        props.setThinkingBudgetWriting(next.writing);
        props.setEnableThinkingAct(true);
        props.setEnableThinkingScene(true);
        props.setEnableThinkingWriting(true);
    };
    const pick = (value: ThinkingPreset | 'steps') => {
        setIsByStep(value === 'steps');
        // The levels per step are kept, so a look at a preset does not lose them.
        if (value !== 'steps') {
            if (showsSteps) setOwnLevels(budgets);
            change(budgetsOfPreset(value));
        } else if (ownLevels) change(ownLevels);
    };

    return (
        <SettingRow
            title={THINKING}
            help="Longer is slower and costs more."
            below={
                showsSteps && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        {STEPS.map(({ id, label }) => (
                            <label
                                key={id}
                                className="min-w-0 space-y-1 text-[0.8125rem] font-medium text-ink-700"
                            >
                                <span className="block">{label}</span>
                                <SettingMenu
                                    isWide
                                    value={budgets[id]}
                                    onChange={(value) => change({ ...budgets, [id]: parseInt(value, 10) })}
                                >
                                    {THINKING_LEVELS.map((level) => (
                                        <option key={level.budget} value={level.budget}>
                                            {level.label}
                                        </option>
                                    ))}
                                </SettingMenu>
                            </label>
                        ))}
                    </div>
                )
            }
        >
            <ChoiceBar
                size="sm"
                name={THINKING}
                value={showsSteps ? 'steps' : preset}
                options={CHOICES}
                onChange={pick}
            />
        </SettingRow>
    );
}
