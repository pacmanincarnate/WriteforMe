/**
 * Off / Flag / Auto-fix: the scale, the migration from the old switches, each check's flag-only
 * path, and the settings rows. See docs/CHECK_MODES.md.
 */
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChoiceBar } from '@/components/common';
import { CHECK_MODE_CHOICES, SLOP_SEVERITY_CHOICES, checkModeFromStored } from '@/domain/checks/checkMode';
import { DEFAULT_SLOP_CONFIG, phraseHabitsFound, recentScenePassages } from '@/domain/slop';
import { buildProseContext, type CallAiFn, type PipelineRuntimeContext } from '@/pipeline';
import { checkSceneForTheDead } from '@/pipeline/deadCheck';
import { checkSceneForSecretLeaks } from '@/pipeline/secretLeak';
import { DEFAULT_FEATURE_OPTIONS, normalizeFeatureOptions, useFeatureOptionsStore } from '@/stores';
import type { SlopConfig } from '@/types';
import { SettingsWritingChecks } from '@/views/settings/SettingsWritingChecks';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ctx = (callAI: unknown) => ({ callAI }) as unknown as PipelineRuntimeContext;
const setOptions = (patch: Partial<typeof DEFAULT_FEATURE_OPTIONS>): void =>
    useFeatureOptionsStore.setState({ options: { ...DEFAULT_FEATURE_OPTIONS, ...patch } });

afterEach(() => {
    setOptions({});
    vi.restoreAllMocks();
});

describe('the scale', () => {
    it('reads Off, Flag, Auto-fix in that order, for checks and for slop severities', () => {
        expect(CHECK_MODE_CHOICES.map((c) => c.label)).toEqual(['Off', 'Flag', 'Auto-fix']);
        expect(SLOP_SEVERITY_CHOICES).toEqual([
            { value: 'off', label: 'Off' },
            { value: 'flag', label: 'Flag' },
            { value: 'hard', label: 'Auto-fix' }
        ]);
    });

    it('turns an old switch into a mode: on fixed, off did nothing', () => {
        expect(checkModeFromStored(true, 'flag')).toBe('fix');
        expect(checkModeFromStored(false, 'fix')).toBe('off');
        expect(checkModeFromStored('flag', 'fix')).toBe('flag');
        expect(checkModeFromStored('loud', 'fix')).toBe('fix');
        expect(checkModeFromStored(undefined, 'off')).toBe('off');
        const stored = normalizeFeatureOptions({ secretLeakCheck: false, phraseHabitWatch: true, deadCharacterCheck: 'flag' });
        expect(stored).toMatchObject({ secretLeakCheck: 'off', phraseHabitWatch: 'fix', deadCharacterCheck: 'flag' });
        expect(normalizeFeatureOptions({ secretLeakCheck: 'nonsense' }).secretLeakCheck).toBe('fix');
    });
});

describe('flag only', () => {
    const quote = '"She sank the ferry herself and blamed the tide," he said.';
    const prose = `${'The fog sat on the water while the dockhands argued about the rota and nobody won. '.repeat(3)}${quote} Nobody answered him.`;

    it('names a secret leak, verifies it blind, and leaves the scene as written', async () => {
        setOptions({ secretLeakCheck: 'flag' });
        const callAI = vi.fn(async (_p: string, _s: string, _j?: boolean, label?: string) =>
            String(label).endsWith(': Verify')
                ? 'Confirms she sank the ferry herself.'
                : `<leaks><leak><secret_id>S1</secret_id><severity>spoiler</severity><quote>${quote}</quote><why>States it.</why></leak></leaks>`
        );
        const result = await checkSceneForSecretLeaks(ctx(callAI as unknown as CallAiFn), {
            story: { secret_vault: [{ id: 'S1', status: 'hidden', truth: 'Ilse sank the ferry herself', reveal_anchor: { sequence_number: 7 } }] },
            sequenceNumber: 1,
            prose
        });
        expect(callAI).toHaveBeenCalledTimes(2);
        expect(result).toMatchObject({ prose, fixed: false, checked: true, flagOnly: true });
        expect(result.leaks).toHaveLength(1);
        expect(result.remainingLeaks).toHaveLength(1);
    });

    it('names the dead in a scene without any call or rewrite', async () => {
        setOptions({ deadCharacterCheck: 'flag' });
        const callAI = vi.fn();
        const text = 'Mara counted the tolls.\n\nDov Hale came in and set the lamp on the table.';
        const result = await checkSceneForTheDead(ctx(callAI), {
            story: { cast: [{ id: 'c1', name: 'Mara Vance' }, { id: 'c2', name: 'Dov Hale', status: 'dead' }] } as never,
            scene: {},
            prose: text,
            label: 'Dead Check'
        });
        expect(callAI).not.toHaveBeenCalled();
        expect(result).toMatchObject({ prose: text, named: ['Dov Hale'], flagged: 1, rewritten: 0, flagOnly: true });
    });

    it('finds repeated wording but does not tell the writer', () => {
        setOptions({ phraseHabitWatch: 'flag' });
        const story = {
            cast: [],
            prose: {
                '0-0': { final: 'She felt something like relief.' },
                '0-1': { final: 'There was something like relief in it.' },
                '0-2': { final: 'Something like relief, again.' }
            }
        };
        expect(buildProseContext({ storyToUse: story as never, seq: 0, s: 3 })).not.toContain('<phrase_habits>');
        expect(phraseHabitsFound(recentScenePassages(story.prose, 0, 3))).toBe('"something like relief" (3 of the last 3 scenes)');
    });
});

