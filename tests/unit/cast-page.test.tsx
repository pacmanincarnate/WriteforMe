// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StudioFormField } from '@/components';
import { useUiStore } from '@/stores';
import type { CastStory, CastViewProps } from '@/views';
import { castAudio, mountCastPage } from './helpers/castPage';

const NED = {
    id: 'c1',
    name: 'Ned Garrity',
    role: 'Protagonist',
    corner_role: 'MAIN_CHARACTER',
    aliases: ['Garrity'],
    summary: 'A lamplighter of thirty-four.',
    core_desire: 'Get the notebook to the chairman.',
    initial_core_desire: 'Keep Frank out of trouble.',
    core_flaw: 'Hides everything.',
    vocal_cadence: 'A male voice, 34, low and spare.',
    details: {
        history: 'Raised his brother alone.\n[New]: Owes Barnes two pounds.',
        story_events: 'Identified in conceptual worldbuilding\n- Took the notebook.',
        deep_profile: 'I carry a ladder.'
    }
};
const VIOLET = { id: 'c2', name: 'Violet Morgan', role: 'Foil', core_flaw: 'Unspecified flaw' };

const STORY = {
    title: 'The Last Lamp',
    cast: [NED, VIOLET],
    character_states: { 'Ned Garrity': { location: 'The quay', last_updated_scene: 'Scene 1.2' } },
    character_arcs: [{ char_id: 'c1', description: 'Learns to be seen.' }],
    relationships: { 'Ned Garrity->Violet Morgan': { current: 'Grieved', trust_level: 5 } }
} as unknown as CastStory;

