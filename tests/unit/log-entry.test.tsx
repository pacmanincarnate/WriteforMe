import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { LogDetailModal } from '@/components';
import {
    formatAllVerboseLogs,
    formatVerboseLogEntry,
    logCallName,
    logDuration,
    logEntryFailed,
    logEntryKind,
    logFacts,
    logProblem,
    logProblemLine,
    logStatus,
    logTabs,
    logTime,
    logWaitText,
    settleInterruptedCalls,
    type LogViewEntry
} from '@/domain/story';
import { useLogDetailModal, type UseLogDetailModalResult } from '@/hooks';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const call = (extra: Partial<LogViewEntry> = {}): LogViewEntry => ({
    id: 'c1',
    function: 'Writing Agent (Turn 2/8)',
    timestamp: '10:00:01',
    status: 'success',
    durationMs: 83_120,
    provider: 'anthropic',
    modelUsed: 'claude-sonnet-5-6',
    promptTokens: 10_000,
    cachedTokens: 6_000,
    cacheWriteTokens: 1_000,
    responseTokens: 2_000,
    thinkingTokens: 500,
    costUsd: 0.042,
    systemPrompt: 'The rules',
    prompt: 'The plan',
    reasoningText: 'First the board',
    response: 'The board gave.',
    ...extra
});
const failed = call({
    status: 'error',
    isError: true,
    response: '',
    reasoningText: '',
    error: 'The model is not available for this key.',
    actionTaken: 'Pick another model in Settings.',
    errors: [{ attempt: 1, timestamp: '10:00:02', error: '[400] INVALID_ARGUMENT' }]
});
const check: LogViewEntry = {
    id: 'k1',
    function: 'Scene Agent Review Gate (Attempt 1/3)',
    isValidation: true,
    status: 'validation_failed',
    prompt: 'No opposition\nRepeats itself',
    errors: ['No opposition', 'Repeats itself'],
    actionTaken: 'Writing the plan again'
};
const factOf = (entry: LogViewEntry, name: string): string | undefined =>
    logFacts(entry).find(({ label }) => label === name)?.value;

