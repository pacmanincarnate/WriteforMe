import { describe, expect, it } from 'vitest';
import { createEmptyUnifiedMemory, rollbackMemoryForSequence } from '@/domain/memory';
import { parseTimeOfDay, validateTransitionClock } from '@/domain/memory/clockParser';
import { auditScenePlanCoherence } from '@/domain/story/outlineCoherenceAudits';
import { validateSceneStructuralOutput } from '@/domain/validation/sceneStructuralValidator';
import { tryParseJsonWithSanitize } from '@/pipeline/postSceneVerify';
import type { CastMember } from '@/types';

const CAST: CastMember[] = [
    { id: 'c1', name: 'Maya Chen', role: 'Protagonist' },
    { id: 'c2', name: 'Daniel Montoya', role: 'Ally' },
    { id: 'c3', name: 'Brandon Hale', role: 'Antagonist' }
];

function makeRichScene(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
        number: '2.1',
        scene_type: 'PROACTIVE',
        setting: "Daniel's Repair Hub",
        goal: 'Inspect the cracked power conduit before the rain worsens',
        scene_events:
            'Maya and Daniel strip back the housing, test the voltage across the primary bus, and isolate the scorched relay before sparks jump the workbench.',
        atmospheric_overview: 'Fluorescent tubes hum above oil-stained concrete and rain rattles the skylight.',
        the_hinge_moment: 'Daniel uncovers a factory-stamped serial plate that does not match city records.',
        exit_hook: 'Maya pockets the relay plate and steps out toward the municipal depot.',
        characters_present: ['Maya Chen', 'Daniel Montoya'],
        value_shift: { start_state: 'Uncertain', end_state: 'Confirmed' },
        ...overrides
    };
}

