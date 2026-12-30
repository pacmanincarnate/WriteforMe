import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { STORY_FORM_BANK } from '@/config';
import {
    buildSceneCountTargetBlock,
    computeNovelProgressEstimate,
    computeSceneWordTarget,
    computeSequenceLengthPlan,
    formatSequenceStoryScale,
    formSequenceCount,
    formsForLength
} from '@/domain/story';
import type { StoryForm } from '@/types';
import { WordCountField } from '@/views/setup/WordCountField';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Writes a whole book the way Autopilot does, with a model that writes 15% more than it is asked. */
function writeBook(targetWords: number, bookType: string, form: StoryForm, overrun = 1.15) {
    const story: Record<string, unknown> & { scenes: Record<string, unknown[]>; prose: Record<string, unknown> } = {
        target_word_count: targetWords,
        book_type: bookType,
        form,
        scenes: {},
        prose: {}
    };
    let words = 0;
    for (let seq = 0; seq < formSequenceCount(form); seq++) {
        const plan = computeSequenceLengthPlan(story as never, seq);
        expect(plan.floor).toBeLessThanOrEqual(plan.idealScenes);
        expect(plan.rangeMin).toBeLessThanOrEqual(plan.rangeMax);
        story.scenes[`${seq}`] = Array.from({ length: plan.idealScenes }, (_, i) => ({ title: `Scene ${i + 1}` }));
        for (let sc = 0; sc < plan.idealScenes; sc++) {
            const { targetWords: asked } = computeSceneWordTarget(story as never, seq, sc);
            const written = Math.round(asked * overrun);
            story.prose[`${seq}-${sc}`] = { final: Array(written).fill('word').join(' '), target_words: asked };
            words += written;
        }
    }
    return words;
}

const form = (id: string) => STORY_FORM_BANK.find((entry) => entry.form.id === id)!.form;

describe('a book comes out about as long as the author asked', () => {
    it.each([
        [3000, 'custom', 'short_story'],
        [6000, 'custom', 'short_story'],
        [6000, 'custom', 'fichtean'],
        [6000, 'custom', 'eight_sequence'],
        [10000, 'custom', 'eight_sequence'],
        [20000, 'short_story', 'eight_sequence'],
        [20000, 'short_story', 'short_story'],
        [20000, 'short_story', 'beat_sheet'],
        [40000, 'novella', 'eight_sequence'],
        [80000, 'popular', 'eight_sequence'],
        [100000, 'full_length', 'heros_journey'],
        [200000, 'epic', 'eight_sequence']
    ])('%i words (%s, %s)', (target, bookType, formId) => {
        const words = writeBook(target, bookType, form(formId));
        expect(words / target).toBeGreaterThan(0.8);
        expect(words / target).toBeLessThan(1.2);
    });

    it('a long book keeps the scene counts it always had', () => {
        const story = { target_word_count: 80000, book_type: 'popular', form: form('eight_sequence') };
        const plan = (seq: number) => computeSequenceLengthPlan(story as never, seq);
        expect(plan(0)).toMatchObject({ floor: 3, idealScenes: 5, rangeMin: 4, rangeMax: 6, sceneWordTarget: 1500 });
        expect(plan(6)).toMatchObject({ floor: 6, idealScenes: 8, rangeMin: 7, rangeMax: 9, sceneWordTarget: 1691 });
    });

    it('a short story is planned in single scenes and says so', () => {
        const story = { target_word_count: 6000, book_type: 'custom', form: form('short_story') } as never;
        const plan = computeSequenceLengthPlan(story, 0);
        expect(plan).toMatchObject({ targetWords: 6000, floor: 1, idealScenes: 1, rangeMin: 1, rangeMax: 1 });
        expect(plan.justification).toContain('6,000 words');
        expect(plan.justification).toContain('(Hook)');
        expect(buildSceneCountTargetBlock(plan, 0)).toContain('Exactly 1 scene');
        expect(formatSequenceStoryScale(story, form('short_story'))).toContain('a single scene');
        expect(computeNovelProgressEstimate(story)).toMatchObject({ targetWords: 6000, totalScenes: 5 });
    });

    it('a short book is only offered forms its words can fill', () => {
        const ids = (words: number) => formsForLength(words).map((entry) => entry.form.id);
        expect(ids(6000)).toContain('short_story');
        expect(ids(6000)).not.toContain('eight_sequence');
        expect(ids(1500).length).toBeGreaterThan(2);
        expect(ids(80000)).toHaveLength(STORY_FORM_BANK.length);
    });
});

describe('WordCountField', () => {
    it('lets a number be typed digit by digit and brings it into range at the end', () => {
        const host = document.body.appendChild(document.createElement('div'));
        const root = createRoot(host);
        const onChange = vi.fn();
        act(() => root.render(<WordCountField value={80000} onChange={onChange} />));
        const box = host.querySelector('input')!;
        const type = (text: string) =>
            act(() => {
                Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(box, text);
                box.dispatchEvent(new Event('input', { bubbles: true }));
            });
        type('6');
        expect(box.value).toBe('6');
        expect(onChange).not.toHaveBeenCalled();
        type('6000');
        expect(onChange).toHaveBeenLastCalledWith(6000);

        type('50');
        act(() => void box.dispatchEvent(new FocusEvent('focusout', { bubbles: true })));
        expect(box.value).toBe('1000');
        expect(onChange).toHaveBeenLastCalledWith(1000);
        act(() => root.unmount());
        host.remove();
    });
});
