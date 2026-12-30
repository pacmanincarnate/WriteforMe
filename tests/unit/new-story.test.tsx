import { act, createRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultStoryTemplate, hasStoryStarted } from '@/domain/lifecycle';
import { describeSetupPicks, SETUP_OPTION_NAMES } from '@/domain/story';
import type { MainServiceSource } from '@/hooks';
import { forgetKeyStates } from '@/services/llm';
import { useUiStore } from '@/stores';
import { SetupView } from '@/views/setup/SetupView';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const initStory = vi.fn();
const handleAutopilot = vi.fn();

function NewStory({ concept, apiKey, devProvider = 'gemini' }: { concept: string; apiKey: string; devProvider?: string }) {
    const [text, setText] = useState({ title: '', concept, note: '' });
    const [key, setKey] = useState(apiKey);
    const nothing = vi.fn();
    const mainService = {
        devProvider,
        apiKey: key,
        setApiKey: setKey,
        openRouterKey: '',
        nanoGptKey: '',
        anthropicKey: ''
    } as unknown as MainServiceSource;
    return (
        <SetupView
            mainService={mainService}
            inputTitle={text.title}
            setInputTitle={(title) => setText((t) => ({ ...t, title }))}
            inputConcept={text.concept}
            setInputConcept={(next) => setText((t) => ({ ...t, concept: next }))}
            inputAuthorNote={text.note}
            setInputAuthorNote={(note) => setText((t) => ({ ...t, note }))}
            inputBookType="popular"
            setInputBookType={nothing}
            inputCustomWords={80000}
            setInputCustomWords={nothing}
            inputWritingMode="novel"
            setInputWritingMode={nothing}
            importedLoreFiles={[]}
            importingLore={false}
            isDraggingSetupLore={false}
            setIsDraggingSetupLore={nothing}
            loreInputRef={createRef<HTMLInputElement>()}
            handleLoreImport={nothing}
            handleUpdateLoreFile={nothing}
            handleRemoveLoreFile={nothing}
            clearImportedLore={nothing}
            loading={false}
            continuousAutopilot={false}
            initStory={initStory}
            handleAutopilot={handleAutopilot}
        />
    );
}

const show = (props: Parameters<typeof NewStory>[0]) => act(() => root.render(<NewStory {...props} />));
const button = (name: string) =>
    [...document.querySelectorAll('button')].find((b) => b.textContent?.includes(name)) as HTMLButtonElement;
const conceptField = () => host.querySelector('textarea[aria-label="Concept"]') as HTMLTextAreaElement;
const service = () => host.querySelector('[data-testid="setup-service"]');

beforeEach(() => {
    vi.clearAllMocks();
    forgetKeyStates();
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })));
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
});
afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
});

describe('New Story', () => {
    it('asks for the key where it is needed, and starts nothing without one', () => {
        show({ concept: 'A door in the sea.', apiKey: '' });
        expect(service()).not.toBeNull();
        act(() => button('Start Autopilot').click());
        act(() => button('Create Story').click());
        expect(handleAutopilot).not.toHaveBeenCalled();
        expect(initStory).not.toHaveBeenCalled();
        expect(document.activeElement).toBe(service()!.querySelector('input'));
        expect(service()!.textContent).toContain('A story needs a key first');
    });

    it('does not mention services to someone who has a key, or whose service needs none', () => {
        show({ concept: '', apiKey: 'k' });
        expect(service()).toBeNull();
        show({ concept: '', apiKey: '', devProvider: 'koboldcpp' });
        expect(service()).toBeNull();
    });

    it('asks for another key when the stored one stopped working', async () => {
        vi.useFakeTimers();
        vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 400 })));
        show({ concept: '', apiKey: 'old' });
        expect(service()).toBeNull();
        await act(async () => {
            await vi.advanceTimersByTimeAsync(600);
        });
        expect(service()!.textContent).toContain('Gemini did not accept this key');
        vi.useRealTimers();
    });

    it('goes to the concept when it is empty, and says so', () => {
        show({ concept: '  ', apiKey: 'k' });
        act(() => button('Create Story').click());
        expect(initStory).not.toHaveBeenCalled();
        expect(document.activeElement).toBe(conceptField());
        expect(host.textContent).toContain('A story needs a concept first');
    });

    it('starts with a key and a concept', () => {
        show({ concept: 'A door in the sea.', apiKey: 'k' });
        act(() => button('Create Story').click());
        act(() => button('Start Autopilot').click());
        expect(initStory).toHaveBeenCalledWith(false, { fromSetup: true });
        expect(handleAutopilot).toHaveBeenCalledWith({ fromSetup: true });
    });

    const takeIdea = () => {
        act(() => button('Story Ideas').click());
        act(() => (document.querySelector('[data-testid="story-idea-card"]') as HTMLButtonElement).click());
    };

    it('gives the typed text back when an idea replaced it', () => {
        show({ concept: 'My own words.', apiKey: 'k' });
        takeIdea();
        expect(conceptField().value).not.toBe('My own words.');
        act(() => (useUiStore.getState().toast!.onAction as () => void)());
        expect(conceptField().value).toBe('My own words.');
    });

    it('does not offer Undo when nothing was typed', () => {
        act(() => useUiStore.setState({ toast: null }));
        show({ concept: '', apiKey: 'k' });
        takeIdea();
        expect(useUiStore.getState().toast).toBeNull();
    });
});

describe('describeSetupPicks', () => {
    const none = { writingMode: '', storyForm: '', authorNote: false, series: '', content: '', documents: 0 };
    it('names what can be picked, then what was', () => {
        expect(describeSetupPicks(none)).toBe(SETUP_OPTION_NAMES);
        expect(describeSetupPicks({ ...none, writingMode: 'Audio Drama', documents: 2 })).toBe('Audio Drama · 2 documents');
    });
});

describe('hasStoryStarted', () => {
    const blank = () => createDefaultStoryTemplate() as unknown as Record<string, unknown>;
    it('is false for the blank story the app keeps while there is none', () => {
        expect(hasStoryStarted(blank())).toBe(false);
        expect(hasStoryStarted(null)).toBe(false);
    });
    it.each([
        ['a concept', { concept: 'A door in the sea.' }],
        ['a title', { title: 'Salt' }],
        ['a character', { cast: [{ name: 'Mara' }] }],
        ['lore', { lore: [{ topic: 'Harbor' }] }],
        ['an author note', { author_note: 'Dry humour' }]
    ])('is true with %s', (_name, part) => {
        expect(hasStoryStarted({ ...blank(), ...part })).toBe(true);
    });
});