describe('Gap 3 — Scene anti-loop, location breadth, and cast-goal alignment guards', () => {
    it('flags sequences beyond Sequence 1 that trap 4+ scenes in a single location', () => {
        const errors: string[] = [];
        const scenes = [1, 2, 3, 4].map((idx) =>
            makeRichScene({
                number: `2.${idx}`,
                setting: "Daniel's Repair Hub",
                exit_hook: `Distinct exit hook number ${idx} pushing the investigation to a new checkpoint.`
            })
        );
        validateSceneStructuralOutput({
            tierName: 'Scene Agent',
            parsedData: { scenes },
            dataObj: { scenes },
            context: {
                cast: CAST,
                sequence_number: 2,
                enforceRichSceneSchema: true,
                story: {
                    concept: 'A citywide infrastructure mystery across transit hubs, archives, and docks.',
                    status_quo: 'Maya splits her week between the repair depot, the municipal archive, and the river docks.'
                }
            },
            errors
        });
        expect(errors.some((e) => e.includes('Sequence 2') && e.includes('exact same setting'))).toBe(true);
    });

    it('exempts explicit single-room / bottle premises from the multi-location requirement', () => {
        const errors: string[] = [];
        const scenes = [1, 2, 3, 4].map((idx) =>
            makeRichScene({
                number: `2.${idx}`,
                setting: 'Stalled Freight Elevator',
                exit_hook: `Distinct elevator turning point ${idx} as the cable tension drops.`
            })
        );
        validateSceneStructuralOutput({
            tierName: 'Scene Agent',
            parsedData: { scenes },
            dataObj: { scenes },
            context: {
                cast: CAST,
                sequence_number: 2,
                enforceRichSceneSchema: true,
                story: {
                    concept: 'A tense bottle thriller about three strangers trapped in an elevator during a blackout.'
                }
            },
            errors
        });
        expect(errors.some((e) => e.includes('exact same setting'))).toBe(false);
    });

    it('flags <goal> targeting direct face-to-face interaction with a cast member absent from <characters_present>', () => {
        const errors: string[] = [];
        const scenes = [
            makeRichScene({
                number: '3.1',
                setting: "Daniel's Repair Hub",
                goal: 'To convince Brandon to hand over the municipal vault manifest',
                characters_present: ['Maya Chen', 'Daniel Montoya']
            }),
            makeRichScene({ number: '3.2', setting: 'Harbor Pier 4' }),
            makeRichScene({ number: '3.3', setting: 'Municipal Records Annex' })
        ];
        validateSceneStructuralOutput({
            tierName: 'Scene Agent',
            parsedData: { scenes },
            dataObj: { scenes },
            context: {
                cast: CAST,
                sequence_number: 3,
                enforceRichSceneSchema: true
            },
            errors
        });
        expect(
            errors.some((e) => e.includes('Scene 3.1') && e.includes('Brandon Hale') && e.includes('missing from <characters_present>'))
        ).toBe(true);
    });

    it('allows remote communication or possessive references to absent cast members in <goal>', () => {
        const errors: string[] = [];
        const scenes = [
            makeRichScene({
                number: '3.1',
                setting: "Daniel's Repair Hub",
                goal: "Search for Brandon's encrypted ledger before the courier arrives",
                characters_present: ['Maya Chen', 'Daniel Montoya']
            }),
            makeRichScene({
                number: '3.2',
                setting: 'Harbor Pier 4',
                goal: 'Talk to Brandon on the phone to buy twenty minutes',
                characters_present: ['Maya Chen', 'Daniel Montoya']
            }),
            makeRichScene({
                number: '3.3',
                setting: 'Municipal Records Annex',
                goal: 'Confront Brandon with the forged shipping stamp',
                characters_present: ['Maya Chen', 'Brandon Hale']
            })
        ];
        validateSceneStructuralOutput({
            tierName: 'Scene Agent',
            parsedData: { scenes },
            dataObj: { scenes },
            context: {
                cast: CAST,
                sequence_number: 3,
                enforceRichSceneSchema: true
            },
            errors
        });
        expect(errors.some((e) => e.includes('missing from <characters_present>'))).toBe(false);
    });

    it('catches non-adjacent duplicate <exit_hook>s within the same sequence', () => {
        const repeatedHook =
            'Maya forces the rusted bulkhead latch open as the alarm klaxon echoes down the flooded corridor.';
        const issues = auditScenePlanCoherence(
            [
                {
                    setting: 'Control Room',
                    exit_hook: repeatedHook
                },
                {
                    setting: 'Turbine Gallery',
                    exit_hook: 'Daniel shuts the bypass valve while steam fills the lower catwalk.'
                },
                {
                    setting: 'Flooded Corridor',
                    exit_hook: repeatedHook
                }
            ],
            {},
            3
        );
        expect(issues.some((i) => i.includes('Scene 3.1 and Scene 3.3') && i.includes('near-identical exit hooks'))).toBe(
            true
        );
    });
});

