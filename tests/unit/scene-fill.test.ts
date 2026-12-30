import { describe, expect, it, vi } from 'vitest';
import {
    applyNewScenes,
    applySceneFill,
    buildSceneFillPrompt,
    missingSceneCount,
    parseNewScenes,
    parseSceneFill,
    unplannedSceneCounts
} from '@/domain/story';
import { fillEmptyScenes } from '@/pipeline/sceneFill';
import type { PipelineRuntimeContext } from '@/pipeline';

vi.mock('@/services/storage', () => ({ storyStore: { saveStory: vi.fn(async () => {}) } }));
vi.mock('@/pipeline/restorePoint', () => ({ markRestorePoint: vi.fn(async () => {}) }));

const story = () => ({
    id: 's1',
    concept: 'A clerk finds a second ledger.',
    cast: [
        { id: 'c1', name: 'Imre', role: 'Clerk' },
        { id: 'c2', name: 'Dace', role: 'Factor' }
    ],
    threads: [{ id: 'T1', name: 'The Night Ledger' }],
    sequences: [{ number: 1, title: 'Counting House', description: 'Imre finds the ledger.' }],
    scenes: {
        '0': [
            {
                id: '1.1',
                number: '1.1',
                title: 'Ink',
                pov_character: 'Imre',
                scene_events: 'She counts.',
                exit_hook: 'A page is missing.'
            },
            {
                id: '1.2',
                number: '1.2',
                title: 'The Second Ledger',
                pov_character: 'Imre',
                active_thread_ids: ['T1']
            }
        ],
        '1': [{ id: '2.1', number: '2.1', title: 'Seal', pov_character: 'Dace' }]
    },
    prose: {}
});

const reply = (number: string) => `<scenes>
<scene number="${number}">
  <setting>The counting house, before dawn.</setting>
  <characters_present>Imre, dace</characters_present>
  <scene_events>Imre opens the cage and finds a second book.</scene_events>
  <goal>Find the missing page.</goal>
  <value_shift>trust -> doubt</value_shift>
  <exit_hook>Footsteps on the stair.</exit_hook>
  <title>Not the author's title</title>
</scene>
</scenes>`;

