import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { STORAGE_KEYS } from '@/config';
import {
    buildGenreToneStyleBlocks,
    buildInterviewNarrationGuidance,
    narrationSpecLines,
    narrationSummary,
    readRememberedNarration,
    rememberNarration,
    storyNarration
} from '@/domain/story';
import { extractPersonalizedReferenceTextFromInterview } from '@/domain/audio';
import { NarrationPicker } from '@/views/dashboard/NarrationPicker';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => localStorage.removeItem(STORAGE_KEYS.narrationDefaults));

describe('narration: point of view and tense', () => {
    it('falls back to what every earlier story was told in', () => {
        expect(storyNarration(undefined)).toEqual({ pov: 'Third Person, Close', tense: 'Present Tense' });
        expect(storyNarration({ pov: 'Third-Person Limited', tense: 'past' })).toEqual({
            pov: 'Third Person, Close',
            tense: 'Past Tense'
        });
        expect(storyNarration({ pov: '1st person', tense: 'nonsense' })).toEqual({
            pov: 'First Person',
            tense: 'Present Tense'
        });
    });

    it('sends the pick to the Writer with what the point of view means', () => {
        const lines = narrationSpecLines({ pov: 'Third Person, Omniscient', tense: 'Past Tense' });
        expect(lines).toContain('<narrative_pov>Third Person, Omniscient: a narrator who may tell');
        expect(lines).toContain('<narrative_tense>Past Tense</narrative_tense>');

        const block = buildGenreToneStyleBlocks({ pov: 'First Person', tense: 'Past Tense' }, { includeTechnicalSpecs: true });
        expect(block).toContain('<narrative_pov>First Person: the scene');
        expect(block).toContain('<narrative_tense>Past Tense</narrative_tense>');
        expect(buildGenreToneStyleBlocks({ pov: 'First Person' })).not.toContain('narrative_pov');
    });

    it('remembers the last pick for the next new story', () => {
        expect(readRememberedNarration()).toEqual({});
        rememberNarration({ tense: 'Past Tense' });
        rememberNarration({ pov: 'First Person' });
        expect(readRememberedNarration()).toEqual({ pov: 'First Person', tense: 'Past Tense' });
        localStorage.setItem(STORAGE_KEYS.narrationDefaults, '{broken');
        expect(readRememberedNarration()).toEqual({});
    });

    it('matches interview examples to story POV and tense while keeping spoken quotes extractable', () => {
        const combos = [
            { pov: 'First Person', tense: 'Past Tense', snippet: '"I didn\'t look up', expectedVerb: 'I rubbed my thumb' },
            { pov: 'First Person', tense: 'Present Tense', snippet: 'I don\'t look up', expectedVerb: 'I rub my thumb' },
            { pov: 'Third Person, Close', tense: 'Past Tense', snippet: 'Martin didn\'t look up', expectedVerb: 'He rubbed his thumb' },
            { pov: 'Third Person, Close', tense: 'Present Tense', snippet: 'Martin doesn\'t look up', expectedVerb: 'He rubs his thumb' }
        ];
        for (const c of combos) {
            const g = buildInterviewNarrationGuidance({ pov: c.pov, tense: c.tense });
            expect(g.xmlBlock).toContain('<interview_voice_format>');
            expect(g.xmlBlock).toContain(c.expectedVerb);
            const refText = extractPersonalizedReferenceTextFromInterview(g.xmlBlock);
            expect(refText.length).toBeGreaterThan(20);
        }
    });
});

describe('NarrationPicker', () => {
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

    it('shows the story choice and reports a new one', () => {
        const changes: unknown[] = [];
        act(() => root.render(<NarrationPicker style={{ tense: 'Past Tense' }} onChange={(c) => changes.push(c)} />));
        const checked = () =>
            Array.from(container.querySelectorAll('[role="radio"][aria-checked="true"]')).map((b) => b.textContent);
        expect(checked()).toEqual(['Close third', 'Past tense']);

        const radio = (text: string) =>
            Array.from(container.querySelectorAll('[role="radio"]')).find((b) => b.textContent === text) as HTMLButtonElement;
        act(() => radio('First person').click());
        act(() => radio('Past tense').click());
        expect(changes).toEqual([{ pov: 'First Person' }]);
        expect(readRememberedNarration()).toEqual({ pov: 'First Person' });
    });

    it('is one tab stop per bar and moves the pick with the arrow keys', () => {
        const changes: unknown[] = [];
        act(() => root.render(<NarrationPicker style={{}} onChange={(c) => changes.push(c)} />));
        const stops = Array.from(container.querySelectorAll('[role="radio"]')).filter(
            (b) => (b as HTMLElement).tabIndex === 0
        );
        expect(stops.map((b) => b.textContent)).toEqual(['Close third', 'Present tense']);
        const group = container.querySelector('[aria-label="Point of view"]') as HTMLElement;
        act(() => {
            group.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
        });
        expect(changes).toEqual([{ pov: 'Third Person, Omniscient' }]);
        expect(document.activeElement?.textContent).toBe('Omniscient');
        expect(narrationSummary({ pov: 'First Person', tense: 'Past Tense' })).toBe('First person · Past tense');
    });
});