describe('the settings rows', () => {
    let container: HTMLDivElement;
    let root: Root;
    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });
    afterEach(() => {
        act(() => root.unmount());
        container.remove();
    });
    const radios = (name: string): HTMLInputElement[] =>
        Array.from(container.querySelectorAll<HTMLInputElement>(`[role="radiogroup"][aria-label="${name}"] input`));

    it('is a radio group that reports the option picked', () => {
        const onChange = vi.fn();
        act(() => root.render(<ChoiceBar name="Volume" value="flag" options={CHECK_MODE_CHOICES} onChange={onChange} />));
        expect(radios('Volume').map((r) => [r.value, r.checked])).toEqual([['off', false], ['flag', true], ['fix', false]]);
        act(() => radios('Volume')[2].click());
        expect(onChange).toHaveBeenCalledWith('fix');
    });

    it('shows each check on the scale and says what the chosen state does', () => {
        const setEnableReview = vi.fn();
        const setSlopConfig = vi.fn();
        act(() =>
            root.render(
                <SettingsWritingChecks
                    enableReview
                    setEnableReview={setEnableReview}
                    slopConfig={DEFAULT_SLOP_CONFIG}
                    setSlopConfig={setSlopConfig}
                />
            )
        );
        const names = ['Reviewer', 'Secrets told too early', 'Dead characters', 'Repeated phrases', 'Stock names and places'];
        for (const name of names) expect(radios(name).find((r) => r.checked)?.value).toBe('fix');
        expect(container.textContent).toContain('Rewritten out of the scene');
        act(() => radios('Secrets told too early')[1].click());
        expect(useFeatureOptionsStore.getState().options.secretLeakCheck).toBe('flag');
        expect(container.textContent).toContain("Noted in the Author's Log and on the scene");
        expect(container.textContent).not.toContain('Rewritten out of the scene');
        act(() => radios('Secrets told too early')[0].click());
        expect(container.textContent).not.toContain('Noted in');

        act(() => radios('Reviewer')[1].click());
        expect(setEnableReview).toHaveBeenCalledWith(true);
        expect(useFeatureOptionsStore.getState().options.reviewFlagOnly).toBe(true);
        act(() => radios('Stock names and places')[0].click());
        const update = setSlopConfig.mock.calls[0][0] as (prev: SlopConfig) => SlopConfig;
        expect(update(DEFAULT_SLOP_CONFIG).enableUpstreamNameAudit).toBe(false);
    });
});

describe('stock names', () => {
    it('maps the two stored switches to the scale and back', async () => {
        const { nameAuditMode, nameAuditSwitches } = await import('@/domain/checks/checkMode');
        expect(nameAuditMode(null)).toBe('fix');
        expect(nameAuditMode({ enableUpstreamNameAudit: false, upstreamNameAuditFlagOnly: true })).toBe('off');
        for (const mode of ['off', 'flag', 'fix'] as const) expect(nameAuditMode(nameAuditSwitches(mode))).toBe(mode);
        const { normalizeSlopConfig } = await import('@/domain/slop');
        expect(nameAuditMode(normalizeSlopConfig({ upstreamNameAuditFlagOnly: true }))).toBe('flag');
    });

    it('set to Flag, logs the names and renames nothing, with no call', async () => {
        const { repairBannedEntitiesWithAI } = await import('@/pipeline/continuityPipeline');
        const callAI = vi.fn();
        const logPipelineValidation = vi.fn();
        const showToast = vi.fn();
        const violations = [
            { entityType: 'character' as const, name: 'Elara Voss', reason: 'stock name', severity: 'hard' as const, categoryId: 'names' }
        ];
        const result = await repairBannedEntitiesWithAI(
            { callAI, logPipelineValidation, showToast, getSlopConfig: () => ({ upstreamNameAuditFlagOnly: true }) } as unknown as PipelineRuntimeContext,
            { violations }
        );
        expect(result).toEqual({ renameMap: {}, usedFallback: false, remainingViolations: violations });
        expect(callAI).not.toHaveBeenCalled();
        expect(logPipelineValidation.mock.calls[0][2]).toEqual(['Elara Voss: stock name']);
        expect(showToast.mock.calls[0][2]).toEqual({ goTo: 'logs' });
    });
});

describe('review agents', () => {
    it('maps the shell switch and the flag-only option to the scale and back', async () => {
        const { reviewMode, reviewSwitches } = await import('@/domain/checks/checkMode');
        expect(reviewMode(false, true)).toBe('off');
        for (const mode of ['off', 'flag', 'fix'] as const) {
            const { enableReview, reviewFlagOnly } = reviewSwitches(mode);
            expect(reviewMode(enableReview, reviewFlagOnly)).toBe(mode);
        }
        expect(normalizeFeatureOptions({}).reviewFlagOnly).toBe(false);
    });
});
