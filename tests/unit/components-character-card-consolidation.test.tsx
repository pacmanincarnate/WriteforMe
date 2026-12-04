// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    CharacterCard,
    characterReaderSections,
    type CharacterCardCharacter
} from '@/components';

const SAMPLE_CHAR: CharacterCardCharacter = {
    id: 'char_mara',
    name: 'Mara Vance',
    role: 'Protagonist (Diver)',
    summary: 'A salvage diver haunted by a lost bell.',
    core_desire: 'Recover the sunken logbook before the tide takes it.',
    core_flaw: 'Refuses to ask anyone to hold her lifeline.',
    vocal_cadence: 'A low contralto female voice, 34, measured pace, guarded calm, gravelly edge, audiobook narration.',
    details: {
        history: 'Grew up on Pier Four repairing brass helmets.',
        story_events: 'Arrived at the outer breakwater at dawn.',
        deep_profile: 'I never liked the sound of a winch when nobody is watching it.'
    }
};

describe('CharacterCard canonical consolidation', () => {
    let host: HTMLDivElement;
    let root: Root;
    const onEdit = vi.fn();
    const onRead = vi.fn();

    beforeEach(() => {
        (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
        vi.clearAllMocks();
        host = document.createElement('div');
        document.body.appendChild(host);
        root = createRoot(host);
        act(() =>
            root.render(
                <CharacterCard
                    c={SAMPLE_CHAR}
                    onEdit={onEdit}
                    onRead={onRead}
                />
            )
        );
    });

    afterEach(() => {
        act(() => root.unmount());
        host.remove();
    });

    const click = (el: Element | null | undefined) =>
        act(() => {
            el?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });

    it('renders Core Yearning & Motivation from core_desire and edits core_desire', () => {
        expect(host.textContent).toContain('Core Yearning & Motivation');
        expect(host.textContent).toContain(SAMPLE_CHAR.core_desire);

        const editBtn = host.querySelector('[title="Edit Yearning & Motivation"]');
        expect(editBtn).not.toBeNull();
        click(editBtn);

        expect(onEdit).toHaveBeenCalledWith(
            'core_desire',
            'Yearning & Motivation',
            SAMPLE_CHAR.core_desire
        );
    });

    it('renders Safety Habit / Core Flaw from core_flaw and edits core_flaw', () => {
        expect(host.textContent).toContain('Safety Habit / Core Flaw');
        expect(host.textContent).toContain(SAMPLE_CHAR.core_flaw);

        const editBtn = host.querySelector('[title="Edit Safety Habit / Core Flaw"]');
        expect(editBtn).not.toBeNull();
        click(editBtn);

        expect(onEdit).toHaveBeenCalledWith(
            'core_flaw',
            'Safety Habit / Core Flaw',
            SAMPLE_CHAR.core_flaw
        );
    });

    it('keeps Backstory, Current Status & Arc, vocal_cadence, and deep_profile visible and editable', () => {
        expect(host.textContent).toContain('Backstory');
        expect(host.textContent).toContain(SAMPLE_CHAR.details!.history);
        expect(host.textContent).toContain('Current Status & Arc');
        expect(host.textContent).toContain(SAMPLE_CHAR.details!.story_events);
        expect(host.textContent).toContain(SAMPLE_CHAR.vocal_cadence);

        click(host.querySelector('[title="Edit History"]'));
        expect(onEdit).toHaveBeenCalledWith('details.history', 'History', SAMPLE_CHAR.details!.history);

        click(host.querySelector('[title="Edit Status"]'));
        expect(onEdit).toHaveBeenCalledWith(
            'details.story_events',
            'Status',
            SAMPLE_CHAR.details!.story_events
        );

        click(
            host.querySelector(
                '[title="Edit Voice Profile (Gender, Age, Pitch, Pace, Emotion, Characteristics, Use Case)"]'
            )
        );
        expect(onEdit).toHaveBeenCalledWith(
            'vocal_cadence',
            'Voice Profile (Breeze 2 Instruct Prompt)',
            `A young adult female voice. ${SAMPLE_CHAR.vocal_cadence}`
        );

        const interviewBtn = Array.from(host.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('Interview')
        );
        expect(interviewBtn).toBeDefined();
        click(interviewBtn);
        expect(onRead).toHaveBeenCalledWith('interview');
    });
});

describe('characterReaderSections canonical fields', () => {
    it('includes core_desire, core_flaw, details.history, details.story_events, vocal_cadence, and details.deep_profile', () => {
        const sections = characterReaderSections(SAMPLE_CHAR);
        const allParts = sections.flatMap((s) => s.parts);
        const fields = allParts.map((p) => p.field);

        expect(fields).toContain('core_desire');
        expect(fields).toContain('core_flaw');
        expect(fields).toContain('details.history');
        expect(fields).toContain('details.story_events');
        expect(fields).toContain('vocal_cadence');
        expect(fields).toContain('details.deep_profile');
        expect(fields).not.toContain('details.goals');
    });
});
