import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RecordedMark } from '@/components';
import { ReaderView } from '@/views';
import { FolioSidebarAudioStatus } from '@/views/dashboard/FolioSidebarAudioStatus';
import { buildReaderProps } from './helpers/readerTestFixtures';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
});

afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.restoreAllMocks();
});

const render = (element: React.ReactElement) => act(() => root.render(element));
const buttons = () => [...host.querySelectorAll('button')];

describe('RecordedMark', () => {
    it('marks a recording, says when it is old, and leaves a scene without one alone', () => {
        const label = (status: string | undefined) => {
            render(<RecordedMark status={status} />);
            return host.querySelector('[role="img"]')?.getAttribute('aria-label');
        };
        expect(label('ready')).toBe('Recorded');
        expect(label('stale')).toBe('The recording is out of date');
        expect(label('none')).toBeUndefined();
        expect(label(undefined)).toBeUndefined();
        render(<RecordedMark status="stale" hasRoom />);
        expect(host.textContent).toBe('Out of date');
    });
});

describe('Recorded scenes on the Overview', () => {
    const toggle = vi.fn();
    const show = (
        [readyCount, totalDrafted, staleCount]: [number, number, number],
        state: { running?: boolean; queued?: boolean } = {}
    ) => {
        render(
            <FolioSidebarAudioStatus
                storyAudioSummary={{ readyCount, totalDrafted, staleCount }}
                isAudioAutopilotRunning={!!state.running}
                isAudioAutopilotQueued={!!state.queued}
                handleToggleAudioAutopilot={toggle}
            />
        );
        return host.textContent;
    };

    it('says nothing before the first recording', () => {
        expect(show([0, 25, 0])).toBe('');
    });

    it('counts the recorded scenes and records the rest', () => {
        toggle.mockClear();
        expect(show([3, 25, 1])).toBe('3 of 25 scenes recorded1 more is out of dateRecord the rest');
        act(() => buttons()[0].click());
        expect(toggle).toHaveBeenCalledTimes(1);
        expect(show([3, 25, 2])).toContain('2 more are out of date');
        expect(show([0, 25, 1])).toBe('1 recording is out of dateRecord all');
    });

    it('says what Audio Autopilot does, and stops or cancels it', () => {
        expect(show([0, 25, 0], { running: true })).toBe('0 of 25 scenes recordedStop recording');
        expect(show([3, 25, 1], { queued: true })).toBe('Recording starts when Autopilot finishesCancel');
        // Nothing is written yet, so nothing is "recorded" either.
        expect(show([0, 0, 0], { queued: true })).toBe('Recording starts when Autopilot finishesCancel');
        expect(show([0, 0, 0], { running: true })).toBe('0 of 0 scenes recordedStop recording');
    });

    it('has nothing to press once every scene is recorded', () => {
        expect(show([25, 25, 0])).toBe('Every written scene is recorded');
        expect(buttons()).toHaveLength(0);
    });
});

describe('The menu of the player', () => {
    const open = (overrides: Parameters<typeof buildReaderProps>[0] = {}) => {
        const props = buildReaderProps({
            ttsIsMiniPlayerVisible: true,
            ttsStatus: 'playing',
            isPlayingMasterSceneMp3: true,
            playSceneAudio: vi.fn(),
            updateReaderSetting: vi.fn(),
            setView: vi.fn(),
            setSettingsTab: vi.fn(),
            getSceneAudioStatus: (_seq: number, scene: number) => ({
                status: scene === 0 ? 'ready' : 'stale'
            }),
            ...overrides
        });
        render(<ReaderView {...props} />);
        act(() => host.querySelector<HTMLButtonElement>('button[title="Scenes and settings"]')?.click());
        return props;
    };
    const button = (name: string) => buttons().find((one) => one.textContent === name)!;

    it('lists the scenes with their recordings and plays the one that is pressed', () => {
        const props = open();
        expect(button('1.1Pier Nine').getAttribute('aria-current')).toBe('true');
        expect(button('1.1Pier Nine').querySelector('[aria-label="Recorded"]')).not.toBeNull();
        const next = button('1.2Warehouse AlleyOut of date');
        expect(next.getAttribute('aria-current')).toBeNull();
        act(() => next.click());
        expect(props.playSceneAudio).toHaveBeenCalledWith(0, 1, { autoplay: true, follow: true });
        expect(button('Audio settings')).toBeUndefined();
    });

    it('turns following off, and opens the audio settings', () => {
        const props = open();
        act(() => host.querySelector<HTMLButtonElement>('[role="switch"]')?.click());
        expect(props.updateReaderSetting).toHaveBeenCalledWith('ttsAutoFollow', false);
        act(() => button('Audio settings').click());
        expect(props.setView).toHaveBeenCalledWith('settings');
        expect(props.setSettingsTab).toHaveBeenCalledWith('audio_drama');
    });

    it('closes on Escape or a press on the page, which stays where it is', () => {
        const turnReaderPage = vi.fn();
        open({ turnReaderPage });
        const toggle = host.querySelector<HTMLButtonElement>('button[title="Scenes and settings"]')!;
        const isOpen = () => toggle.getAttribute('aria-expanded') === 'true';
        const leaves = vi.fn();
        window.addEventListener('keydown', leaves);
        const escape = () =>
            act(() => {
                document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
            });
        expect(isOpen()).toBe(true);
        escape();
        expect(isOpen()).toBe(false);
        expect(document.activeElement).toBe(toggle);
        expect(leaves).not.toHaveBeenCalled();
        escape();
        expect(leaves).toHaveBeenCalledTimes(1);
        window.removeEventListener('keydown', leaves);

        act(() => toggle.click());
        act(() => host.querySelector<HTMLElement>('[data-reader-surface] *')!.click());
        expect(isOpen()).toBe(false);
        expect(turnReaderPage).not.toHaveBeenCalled();
    });

    it('has the speed for a phone, where the bar has no room for it', () => {
        const props = open();
        act(() => button('Speed1×').click());
        expect(props.updateReaderSetting).toHaveBeenCalledWith('ttsSpeed', 1.1);
    });

    it('offers a voice only where one reads everything', () => {
        open();
        expect(host.querySelector('select')).toBeNull();
        act(() => root.unmount());
        root = createRoot(host);
        const changeTtsVoice = vi.fn();
        open({ audioDramaSettings: { pipelineTier: 1 } as never, changeTtsVoice });
        const select = host.querySelector('select')!;
        expect(select.closest('label')?.textContent).toMatch(/^Voice/);
        act(() => {
            select.value = 'am_adam';
            select.dispatchEvent(new Event('change', { bubbles: true }));
        });
        expect(changeTtsVoice).toHaveBeenCalledWith('am_adam');
    });
});