describe('what the log says about an entry', () => {
    it('names an entry without the numbering of the code', () => {
        const names: Array<[string | undefined, string]> = [
            ['Conceptual Development (0.1)', 'Conceptual Development'],
            ['Conceptual Development (1/3 - Voice & Premise)', 'Conceptual Development (1 of 3 - Voice & Premise)'],
            ['Conceptual Development (2/3 - Core Ensemble)', 'Conceptual Development (2 of 3 - Core Ensemble)'],
            ['Conceptual Development (3/3 - World & Ties)', 'Conceptual Development (3 of 3 - World & Ties)'],
            ['Character Developer (Tier 0.2)', 'Character Developer'],
            ['Style & Sensory Polish Agent (Phase 4B)', 'Style & Sensory Polish Agent'],
            ['Style & Sensory Polish Pass (Sequence 1, Scene 2)', 'Style & Sensory Polish Pass (Scene 1.2)'],
            ['Scene Reviewer (Attempt 1/3)', 'Scene Reviewer'],
            ['Scene Reviewer (Attempt 2/3)', 'Scene Reviewer (try 2 of 3)'],
            ['Surgical Editor (Scenes) (Pass 1/2, Attempt 1/3)', 'Surgical Editor (Scenes) (pass 1 of 2)'],
            ['Writing Agent (Turn 2/8)', 'Writing Agent (turn 2 of 8)'],
            ['Lore Section Distiller 22/38', 'Lore Section Distiller 22 of 38'],
            ['[Audio Drama] [Completed] Synthesized Chunk 3/12', 'Synthesized Chunk 3 of 12'],
            ['Character Developer (Maren Vale)', 'Character Developer (Maren Vale)'],
            [undefined, 'Unnamed step']
        ];
        for (const [stored, shown] of names) expect(logCallName(stored)).toBe(shown);
    });

    it('says why an entry failed, whichever way the step stored it', () => {
        expect(logProblem(call())).toBeNull();
        expect(logProblemLine(call())).toBe('');
        expect(logProblemLine(failed)).toBe('The model is not available for this key.');
        expect(logProblemLine({ ...failed, error: undefined })).toBe('[400] INVALID_ARGUMENT');
        expect(logProblemLine(call({ status: 'error' }))).toBe('No reason was given.');
        expect(logProblemLine(check)).toBe('No opposition (and 1 more)');
        expect(logProblem(check)).toEqual({
            reasons: ['No opposition', 'Repeats itself'],
            next: 'Writing the plan again'
        });
        const older = {
            ...check,
            errors: [],
            prompt: '',
            validationSummary: '[Validation Gate] FAIL: Too short'
        };
        expect(logProblemLine(older)).toBe('Too short');
        const entries = [
            call(),
            failed,
            check,
            call({ status: 'pending' }),
            { isAudio: true, status: 'running' }
        ];
        expect(entries.map(logStatus)).toEqual(['Done', 'Failed', 'Failed', 'Running', 'Started']);
    });

    it('does not call a stop a failure, also one stored by an older version', () => {
        const stops = [
            call({ status: 'error', isStopped: true, validationSummary: 'You stopped it.' }),
            call({ status: 'error', validationSummary: 'Stopped by you before the model finished.' })
        ];
        for (const stop of stops) {
            expect(logStatus(stop)).toBe('Stopped');
            expect(logEntryFailed(stop)).toBe(false);
            expect(logProblemLine(stop)).toBe(stop.validationSummary);
            expect(formatVerboseLogEntry(stop)).toContain('--- Why it stopped ---');
        }
    });

    it('names the day of an entry that is not from today', () => {
        const now = new Date();
        expect(logTime({ isoTimestamp: now.toISOString() })).toBe(
            now.toLocaleString([], { hour: 'numeric', minute: '2-digit' })
        );
        expect(logTime({ isoTimestamp: new Date(2026, 2, 5, 9, 4).toISOString() })).toMatch(/5.*4/);
        expect(logTime({ timestamp: '10:00:01 AM' })).toBe('10:00:01 AM');
    });

    it('lists what is known about a call, with the shares of the cache', () => {
        const entry = call({
            parameters: { thinking: { enabled: true, budget: 16_000, effort: 'high' }, timeoutMs: 600_000 }
        });
        expect(factOf(entry, 'Read from cache')).toBe('6,000 tokens (60%)');
        expect(factOf(entry, 'Written to cache')).toBe('1,000 tokens (10%)');
        expect(factOf(entry, 'Thinking')).toBe('High, up to 16,000 tokens');
        expect(factOf(entry, 'Time limit')).toBe('10 min');
        // The answer of a call counts its thinking; here each is on its own, so the list adds up.
        expect(factOf(entry, 'Prompt')).toBe('10,000 tokens');
        expect(factOf(entry, 'Thinking used')).toBe('500 tokens');
        expect(factOf(entry, 'Answer')).toBe('1,500 tokens');
        expect(factOf(entry, 'Total')).toBe('12,000 tokens');
        expect(factOf(entry, 'Service')).toBe('Anthropic');
        expect(factOf(entry, 'Cost')).toBe('≈ $0.042');
        expect(factOf(entry, 'Took')).toBe('1 min 23 s');
        expect(factOf(failed, 'Failed try 1')).toBe('10:00:02: [400] INVALID_ARGUMENT');
        expect(factOf(call({ cachedTokens: null, provider: undefined }), 'Read from cache')).toBeUndefined();
        expect(logFacts(check).map(({ label }) => label)).toEqual(['Status']);
        expect(logDuration({ durationMs: 400 })).toBe('Under 1 s');
        expect(logDuration({})).toBe('');
    });

    it('gives an answer, a thought and a prompt a tab each, and shows what a check found once', () => {
        expect(logTabs(call()).map(({ label }) => label)).toEqual(['Answer', 'Thinking', 'Prompt']);
        expect(logTabs(call())[2].parts.map(({ heading }) => heading)).toEqual(['System prompt', 'Prompt']);
        expect(logTabs(failed).map(({ label }) => label)).toEqual(['Prompt']);
        // The findings of a failed check are the reason it failed, so they are not listed twice.
        expect(logTabs({ ...check, errorDetails: 'No opposition\nRepeats itself' })).toEqual([]);
        expect(logTabs({ isValidation: true, status: 'success', prompt: 'All good' })).toEqual([
            { id: 'answer', label: 'Findings', parts: [{ text: 'All good' }] }
        ]);
        const broken = {
            isError: true,
            status: 'error',
            errors: ['Unreadable'],
            errorDetails: 'at line 3',
            rawOutputSnippet: '<scene'
        };
        expect(logTabs(broken)[0].parts).toEqual([
            { heading: 'Details', text: 'at line 3' },
            { heading: 'What came back', text: '<scene' }
        ]);
        expect(logEntryKind({ status: 'error', isError: true, function: 'Series Architect' })).toBe('check');
    });

    it('says how long a pause was and why, also for a pause stored by an older version', () => {
        expect(logWaitText({ isDelay: true, durationSec: 1.5, validationSummary: 'Between scenes' })).toBe(
            'Waited 1.5 s: Between scenes'
        );
        expect(
            logWaitText({
                isDelay: true,
                durationSec: 12,
                validationSummary: '[Delay Timer] Between scenes (12.00s / 12000ms)'
            })
        ).toBe('Waited 12 s: Between scenes');
    });

    it('does not leave a call running that the app closed on', () => {
        const [closed, done] = settleInterruptedCalls([call({ status: 'pending' }), call()]);
        expect(logProblemLine(closed)).toBe('The app was closed before the model answered.');
        expect(done.status).toBe('success');
    });

    it('writes the same to a text file', () => {
        const text = formatVerboseLogEntry(failed);
        expect(text).not.toContain('[object Object]');
        expect(text).toContain(
            '--- Why it failed ---\nThe model is not available for this key.\n\nPick another model in Settings.'
        );
        expect(text).toContain('--- System prompt ---\nThe rules');
        expect(text).toContain('Writing Agent (Turn 2/8)');
        const all = formatAllVerboseLogs(
            [failed, check, { isDelay: true, durationSec: 2 }],
            'Salt Clock',
            'All'
        );
        expect(all).toContain('Salt Clock');
        expect(all).toContain('3, 2 failed');
        expect(all).toMatch(/3\. +Waited 2 s/);
    });
});