describe('Gap 4 — World clock 24-hour parsing and opening clock seeding', () => {
    it('parses 24-hour and full-range 12-hour clock times accurately', () => {
        expect(parseTimeOfDay('Shift starts at 00:30 in the dispatch bay')).toBe('midnight');
        expect(parseTimeOfDay('04:00 at the outer breakwater')).toBe('dawn');
        expect(parseTimeOfDay('08:15 — Daniel unlocks the repair bay')).toBe('morning');
        expect(parseTimeOfDay('14:30 — sun glares off the harbor basin')).toBe('afternoon');
        expect(parseTimeOfDay('18:00 — ferries dock for the evening run')).toBe('evening');
        expect(parseTimeOfDay('22:45 — floodlights sweep the yard')).toBe('night');
        expect(parseTimeOfDay('4:30 a.m. before the first train')).toBe('dawn');
        expect(parseTimeOfDay('9:15 a.m. at the archive counter')).toBe('morning');
        expect(parseTimeOfDay('12:30 p.m. in the cafeteria')).toBe('midday');
        expect(parseTimeOfDay('3:00 p.m. on the drydock')).toBe('afternoon');
        expect(parseTimeOfDay('6:15 p.m. along the seawall')).toBe('evening');
        expect(parseTimeOfDay('Thursday, 11:31 p.m. — the kitchen')).toBe('night');
    });

    it('seeds an unset world clock from fallbackText without overriding an already-set same-day clock', () => {
        const seeded = validateTransitionClock({
            prevClock: { story_day: 0, weekday: null, time_of_day: null },
            nextDay: 0,
            transitionText: 'Opening scene',
            settingText: "Daniel's Repair Hub",
            fallbackText: 'Tuesday at 04:00, cold salt fog drifts under the garage door.',
            timelineMode: 'linear'
        });
        expect(seeded.ok).toBe(true);
        expect(seeded.effectiveStoryDay).toBe(0);
        expect(seeded.effectiveWeekday).toBe(2);
        expect(seeded.effectiveTimeOfDay).toBe('dawn');

        // Once seeded, same-day prose mentioning an earlier time does not regress or warn.
        const sameDay = validateTransitionClock({
            prevClock: { story_day: 0, weekday: 2, time_of_day: 'afternoon' },
            nextDay: 0,
            transitionText: 'Moments later',
            settingText: "Daniel's Repair Hub",
            fallbackText: 'She remembered the 04:00 dispatch call from earlier.',
            timelineMode: 'linear'
        });
        expect(sameDay.ok).toBe(true);
        expect(sameDay.effectiveTimeOfDay).toBe('afternoon');

        // On a fresh day jump with no explicit time in transition/setting, fallbackText seeds the new day's time_of_day.
        const nextDaySeeded = validateTransitionClock({
            prevClock: { story_day: 0, weekday: 2, time_of_day: 'night' },
            nextDay: 1,
            transitionText: 'The next day',
            settingText: 'Harbor Pier 4',
            fallbackText: 'At 08:30, cranes swing crates over the wet tarmac.',
            timelineMode: 'linear'
        });
        expect(nextDaySeeded.ok).toBe(true);
        expect(nextDaySeeded.effectiveStoryDay).toBe(1);
        expect(nextDaySeeded.effectiveWeekday).toBe(3);
        expect(nextDaySeeded.effectiveTimeOfDay).toBe('morning');
    });

    it('preserves world_clock weekday and time_of_day across sequence rollback', () => {
        const memory = createEmptyUnifiedMemory();
        memory.scene_handoffs.push(
            { coord: '1.3', story_day: 0, weekday: 2, time_of_day: 'evening', bullets: ['Ducts'] },
            { coord: '1.5', story_day: 0, weekday: 2, time_of_day: 'night', bullets: ['Bridge'] },
            { coord: '2.1', story_day: 0, weekday: 2, time_of_day: 'night', bullets: ['Sweep'] }
        );
        memory.world_clock = { story_day: 0, last_coord: '2.1', weekday: 2, time_of_day: 'night' };
        const story = { memory };

        rollbackMemoryForSequence(story, 2);

        expect(memory.world_clock).toEqual({
            story_day: 0,
            last_coord: '1.5',
            weekday: 2,
            time_of_day: 'night'
        });
    });
});

describe('Archivist JSON sanitizer — comment, markdown, and dropped-quote recovery', () => {
    it('strips JS block/line comments, stray markdown asterisks, and repairs missing opening key quotes while preserving URLs in strings', () => {
        const malformed = `{
  "scene_synopsis": "Hector checks https://archive.local/log // keeps slash inside string",
  "relationship_updates": [
    {
      "trust_level": 3,
tersed_tension": "Earnestness feels heavy."
    }
**],
  "epistemic_transitions": [
    {
      "proposition_id": "prop_1"
    }
    /* Note: prop_core_lie_char_c1 is not acquired here. */
  ] // trailing line comment
}`;
        const parsed = tryParseJsonWithSanitize<Record<string, unknown>>(malformed);
        expect(parsed).not.toBeNull();
        expect(parsed?.scene_synopsis).toBe(
            'Hector checks https://archive.local/log // keeps slash inside string'
        );
        expect(
            (parsed?.relationship_updates as Array<Record<string, unknown>>)?.[0]?.tersed_tension
        ).toBe('Earnestness feels heavy.');
        expect(Array.isArray(parsed?.epistemic_transitions)).toBe(true);
    });
});
