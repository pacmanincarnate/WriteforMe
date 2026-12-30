/**
 * Request Change, story side: every field a plan can touch is shown with what stands there now
 * and what will stand there, aimed at the scene the step will really find.
 */

import { describe, expect, it } from 'vitest';
import { PROMPTS } from '@/prompts';
import {
    changesMadeText,
    DIRECTIVE_ACTION_META,
    DIRECTIVE_FIELDS,
    directiveChangeLoss,
    directiveChangeRows,
    directiveChangeTitle,
    isDirectiveChangeEmpty,
    parseDirectivePlan,
    plainPlanText,
    plannedChanges,
    type ChangeStory,
    type DirectiveActionInput
} from '@/domain/story';

const story = {
    title: 'The Salt Clock',
    acts: [{ number: 1, title: 'Salt and Ink' }],
    sequences: [
        { number: 1, parent_act: 1, title: 'The Ledger' },
        { number: 2, parent_act: 1, title: 'The Wharf' }
    ],
    scenes: {
        '0': [
            { number: '1.1', title: 'The Page', scene_events: 'Maren finds the scraped page.', exit_hook: 'Keys at the door.' },
            { number: '1.2', title: 'The Office', scene_events: 'She asks who signed.' }
        ],
        '1': []
    },
    prose: { '0-0': { final: 'Maren tilted the ledger to the lamp.' } },
    cast: [
        { id: 'c1', name: 'Maren Vance', core_flaw: 'Refuses help' },
        { id: 'c2', name: 'Tomas Kell' }
    ],
    relationships: { 'Maren Vance->Tomas Kell': { current: 'Wary respect', trust_level: 4 } },
    threads: [{ id: 'T1', name: 'The scraped page', description: 'Who did it?' }]
} as unknown as ChangeStory;

const scene = (action_type: string, target_scene_idx: number, details = {}, more = {}): DirectiveActionInput => ({
    action_type,
    target_act_idx: 0,
    target_sequence_idx: 0,
    target_scene_idx,
    details,
    ...more
});
const shown = (action: DirectiveActionInput) =>
    directiveChangeRows(action, story).map((row) => [row.field.label, row.before, row.after]);

describe('fields of a requested change', () => {
    const prompt = PROMPTS.directivePlanner as string;
    /** Where the planner puts a step, and names it goes by; none of these is a field of the story. */
    const PLACING =
        /^(target_|insert_at_idx$|to_idx$|find_text$|replace_text$|line_edits$|relationship_key$|from_name$|to_name$|thread_id$|secret_id$|char_id$|holder_id$|proposition_id$|scene_coord$|author_note$|act_mandate$|id$)/;

    it.each(Object.keys(DIRECTIVE_ACTION_META))('%s: every field the planner may send can be shown and edited', (type) => {
        const line = prompt.split('\n').find((row) => row.trim().startsWith(`- \`${type}\`:`));
        expect(line, `${type} is not described to the planner`).toBeTruthy();
        const named = [...(line || '').matchAll(/`([a-z][a-z_]*)`/g)].map((match) => match[1]);
        const known = DIRECTIVE_FIELDS[type].map((field) => field.key);
        const unknown = named.filter((key) => !PLACING.test(key) && !known.includes(key));
        // Words the planner is told that are not fields: scopes, a store, and two other ways to name a target.
        const words = ['auto', 'sequence', 'act', 'story_author_note', 'secret_vault'];
        if (type === 'MODIFY_CHARACTER_ARC') words.push('name');
        if (type === 'MODIFY_EPISTEMIC_BELIEF') words.push('claim_text');
        expect(unknown.filter((key) => !words.includes(key))).toEqual([]);
    });

    it('gives every field its own name within a change', () => {
        for (const [type, fields] of Object.entries(DIRECTIVE_FIELDS)) {
            const keys = fields.map((field) => field.key);
            expect(new Set(keys).size, type).toBe(keys.length);
        }
    });
});

describe('what a change shows', () => {
    it('lists only the fields that change, in full, with what stands there now', () => {
        const longText = `Maren lies about the ledger. ${'She says it twice. '.repeat(40)}`.trim();
        const action = scene('MODIFY_SCENE', 0, { title: 'The Page', scene_events: longText, exit_hook: 'He leaves the key.' });
        expect(shown(action)).toEqual([
            ['What happens', 'Maren finds the scraped page.', longText],
            ['How it ends', 'Keys at the door.', 'He leaves the key.']
        ]);
        expect(directiveChangeTitle(action, story)).toBe('Change scene 1.1 · The Page');
    });

    it('names people by their names, not by ids', () => {
        const action = {
            action_type: 'MODIFY_RELATIONSHIP',
            details: { relationship_key: 'c1->Tomas Kell', trust_level: '3' }
        };
        expect(directiveChangeTitle(action, story)).toBe('Change how Maren Vance sees Tomas Kell');
        expect(shown(action)).toEqual([['Trust (1 to 10)', '4', '3']]);
        expect(
            directiveChangeTitle({ action_type: 'MODIFY_CHARACTER', target_character_id: 'c1', details: {} }, story)
        ).toBe('Change Maren Vance');
    });

    it('says what is lost with a removal or a rewrite', () => {
        expect(directiveChangeLoss(scene('DELETE_SCENE', 0), story)).toBe('Its 7 written words go too.');
        expect(directiveChangeLoss(scene('REWRITE_PROSE', 0), story)).toBe('Replaces 7 written words.');
        expect(directiveChangeLoss(scene('DELETE_SCENE', 1), story)).toBe('');
        expect(directiveChangeLoss(scene('DELETE_SEQUENCE', 0), story)).toBe('Its 2 scenes go too, with 7 written words.');
    });

    it('knows a change that would change nothing', () => {
        expect(isDirectiveChangeEmpty(scene('MODIFY_SCENE', 0, { title: 'The Page' }), story)).toBe(true);
        expect(isDirectiveChangeEmpty(scene('MODIFY_SCENE', 0, { title: 'A Page' }), story)).toBe(false);
        expect(isDirectiveChangeEmpty(scene('DELETE_SCENE', 0), story)).toBe(false);
    });

    it('puts code names in the planner’s own words into the words on the page', () => {
        expect(plainPlanText('Update `scene_events` and exit_hook with MODIFY_SCENE.')).toBe(
            'Update “What happens” and “How it ends” with change a scene.'
        );
        expect(plainPlanText('Maren reads the well-worn page.')).toBe('Maren reads the well-worn page.');
    });

    it('does not take the summary of a step for the description of the story part it changes', () => {
        const plan = parseDirectivePlan(`<response><evaluation>x</evaluation><actions><action>
            <action_type>MODIFY_SEQUENCE</action_type><target_sequence_idx>0</target_sequence_idx>
            <description>Gives the sequence a sharper question.</description>
            <details><dramatic_question>Who scraped it?</dramatic_question></details></action></actions></response>`);
        expect(plan.actions[0].description).toBe('Gives the sequence a sharper question.');
        expect(plan.actions[0].details.description || '').toBe('');
        const [scenePlan] = parseDirectivePlan(`<response><actions><action><action_type>MODIFY_SCENE</action_type>
            <details><description>She lies.</description></details></action></actions></response>`).actions;
        expect(scenePlan.details).toMatchObject({ scene_events: 'She lies.' });
    });
});