describe('the window of an entry', () => {
    let root: Root;
    beforeEach(() => {
        root = createRoot(document.createElement('div'));
    });
    afterEach(() => act(() => root.unmount()));
    const dialog = () => document.querySelector<HTMLElement>('[role=dialog]');
    const press = (name: string) =>
        act(() =>
            [...(dialog()?.querySelectorAll('button') || [])]
                .find((b) => b.textContent?.trim() === name)
                ?.click()
        );
    const pickTab = (name: string) =>
        act(() =>
            [...(dialog()?.querySelectorAll('label') || [])]
                .find((label) => label.textContent === name)
                ?.querySelector('input')
                ?.click()
        );

    it('leads with why a call failed, and copies the part in view', async () => {
        const writeText = vi.fn().mockResolvedValue(undefined);
        vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
        const showToast = vi.fn();
        act(() => root.render(<LogDetailModal entry={failed} onClose={vi.fn()} showToast={showToast} />));
        const text = dialog()?.textContent || '';
        expect(text).toContain('Pick another model in Settings.');
        expect(text.indexOf('The model is not available')).toBeLessThan(text.indexOf('The rules'));
        pickTab('Details');
        expect(dialog()?.textContent).toContain('[400] INVALID_ARGUMENT');
        pickTab('Prompt');
        press('Copy prompt');
        await act(async () => {});
        expect(writeText).toHaveBeenLastCalledWith('System prompt\n\nThe rules\n\nPrompt\n\nThe plan');
        expect(showToast).toHaveBeenLastCalledWith('Copied the prompt', 'success');
        vi.unstubAllGlobals();
    });

    it('steps through the list it was opened from and follows an entry that is still running', () => {
        let latest: UseLogDetailModalResult | null = null;
        const h = () => latest as UseLogDetailModalResult;
        const running = call({ status: 'pending', response: '' });
        const Probe = ({ log }: { log: LogViewEntry[] }) => {
            latest = useLogDetailModal({ promptLog: log });
            return <LogDetailModal {...latest.logDetail} />;
        };
        act(() => root.render(<Probe log={[running, check]} />));
        expect(dialog()).toBeNull();
        act(() => h().openLogDetailModal(running, [running, check]));
        expect(h().logDetail).toMatchObject({ hasPrevious: false, hasNext: true });
        expect(dialog()?.textContent).toContain('Running');
        act(() => root.render(<Probe log={[call(), check]} />));
        expect(dialog()?.textContent).toContain('The board gave.');
        act(() => dialog()?.querySelector<HTMLButtonElement>('[aria-label="Next entry"]')?.click());
        // The header already has its step, time and status, so they are not listed again.
        expect(dialog()?.textContent).toContain('No opposition');
        expect(dialog()?.querySelector('dl')).toBeNull();
        expect(h().logDetail).toMatchObject({ hasPrevious: true, hasNext: false });
        act(() => h().logDetail.onClose());
        expect(dialog()).toBeNull();
    });
});
