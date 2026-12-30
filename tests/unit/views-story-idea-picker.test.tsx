import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StoryIdeaPicker } from '@/views/setup/StoryIdeaPicker';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function mount(props: {
    writingMode?: string;
    contentPreset?: string;
    onPick?: (pick: { title: string; concept: string; authorNote: string }) => void;
}) {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    const onPick = props.onPick ?? vi.fn();
    act(() => {
        root!.render(
            <StoryIdeaPicker
                writingMode={props.writingMode ?? 'novel'}
                contentPreset={props.contentPreset}
                onPick={onPick}
            />
        );
    });
    return onPick;
}

const click = (el: Element | null | undefined) =>
    act(() => {
        el!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

const trigger = () => document.querySelector('[data-testid="story-idea-trigger"]');
const dialog = () => document.querySelector('.story-idea-dialog');
const cards = () => [...(dialog()?.querySelectorAll('[data-testid="story-idea-card"]') ?? [])];

afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
});

describe('StoryIdeaPicker', () => {
    it('opens a 6-card dialog, filters by genre, shuffles, and populates concept + authorNote', () => {
        const onPick = mount({});
        expect(dialog()).toBeNull();

        click(trigger());
        expect(dialog()).not.toBeNull();
        expect(cards()).toHaveLength(6);

        const select = dialog()!.querySelector('[data-testid="story-idea-genre"]') as HTMLSelectElement;
        act(() => {
            select.value = 'Mystery';
            select.dispatchEvent(new Event('change', { bubbles: true }));
        });
        expect(cards()).toHaveLength(6);

        const beforeShuffle = cards().map((c) => c.textContent);
        click(dialog()!.querySelector('[data-testid="story-idea-shuffle"]'));
        const afterShuffle = cards().map((c) => c.textContent);
        expect(afterShuffle).toHaveLength(6);
        expect(afterShuffle).not.toEqual(beforeShuffle);

        expect(cards()[0].textContent).not.toMatch(/sensory & lush/i);
        click(cards()[0]);
        expect(onPick).toHaveBeenCalledTimes(1);
        const pick = (onPick as ReturnType<typeof vi.fn>).mock.calls[0][0] as {
            title: string;
            concept: string;
            authorNote: string;
            styleSeed?: { pov?: string; tense?: string; authorial_triangulation?: string; mood?: string };
        };
        expect(pick.title.length).toBeGreaterThan(2);
        expect(pick.concept.length).toBeGreaterThan(20);
        expect(pick.concept).not.toMatch(/sensory & lush/i);
        expect(pick.authorNote).toMatch(/Authorial Voice: Voice inspired by .+, edged with .+\./);
        expect(pick.authorNote).not.toContain('Tone & Mood:');
        expect(pick.authorNote).not.toContain('Narrative Lens:');
        expect(pick.styleSeed?.pov).toMatch(/^(First Person|Third Person, (Close|Omniscient))$/);
        expect(pick.styleSeed?.tense).toMatch(/^(Past|Present) Tense$/);
        expect(pick.styleSeed?.authorial_triangulation?.length).toBeGreaterThan(3);
        expect(dialog()).toBeNull();
    });

    it('hides narrative lens in audio_drama mode', () => {
        const onPick = mount({ writingMode: 'audio_drama' });
        click(trigger());
        expect(cards()[0].textContent).not.toMatch(/\b(past|present) tense\b/i);
        click(cards()[0]);
        const pick = (onPick as ReturnType<typeof vi.fn>).mock.calls[0][0] as {
            authorNote: string;
            styleSeed?: { pov?: string; tense?: string; authorial_triangulation?: string };
        };
        expect(pick.authorNote).not.toContain('Narrative Lens:');
        expect(pick.styleSeed?.pov).toBeUndefined();
        expect(pick.styleSeed?.tense).toBeUndefined();
        expect(pick.styleSeed?.authorial_triangulation?.length).toBeGreaterThan(3);
    });
});