describe('a plan read step by step', () => {
    const plan = [
        scene('ADD_SCENE', 0, { insert_at_idx: '1', title: 'The Key' }),
        scene('MODIFY_SCENE', 2, { scene_events: 'She does not ask.' })
    ];

    it('aims each step at the scene it will find after the steps before it', () => {
        const [added, changed] = plannedChanges(plan, story);
        expect(directiveChangeRows(added.action, added.story)[0].after).toBe('After scene 1.1 · The Page');
        expect(directiveChangeTitle(changed.action, changed.story)).toBe('Change scene 1.2 · The Office');
        expect(directiveChangeRows(changed.action, changed.story)[0].before).toBe('She asks who signed.');
    });

    it('moves nothing for a step that is left out', () => {
        const [added, changed] = plannedChanges([{ ...plan[0], skipped: true }, { ...plan[1], target_scene_idx: 1 }], story);
        expect(added.isIncluded).toBe(false);
        expect(directiveChangeTitle(changed.action, changed.story)).toBe('Change scene 1.2 · The Office');
    });

    it('holds a change to a written part back until the author allows it', () => {
        const change = scene('MODIFY_SCENE', 0, { exit_hook: 'New' });
        expect(plannedChanges([change], story)[0]).toMatchObject({ isBlocked: false, isIncluded: true });
        const textOnly = { protectWrittenProse: true };
        expect(plannedChanges([change], story, textOnly)[0]).toMatchObject({ isBlocked: true, isIncluded: false });
        expect(plannedChanges([{ ...change, allow_protected: true }], story, textOnly)[0]).toMatchObject({ isIncluded: true });
    });

    it('holds a change to written text back when only the outline may change', () => {
        const kinds = ['SURGICAL_PATCH_PROSE', 'LINE_EDIT_PROSE', 'REWRITE_PROSE'];
        const steps = kinds.map((kind) => scene(kind, 0, { instructions: 'Warmer.' }));
        const blocked = (rules: Parameters<typeof plannedChanges>[2]): boolean[] =>
            plannedChanges(steps, story, rules).map((step) => step.isBlocked);
        expect(blocked({ cascadeSceneChanges: false })).toEqual([true, true, true]);
        expect(blocked({ protectWrittenProse: true, cascadeSceneChanges: true })).toEqual([false, false, false]);
        expect(blocked({})).toEqual([false, false, false]);
        const unwritten = { ...story, prose: {} };
        expect(plannedChanges(steps, unwritten, { cascadeSceneChanges: false })[0].isBlocked).toBe(false);
    });

    it('says when the written text will be edited to match', () => {
        const change = scene('MODIFY_SCENE', 0, { exit_hook: 'New' });
        const edits = (steps: Parameters<typeof plannedChanges>[0], rules?: Parameters<typeof plannedChanges>[2]): boolean =>
            plannedChanges(steps, story, rules)[0].editsText;
        expect(edits([change])).toBe(true);
        expect(edits([change], { cascadeSceneChanges: false })).toBe(false);
        expect(edits([{ ...change, skipped: true }])).toBe(false);
        expect(edits([{ ...change, result: { status: 'applied' } }])).toBe(false);
        const later = scene('SURGICAL_PATCH_PROSE', 0, { instructions: 'Warmer.' });
        expect(edits([change, later])).toBe(false);
        expect(edits([change, { ...later, skipped: true }])).toBe(true);
    });

    it('leaves out a change that is not filled in, and counts one that is made', () => {
        const [empty, made] = plannedChanges(
            [scene('MODIFY_SCENE', 0), { ...scene('MODIFY_SCENE', 0, {}), result: { status: 'applied' } }],
            story
        );
        expect(empty).toMatchObject({ isEmpty: true, isIncluded: false, isApplied: false });
        expect(made).toMatchObject({ isEmpty: false, isIncluded: true, isApplied: true });
    });

    it('says how many changes were made', () => {
        expect([changesMadeText(1, 1), changesMadeText(3, 3), changesMadeText(2, 3)]).toEqual([
            'Change made',
            '3 changes made',
            '2 of 3 changes made'
        ]);
    });
});
