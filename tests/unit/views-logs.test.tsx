import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { capLog } from '@/domain/story';
import { logStore, recoverOrphanedLogs } from '@/services/storage';
import {
    formatPlaybackTime,
    LogsView,
    measureReaderPages,
    type LogsViewEntry
} from '@/views';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

function renderIntoRoot(element: React.ReactElement): void {
    act(() => {
        root.render(element);
    });
}

describe('views/logs and reader metrics', () => {
    let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(async () => {
        act(() => {
            root.unmount();
        });
        container.remove();
        consoleErrorSpy.mockRestore();
        vi.restoreAllMocks();
        await logStore.clearLogs('story_default');
        await logStore.clearLogs('story_target');
    });

    it('calculates pagination counts in measureReaderPages and formats timestamps via formatPlaybackTime', () => {
        expect(measureReaderPages(null)).toBeNull();

        const parent = document.createElement('div');
        const cols = document.createElement('div');
        parent.appendChild(cols);

        Object.defineProperty(parent, 'clientWidth', { value: 0, configurable: true });
        expect(measureReaderPages(cols)).toBeNull();

        // Desktop width (>640 => gap = 48): (scrollWidth + 48) / (600 + 48)
        Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true });
        Object.defineProperty(parent, 'clientWidth', { value: 600, configurable: true });
        Object.defineProperty(cols, 'scrollWidth', { value: 600 * 3 + 48 * 2, configurable: true });
        expect(measureReaderPages(cols)).toEqual({ width: 600, pages: 3 });

        // Mobile width (<=640 => gap = 24): (scrollWidth + 24) / (340 + 24)
        Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
        Object.defineProperty(parent, 'clientWidth', { value: 340, configurable: true });
        Object.defineProperty(cols, 'scrollWidth', { value: 340 * 2 + 24, configurable: true });
        expect(measureReaderPages(cols)).toEqual({ width: 340, pages: 2 });

        expect(formatPlaybackTime(0)).toBe('0:00');
        expect(formatPlaybackTime(-5)).toBe('0:00');
        expect(formatPlaybackTime(Number.NaN)).toBe('0:00');
        expect(formatPlaybackTime(125)).toBe('2:05');
    });

    it('recovers orphaned Character Developer & Conceptual Development logs without duplicating existing IDs', async () => {
        const emptyRes = await recoverOrphanedLogs('story_target');
        expect(emptyRes.recovered).toBe(0);

        await logStore.saveLogs('story_default', [
            { id: 'log-1', function: 'Character Developer (Maya)', response: 'ok' },
            { id: 'log-2', function: 'Conceptual Development Pass', response: 'ok' },
            { id: 'log-3', function: 'Writing Agent Scene 1', response: 'skip' }
        ]);
        await logStore.saveLogs('story_target', [
            { id: 'log-1', function: 'Character Developer (Maya)', response: 'already present' }
        ]);

        const res = await recoverOrphanedLogs('story_target');
        expect(res.recovered).toBe(1);
        expect(res.logs?.map((l) => l.id)).toEqual(['log-2']);

        const merged = (await logStore.loadLogs('story_target')) as Array<{ id?: string }>;
        expect(merged.map((m) => m.id)).toEqual(['log-1', 'log-2']);
    });

    it('renders LogsView token metrics, category filters, export menu, detail callback, and clear logs', () => {
        const setPromptLog = vi.fn();
        const setLogFilter = vi.fn();
        const openLogDetailModal = vi.fn();
        const showToast = vi.fn();

        const sampleLogs: LogsViewEntry[] = [
            {
                id: 'e1',
                timestamp: '10:00:01 AM',
                function: 'Writing Agent',
                status: 'success',
                promptTokens: 500,
                thinkingTokens: 120,
                responseTokens: 300,
                modelUsed: 'gemini-2.5-pro',
                prompt: 'Draft scene 1',
                response: 'The sea wall glistened.'
            },
            {
                id: 'e2',
                timestamp: '10:01:02 AM',
                function: 'Audio Drama TTS',
                status: 'error',
                isAudio: true,
                isError: true,
                error: 'Bridge offline',
                errors: [{ attempt: 1, timestamp: '10:01:00', error: 'ECONNREFUSED' }]
            }
        ];

        renderIntoRoot(
            <LogsView
                promptLog={sampleLogs}
                setPromptLog={setPromptLog}
                logFilter="all"
                setLogFilter={setLogFilter}
                openLogDetailModal={openLogDetailModal}
                showToast={showToast}
                storyTitle="Salt & Lantern"
            />
        );

        const usagePart = (part: string): string | null | undefined =>
            container.querySelector(`[data-testid="log-usage-${part}"]`)?.textContent;
        expect(container.textContent).toContain('800 tokens in 1 call');
        act(() =>
            container
                .querySelector('[data-testid="log-usage-toggle"]')
                ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
        );
        expect(usagePart('input')).toBe('500');
        expect(usagePart('thinking')).toBe('120');
        expect(usagePart('output')).toBe('180');
        // A row says what ran and what it used, and the reason when it failed; not what was sent.
        const rows = Array.from(container.querySelectorAll('[data-testid="log-entries"] li'));
        expect(rows[0].textContent).toBe('Writing Agent 10:00:01 AM800 tokens');
        expect(rows[1].textContent).toContain('Failed');
        expect(rows[1].textContent).toContain('Bridge offline');
        act(() => rows[0].querySelector('button')?.click());
        expect(openLogDetailModal).toHaveBeenCalledWith(sampleLogs[0], sampleLogs);

        const exportBtn = Array.from(container.querySelectorAll('button')).find((b) =>
            b.textContent?.trim() === 'Export'
        );
        act(() => {
            exportBtn?.click();
        });
        expect(container.textContent).toContain('Text (.txt)');

        const errorsTab = Array.from(container.querySelectorAll('button')).find((b) =>
            b.textContent?.trim().startsWith('Failed') && b.hasAttribute('aria-pressed')
        );
        act(() => {
            errorsTab?.click();
        });
        expect(setLogFilter).toHaveBeenCalledWith('errors');
        const tabNames = Array.from(container.querySelectorAll('button[aria-pressed]'))
            .map((b) => b.textContent?.replace(/\d+\+?$/, '').trim())
            .filter((name) => ['All', 'Calls', 'Failed', 'Checks', 'Delays', 'Audio'].includes(name || ''));
        expect(tabNames).not.toContain('Delays');
        expect(tabNames.slice(0, 2)).toEqual(['All', 'Calls']);

        // Re-render filtered to errors
        renderIntoRoot(
            <LogsView
                promptLog={sampleLogs}
                setPromptLog={setPromptLog}
                logFilter="errors"
                setLogFilter={setLogFilter}
                openLogDetailModal={openLogDetailModal}
                showToast={showToast}
            />
        );
        const listed = container.querySelector('[data-testid="log-entries"]')?.textContent;
        expect(listed).toContain('Audio Drama TTS');
        expect(listed).not.toContain('Writing Agent');

        const clearBtn = container.querySelector('button[title="Clear log"]') as HTMLButtonElement | null;
        act(() => {
            clearBtn?.click();
        });
        // The first press only asks; the second one clears.
        expect(setPromptLog).not.toHaveBeenCalled();
        expect(clearBtn?.textContent).toContain('Clear all');
        act(() => {
            clearBtn?.click();
        });
        expect(setPromptLog).toHaveBeenCalledWith([]);
        expect(consoleErrorSpy).not.toHaveBeenCalled();
    });

    it('counts calls that no longer fit in the list, and says so under it', () => {
        const calls: LogsViewEntry[] = Array.from({ length: 5 }, (_, n) => ({
            id: `c${n}`,
            timestamp: '10:00:01 AM',
            function: `Scene ${n}`,
            status: 'success',
            provider: 'anthropic',
            modelUsed: 'claude-sonnet-5-6',
            promptTokens: 1000,
            responseTokens: 100,
            costUsd: 0.01
        }));
        const view = (logFilter: string) => (
            <LogsView
                promptLog={capLog(calls, 2)}
                setPromptLog={vi.fn()}
                logFilter={logFilter}
                setLogFilter={vi.fn()}
                openLogDetailModal={vi.fn()}
            />
        );
        renderIntoRoot(view('all'));
        const older = () => container.querySelector('[data-testid="log-older-calls"]')?.textContent;
        expect(container.textContent).toContain('5.5K tokens in 5 calls');
        expect(container.querySelector('[data-testid="log-total-cost"]')?.textContent).toBe('≈ $0.050');
        expect(older()).toBe('3 older calls are counted but no longer listed');
        expect(container.textContent).not.toContain('Older calls');
        const clear = container.querySelector('button[title="Clear log"]') as HTMLButtonElement;
        act(() => clear.click());
        expect(clear.textContent).toBe('Clear all 5 entries?');
        renderIntoRoot(view('errors'));
        expect(older()).toBeUndefined();
    });
});