describe('scene fill', () => {
    it('counts title-only scenes by sequence', () => {
        expect([...unplannedSceneCounts(story())]).toEqual([
            [0, 1],
            [1, 1]
        ]);
    });

    it('shows the model the whole row and marks what to fill', () => {
        const prompt = buildSceneFillPrompt(story(), 0);
        expect(prompt).toContain('<scene number="1.1">');
        expect(prompt).toContain('<scene number="1.2" fill="true">');
        expect(prompt).toContain('<plot_threads>The Night Ledger</plot_threads>');
        expect(prompt).toContain('A page is missing.');
        expect(prompt).toContain('- Imre: Clerk');
        expect(prompt).toContain('<scene_after_this_sequence>');
    });

    it('reads a reply and keeps the author’s title, narrator and thread', () => {
        const fills = parseSceneFill(reply('1.2'));
        expect(fills.get('1.2')).not.toHaveProperty('title');
        const result = applySceneFill(story(), 0, fills);
        expect(result.filled).toBe(1);
        expect(result.story.scenes['0'][1]).toMatchObject({
            title: 'The Second Ledger',
            pov_character: 'Imre',
            active_thread_ids: ['T1'],
            scene_events: 'Imre opens the cage and finds a second book.',
            goal: 'Find the missing page.',
            characters_present: ['Imre', 'Dace'],
            value_shift: { start_state: 'trust', end_state: 'doubt' }
        });
    });

    it('leaves a planned scene and an uncovered scene alone', () => {
        const s = story();
        expect(applySceneFill(s, 0, parseSceneFill(reply('1.1'))).story).toBe(s);
        expect(parseSceneFill('<scene number="1.2"><goal>x</goal></scene>').size).toBe(0);
    });

    it('reads a field the model closed with the wrong tag', () => {
        const fills = parseSceneFill(
            '<scene number="1.2">\n  <scene_events>She opens the cage.</goal>\n  <goal>Find the page.</goal>\n</scene>'
        );
        expect(fills.get('1.2')).toEqual({
            scene_events: 'She opens the cage.',
            goal: 'Find the page.'
        });
    });

    it('counts the scenes a hand-started sequence still needs, and none once it was planned', () => {
        const s = story();
        expect(missingSceneCount(s, 0)).toBeGreaterThan(0);
        expect(missingSceneCount(s, 2)).toBe(0);
        expect(missingSceneCount({ ...s, prose: { '0-0': { final: 'Text.' } } }, 0)).toBe(0);
        expect(missingSceneCount({ ...s, length_control: { sequences: { '0': { floor: 3 } } } }, 0)).toBe(0);
    });

    it('adds new scenes around the author’s and says where theirs went', () => {
        const added = (after: string, title: string) =>
            `<scene after="${after}"><title>${title}</title><pov_character>Dace</pov_character><plot_threads>The Night Ledger</plot_threads><scene_events>Something happens.</scene_events></scene>`;
        const scenes = parseNewScenes(
            `${added('1.2', 'Last')}${added('start', 'First')}${added('1.1', 'Middle')}${added('1.1', 'One too many')}<scene after="1.1"><title>No events</title></scene>`
        );
        expect(scenes.map((scene) => scene.afterCount)).toEqual([2, 0, 1, 1]);
        const result = applyNewScenes(story(), 0, scenes, 3);
        expect(result.added).toBe(3);
        expect(result.movedTo).toEqual([1, 3]);
        const row = result.story.scenes['0'] as Array<Record<string, unknown>>;
        expect(row.map((scene) => `${scene.number} ${scene.title}`)).toEqual([
            '1.1 First',
            '1.2 Ink',
            '1.3 Middle',
            '1.4 The Second Ledger',
            '1.5 Last'
        ]);
        expect(row[0]).toMatchObject({
            pov_character: 'Dace',
            active_thread_ids: ['T1'],
            user_edited: false
        });
        expect(row[1]).toMatchObject({ scene_events: 'She counts.', exit_hook: 'A page is missing.' });
    });

    it('asks for new scenes only when some are wanted', () => {
        expect(buildSceneFillPrompt(story(), 0)).not.toContain('<new_scenes');
        const prompt = buildSceneFillPrompt(story(), 0, 2);
        expect(prompt).toContain('<new_scenes count="2">');
        expect(prompt).toContain('FILL IN THE SCENES MARKED fill="true" AND ADD 2 NEW SCENES');
    });

    it('fills every sequence that holds an empty scene, one call each', async () => {
        let current: Record<string, unknown> = story();
        const callAI = vi
            .fn()
            .mockResolvedValueOnce(reply('1.2'))
            .mockResolvedValueOnce('nothing useful')
            .mockResolvedValueOnce(reply('2.1'));
        const showToast = vi.fn();
        const ctx = {
            getStory: () => current,
            setStory: (updater: (prev: Record<string, unknown>) => Record<string, unknown>) =>
                (current = updater(current)),
            callAI,
            showToast,
            setLoading: vi.fn(),
            setLoadingStep: vi.fn()
        } as unknown as PipelineRuntimeContext;
        expect(await fillEmptyScenes(ctx)).toBe(2);
        expect(callAI.mock.calls.map((call) => call[3])).toEqual([
            'Scene Filler',
            'Scene Filler',
            'Scene Filler (Retry)'
        ]);
        expect(unplannedSceneCounts(current).size).toBe(0);
        expect(showToast).toHaveBeenCalledWith(
            'Planned 2 scenes',
            'success',
            expect.objectContaining({ actionLabel: 'Undo' })
        );
    });
});