describe('the Cast page', () => {
    let page: ReturnType<typeof mountCastPage>;
    const open = (props: Partial<CastViewProps> = {}) => (page = mountCastPage(STORY, props));
    const cards = () => [...page.host.querySelectorAll<HTMLElement>('.character-card')];
    const tabs = () => [...page.reader()!.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent);
    const panel = () => page.reader()!.querySelector('[role="tabpanel"]')!.textContent || '';
    afterEach(() => page.unmount());

    it('says who each person is on a short card, and nothing that is not known', () => {
        open();
        const [ned, violet] = cards().map((card) => card.textContent);
        expect(ned).toContain('A lamplighter of thirty-four.');
        expect(ned).toContain('Keep Frank out of trouble.');
        expect(ned).toContain('Hides everything.');
        // What the last scene made of the wish is not who they are.
        expect(ned).not.toContain('Get the notebook');
        // The voice, the backstory and the interview wait in the reader.
        expect(ned).not.toMatch(/voice|Raised his brother|ladder/);
        expect(violet).not.toContain('Flaw');
        expect(violet).not.toContain('Unspecified');
    });

    it('opens on who they are, and keeps the tab for the next one', () => {
        open();
        page.click('Open Ned Garrity');
        expect(tabs()).toEqual(['Profile', 'In the story', 'Backstory', 'Interview', 'Voice']);
        expect(panel()).toContain('A lamplighter of thirty-four.');
        page.click('Backstory', page.reader()!);
        expect(panel()).toContain('Owes Barnes two pounds.');
        expect(panel()).not.toContain('[New]');
        page.click('Next character', page.reader()!);
        expect(page.reader()!.getAttribute('aria-label')).toBe('Violet Morgan');
        expect(panel().trim()).toBe('Nothing yet');
    });

    it('tells what the story has made of them, with a way to the page that changes it', () => {
        const setView = vi.fn();
        open({ setView });
        page.click('Open Ned Garrity');
        page.click('In the story', page.reader()!);
        expect(panel()).toContain('Took the notebook.');
        expect(panel()).not.toContain('Identified in');
        expect(panel()).toContain('After scene 1.2');
        expect(panel()).toContain('The quay');
        expect(panel()).toContain('What they want nowGet the notebook to the chairman.');
        expect(panel()).toContain('Learns to be seen.');
        expect(panel()).toContain('Violet Morgan · trust 5 of 10');
        page.click('Overview', page.reader()!);
        page.click('Dynamics', page.reader()!);
        expect(setView.mock.calls).toEqual([['dashboard'], ['relationships']]);
    });

    it('edits a text as it is read, and stores the edit on that character', () => {
        const openEditModal = vi.fn();
        open({ openEditModal });
        page.click('Open Ned Garrity');
        page.click('In the story', page.reader()!);
        page.click('Edit Story so far', page.reader()!);
        const [title, text, save] = openEditModal.mock.calls[0];
        expect(title).toBe('Ned Garrity: Story so far');
        expect(text).toBe('• Took the notebook.');
        page.act(() => save('He gave it back.'));
        expect(page.story().cast![0].details!.story_events).toBe(
            'Identified in conceptual worldbuilding\nHe gave it back.'
        );
        expect(page.story().cast![1]).toEqual(VIOLET);
    });

    it('takes a new voice sample from a new interview, but not over one the author wrote', () => {
        const answer =
            '**What do you do?**\n\n"I light the lamps on the quay, all sixty of them, and I put them out again at ' +
            'five. Nobody looks at the man on the ladder. That suits me. My brother says I ought to talk more, ' +
            'and I tell him the lamps have never once complained about it."';
        const editInterview = (story: CastStory) => {
            const openEditModal = vi.fn();
            const audio = castAudio();
            page = mountCastPage(story, { openEditModal, audio });
            page.click('Open Ned Garrity');
            page.click('Interview', page.reader()!);
            page.click('Edit Interview', page.reader()!);
            page.act(() => openEditModal.mock.calls[0][2](answer));
            return audio;
        };
        expect(editInterview(STORY).commitVoiceEditUpdate).toHaveBeenCalledTimes(1);
        page.unmount();
        const locked = { ...STORY, user_edited: { 'cast:c1:reference_text': true } } as CastStory;
        expect(editInterview(locked).commitVoiceEditUpdate).not.toHaveBeenCalled();
        expect(page.story().cast![0].details!.deep_profile).toBe(answer);
    });

    it('keeps the voice on a tab of its own, which plays and changes this speaker', () => {
        const audio = castAudio();
        open({ audio });
        page.click('Open Ned Garrity');
        page.click('Voice', page.reader()!);
        expect(panel()).toContain('A male voice, 34, low and spare.');
        page.click('Listen', page.reader()!);
        expect(audio.testAuditionCharacterVoice).toHaveBeenCalledWith(expect.objectContaining({ id: 'c1' }));
        page.click('Edit Sounds like', page.reader()!);
        expect(audio.handleEditCharacterVoiceProfile).toHaveBeenCalledTimes(1);
    });

    it('offers the voice their profile gives while the stored one says something else', () => {
        const audio = castAudio();
        open({ audio });
        page.click('Open Ned Garrity');
        page.click('Voice', page.reader()!);
        page.click('Match the profile of Ned Garrity', page.reader()!);
        const [who, voice] = vi.mocked(audio.handleEditCharacterVoiceProfile).mock.calls[0];
        expect(who).toMatchObject({ id: 'c1' });
        expect(voice).toMatch(/^A young adult male voice, mid-thirties, /);
        page.unmount();

        const cast = [{ ...STORY.cast![0], vocal_cadence: voice }];
        page = mountCastPage({ ...STORY, cast } as CastStory, { audio });
        page.click('Open Ned Garrity');
        page.click('Voice', page.reader()!);
        expect(panel()).toContain(voice);
        expect(panel()).not.toContain('Match the profile');
    });

    it('has no voice to show where the voice of the device reads everyone', () => {
        open({ audio: castAudio({ backend: 'system' }) });
        page.click('Open Ned Garrity');
        expect(tabs()).not.toContain('Voice');
    });

    it('changes the short facts where they are read', () => {
        open();
        page.click('Open Ned Garrity');
        page.choose('Role', 'Antagonist');
        page.choose('Part in the dilemma', 'The warning');
        expect(page.story().cast![0]).toMatchObject({ role: 'Antagonist', corner_role: 'THE_WARNING' });
        // What this part asks for can be filled in now.
        expect(panel()).toContain('What they show the main character');
    });

    it('goes through the tabs with the arrow keys, and through the cast from outside them', () => {
        open();
        page.click('Open Ned Garrity');
        const press = (key: string) =>
            page.act(() =>
                document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
            );
        const selected = () =>
            page.reader()!.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')!;
        page.act(() => selected().focus());
        press('ArrowRight');
        expect(selected().textContent).toBe('In the story');
        expect(document.activeElement).toBe(selected());
        press('End');
        press('ArrowRight');
        expect(selected().textContent).toBe('Profile');
        // One stop for the tabs, one for the text, which the keyboard scrolls.
        expect(page.reader()!.querySelectorAll('[role="tab"][tabindex="0"]')).toHaveLength(1);
        page.act(() => page.reader()!.querySelector<HTMLElement>('[role="tabpanel"]')!.focus());
        press('ArrowRight');
        expect(page.reader()!.getAttribute('aria-label')).toBe('Violet Morgan');
    });

    it('counts the warnings beside the title, and leads to them', () => {
        open();
        const board = page.host.querySelector<HTMLDetailsElement>('[data-testid="cast-board"]')!;
        board.scrollIntoView = vi.fn();
        expect(board.open).toBe(false);
        page.click(page.host.querySelector('[data-testid="cast-check-count"]')!.textContent!);
        expect(board.open).toBe(true);
        expect(document.activeElement).toBe(board.querySelector('summary'));
    });

    /** Types another name in the title and leaves it. */
    const rename = (name: string) => {
        const title = page.reader()!.querySelector('textarea')!;
        const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
        page.act(() => {
            set.call(title, name);
            title.dispatchEvent(new Event('input', { bubbles: true }));
        });
        page.act(() => title.dispatchEvent(new FocusEvent('focusout', { bubbles: true })));
        return page.reader()!.querySelector('textarea')!.value;
    };

    it('keeps what happened to someone who gets another name', () => {
        open();
        page.click('Open Ned Garrity');
        expect(rename('Tom Garrity')).toBe('Tom Garrity');
        page.click('In the story');
        expect(panel()).toContain('The quay');
        expect(panel()).toContain('Grieved');
    });

    it('does not take the name of someone else', () => {
        open();
        page.click('Open Ned Garrity');
        expect(rename('Violet Morgan')).toBe('Violet Morgan');
        expect(page.reader()!.querySelector('[role="alert"]')!.textContent).toBe('Already in the cast');
        expect(page.story().cast).toBe(STORY.cast);
        expect(rename('Tom Garrity')).toBe('Tom Garrity');
        expect(page.reader()!.querySelector('[role="alert"]')).toBeNull();
    });

    it('removes a character after asking, and puts them back', async () => {
        const showToast = vi.fn();
        open({ showToast });
        page.click('Open Ned Garrity');
        page.click('Remove from the cast');
        const asked = useUiStore.getState().confirmModalState;
        expect(asked?.title).toBe('Remove Ned Garrity from the cast?');
        expect(page.story().cast).toHaveLength(2);
        await act(async () => asked?.onConfirm?.());
        await vi.waitFor(() => expect(page.story().cast).toEqual([VIOLET]));
        expect(page.story().relationships).toEqual({});
        expect(page.reader()).toBeNull();
        const [, , undo] = showToast.mock.lastCall!;
        page.act(() => undo.onAction());
        expect(page.story().cast).toEqual(STORY.cast);
        expect(page.story().relationships).toEqual(STORY.relationships);
    });

    it('adds a character from a name alone', () => {
        const openFormModal = vi.fn();
        const showToast = vi.fn();
        open({ openFormModal, showToast });
        page.click('Add character');
        const form = openFormModal.mock.calls[0][0];
        expect(
            form.fields.filter((f: StudioFormField) => f.required).map((f: StudioFormField) => f.key)
        ).toEqual(['name']);
        page.act(() => form.onSubmit({ name: 'Ada Barnes' }));
        expect(cards()).toHaveLength(3);
        expect(cards()[2].textContent).toContain('Ada Barnes');
        expect(showToast).toHaveBeenCalledWith('“Ada Barnes” added', 'success');
    });
});
