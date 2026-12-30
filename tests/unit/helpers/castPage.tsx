import { act, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { vi } from 'vitest';
import type { AudioDramaSettings } from '@/config';
import { CastView, type CastStory, type CastViewProps } from '@/views';
import type { CastAudio } from '@/views/cast/CharacterVoice';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** What the Cast page is given to play voices with. No service is asked. */
export const castAudio = (settings: Partial<AudioDramaSettings> = {}): CastAudio => ({
    audioDramaSettings: { backend: 'kokoro', ...settings } as AudioDramaSettings,
    updateAudioDramaSetting: vi.fn(),
    commitVoiceEditUpdate: vi.fn(),
    isAuditioningVoice: false,
    auditioningTarget: null,
    stopAllAudioPlayback: vi.fn(),
    testAuditionCharacterVoice: vi.fn(),
    handleSetVoiceSeed: vi.fn(),
    handleEditNarratorVoiceProfile: vi.fn(),
    handleEditNarratorReferenceText: vi.fn(),
    handleResetNarratorReferenceText: vi.fn(),
    handleEditNarratorSeed: vi.fn(),
    handleEditCharacterVoiceProfile: vi.fn(),
    handleEditCharacterReferenceText: vi.fn(),
    handleResetCharacterReferenceText: vi.fn(),
    handleEditCharacterSeed: vi.fn()
});

/** The Cast page on a story that changes, so a test does what the author does and reads the page. */
export function mountCastPage(initial: CastStory, props: Partial<CastViewProps> = {}) {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    let current = initial;

    function Harness() {
        const [story, setStory] = useState(initial);
        const storyRef = useRef(story);
        storyRef.current = story;
        current = story;
        return (
            <CastView
                view="cast"
                setView={vi.fn()}
                story={story}
                storyRef={storyRef}
                setStory={setStory}
                isInspectorMode={false}
                selectedSequence={null}
                selectedScene={null}
                loadedImages={{}}
                portraitLoading={{}}
                openEditModal={vi.fn()}
                openFormModal={vi.fn()}
                showToast={vi.fn()}
                generateCharacterPortrait={vi.fn()}
                uploadCharacterPortrait={vi.fn()}
                removeCharacterPortrait={vi.fn()}
                audio={castAudio()}
                {...props}
            />
        );
    }
    act(() => root.render(<Harness />));

    const reader = () => document.querySelector<HTMLElement>('.character-reader');
    return {
        host,
        story: () => current,
        act: (change: () => void) => act(() => change()),
        reader,
        click: (name: string, within: ParentNode = document) =>
            act(() => {
                const button = [...within.querySelectorAll('button')].find((one) =>
                    [one.getAttribute('aria-label'), one.title, one.textContent?.trim()].includes(name)
                );
                if (!button) throw new Error(`There is no button “${name}”`);
                button.click();
            }),
        /** Picks from the list of a short field. */
        choose: (field: string, label: string) => {
            act(() => document.querySelector<HTMLElement>(`button[aria-label^="Edit ${field}:"]`)!.click());
            const option = [...document.querySelectorAll(`[role="listbox"][aria-label="${field}"] li`)].find(
                (one) => one.querySelector('span')?.firstChild?.textContent === label
            );
            if (!option) throw new Error(`“${field}” has no “${label}”`);
            act(() => {
                option.dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }));
            });
        },
        unmount: () => {
            act(() => root.unmount());
            host.remove();
        }
    };
}
