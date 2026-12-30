/**
 * @module config/thinkingLevels
 * How long the model thinks before it answers: one choice for the whole story, or one per step.
 * A level is a budget in tokens; services that take an effort instead read it from the budget
 * (`getThinkingConfigFromBudget`).
 */

export type ThinkingPreset = 'off' | 'short' | 'medium' | 'long';

export const THINKING_PRESETS: ReadonlyArray<{ value: ThinkingPreset; label: string; budget: number }> = [
    { value: 'off', label: 'Off', budget: 0 },
    { value: 'short', label: 'Short', budget: 2048 },
    { value: 'medium', label: 'Medium', budget: 4096 },
    { value: 'long', label: 'Long', budget: 16384 }
];

/** The levels for a single step: the presets, and the two between and above them. */
export const THINKING_LEVELS: ReadonlyArray<{ budget: number; label: string }> = [
    { budget: 0, label: 'Off' },
    { budget: 2048, label: 'Short, 2k tokens' },
    { budget: 4096, label: 'Medium, 4k tokens' },
    { budget: 8192, label: '8k tokens' },
    { budget: 16384, label: 'Long, 16k tokens' },
    { budget: 32768, label: '32k tokens' }
];

export type ThinkingStep = 'act' | 'storyArc' | 'scene' | 'writing';
export type ThinkingBudgets = Record<ThinkingStep, number>;

/** The preset all steps are on, or null when they differ or are on a level that is no preset. */
export function thinkingPresetOf(budgets: ThinkingBudgets): ThinkingPreset | null {
    const levels = new Set(Object.values(budgets));
    if (levels.size !== 1) return null;
    const [budget] = levels;
    return THINKING_PRESETS.find((preset) => preset.budget === budget)?.value ?? null;
}

export function budgetsOfPreset(preset: ThinkingPreset): ThinkingBudgets {
    const budget = THINKING_PRESETS.find(({ value }) => value === preset)?.budget ?? 0;
    return { act: budget, storyArc: budget, scene: budget, writing: budget };
}
