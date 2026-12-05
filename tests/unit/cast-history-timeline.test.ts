import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
    consolidateCastMember,
    extractBaselineText,
    filterCastEntriesUpToCoord,
    renderCastTimelineText,
    rollbackCastTimelineToCoord,
    upsertCastTimelineEntry
} from '@/domain/cast/canonicalCast';
import {
    applyWorldUpdates,
    rollbackCastHistoryForScene,
    type WorldUpdateStoryState
} from '@/domain/continuity/worldUpdates';
import { cleanPreservedCastMember } from '@/domain/lifecycle/rollback';
import { PROMPTS } from '@/prompts';
import { executeLocalTool } from '@/services/llm/tools';
import { applyCastNestedFieldUpdate } from '@/views/cast/CastView';
import type { CastDetails, CastMember, CastTimelineEntry } from '@/types';

describe('Cast Timeline: extractBaselineText', () => {
    it('splits baseline prose from legacy [New]: lines in history without dropping backstory', () => {
        const raw = [
            'Raised at the coastal lighthouse by her grandfather.',
            'Lost her hearing in the storm of eighty-four.',
            '',
            '[New]: Discovered the buried brass ledger.',
            '[New]: Confronted Rowan at the sea gate.'
        ].join('\n');

        expect(extractBaselineText(raw, 'history')).toBe(
            [
                'Raised at the coastal lighthouse by her grandfather.',
                'Lost her hearing in the storm of eighty-four.'
            ].join('\n')
        );
    });

    it('splits baseline prose from legacy - bullet lines in story_events', () => {
        const raw = [
            'Identified in conceptual worldbuilding.',
            '- Locked the harbor vault.',
            '- Burned the duplicate manifest.'
        ].join('\n');

        expect(extractBaselineText(raw, 'story_events')).toBe(
            'Identified in conceptual worldbuilding.'
        );
    });

    it('returns empty string when input is empty or contains only marker lines', () => {
        expect(extractBaselineText('', 'history')).toBe('');
        expect(extractBaselineText(undefined, 'story_events')).toBe('');
        expect(extractBaselineText('[New]: First scene update.', 'history')).toBe('');
        expect(extractBaselineText('- First event.', 'story_events')).toBe('');
    });
});

describe('Cast Timeline: upsertCastTimelineEntry & renderCastTimelineText', () => {
    it('inserts a new entry at coord and renders history and story_events cleanly', () => {
        const base: CastDetails = {
            history: 'Born in Bristol.',
            story_events: 'Arrived at the harbor.'
        };

        const withHistory = upsertCastTimelineEntry(
            base,
            'history',
            '4.2',
            'Discovered the hidden ledger.',
            'archivist'
        );
        expect(withHistory.history_entries).toEqual([
            { coord: '4.2', text: 'Discovered the hidden ledger.', source: 'archivist' }
        ]);
        expect(withHistory.history).toBe(
            'Born in Bristol.\n[New]: Discovered the hidden ledger.'
        );

        const withEvents = upsertCastTimelineEntry(
            withHistory,
            'story_events',
            '4.2',
            'Confronted the harbor master.',
            'archivist'
        );
        expect(withEvents.story_event_entries).toEqual([
            { coord: '4.2', text: 'Confronted the harbor master.', source: 'archivist' }
        ]);
        expect(withEvents.story_events).toBe(
            'Arrived at the harbor.\n- Confronted the harbor master.'
        );
    });

    it('replaces an existing entry at the same coord without duplicating lines', () => {
        let details: CastDetails = {
            history: 'Born in Bristol.'
        };
        details = upsertCastTimelineEntry(details, 'history', '4.2', 'Draft one.', 'archivist');
        details = upsertCastTimelineEntry(details, 'history', '4.2', 'Draft two.', 'archivist');

        expect(details.history_entries).toEqual([
            { coord: '4.2', text: 'Draft two.', source: 'archivist' }
        ]);
        expect(details.history).toBe('Born in Bristol.\n[New]: Draft two.');
    });

    it('deduplicates identical text already present in baseline or earlier entries', () => {
        let details: CastDetails = {
            history: 'Born in Bristol. Raised by fishermen.'
        };

        // Already in baseline
        details = upsertCastTimelineEntry(details, 'history', '1.1', 'Born in Bristol.', 'archivist');
        expect(details.history_entries).toEqual([]);
        expect(details.history).toBe('Born in Bristol. Raised by fishermen.');

        // Add genuine new entry
        details = upsertCastTimelineEntry(details, 'history', '1.2', 'Found the compass.', 'archivist');
        // Duplicate at later coord
        details = upsertCastTimelineEntry(details, 'history', '2.1', 'Found the compass.', 'archivist');
        expect(details.history_entries).toEqual([
            { coord: '1.2', text: 'Found the compass.', source: 'archivist' }
        ]);
    });

    it('backfills legacy [New]: and - lines when entries array is not yet initialized', () => {
        const legacyDetails: CastDetails = {
            history: 'Raised at the lighthouse.\n[New]: Learned the signal code.',
            story_events: 'Initial arrival.\n- Lit the north beacon.'
        };

        const updatedHist = upsertCastTimelineEntry(
            legacyDetails,
            'history',
            '2.1',
            'Decoded the message.',
            'archivist'
        );
        expect(updatedHist.history_entries).toEqual([
            { coord: '0.0', text: 'Learned the signal code.', source: 'init' },
            { coord: '2.1', text: 'Decoded the message.', source: 'archivist' }
        ]);
        expect(updatedHist.history).toBe(
            'Raised at the lighthouse.\n[New]: Learned the signal code.\n[New]: Decoded the message.'
        );

        const updatedEvents = upsertCastTimelineEntry(
            updatedHist,
            'story_events',
            '2.1',
            'Signaled the ship.',
            'archivist'
        );
        expect(updatedEvents.story_event_entries).toEqual([
            { coord: '0.0', text: 'Lit the north beacon.', source: 'init' },
            { coord: '2.1', text: 'Signaled the ship.', source: 'archivist' }
        ]);
        expect(updatedEvents.story_events).toBe(
            'Initial arrival.\n- Lit the north beacon.\n- Signaled the ship.'
        );
    });

    it('renders entries in chronological coordinate order', () => {
        const entries: CastTimelineEntry[] = [
            { coord: '3.1', text: 'Third', source: 'archivist' },
            { coord: '0.0', text: 'Baseline note', source: 'user' },
            { coord: '1.2', text: 'First', source: 'archivist' }
        ];
        expect(renderCastTimelineText('Core backstory.', entries, 'history')).toBe(
            'Core backstory.\n[New]: Baseline note\n[New]: First\n[New]: Third'
        );
    });
});

describe('Cast Timeline: filterCastEntriesUpToCoord & rollbackCastTimelineToCoord', () => {
    it('keeps 0.0 / user entries and entries <= targetCoord while dropping future entries', () => {
        const entries: CastTimelineEntry[] = [
            { coord: '0.0', text: 'Init note', source: 'init' },
            { coord: 'user', text: 'User note', source: 'user' },
            { coord: '1.1', text: 'Scene 1.1', source: 'archivist' },
            { coord: '2.2', text: 'Scene 2.2', source: 'archivist' },
            { coord: '3.1', text: 'Scene 3.1', source: 'archivist' }
        ];

        const filtered = filterCastEntriesUpToCoord(entries, '2.2', {});
        expect(filtered.map((e) => e.coord)).toEqual(['0.0', 'user', '1.1', '2.2']);
    });

    it('rolls back CastMember history and story_events while preserving baseline backstory verbatim', () => {
        const char: CastMember = {
            id: 'C1',
            name: 'Clara Vance',
            details: {
                history:
                    'Raised at the lighthouse.\n[New]: User detail.\n[New]: Found the key.\n[New]: Lost the key.',
                history_entries: [
                    { coord: 'user', text: 'User detail.', source: 'user' },
                    { coord: '1.2', text: 'Found the key.', source: 'archivist' },
                    { coord: '3.1', text: 'Lost the key.', source: 'archivist' }
                ],
                story_events: 'Arrived.\n- Opened gate.\n- Flooded vault.',
                story_event_entries: [
                    { coord: '1.1', text: 'Opened gate.', source: 'archivist' },
                    { coord: '3.1', text: 'Flooded vault.', source: 'archivist' }
                ]
            }
        };

        const rolledBack = rollbackCastTimelineToCoord(char, '1.2', {});
        expect(rolledBack.details?.history_entries).toEqual([
            { coord: 'user', text: 'User detail.', source: 'user' },
            { coord: '1.2', text: 'Found the key.', source: 'archivist' }
        ]);
        expect(rolledBack.details?.history).toBe(
            'Raised at the lighthouse.\n[New]: User detail.\n[New]: Found the key.'
        );
        expect(rolledBack.details?.story_event_entries).toEqual([
            { coord: '1.1', text: 'Opened gate.', source: 'archivist' }
        ]);
        expect(rolledBack.details?.story_events).toBe('Arrived.\n- Opened gate.');
    });
});

describe('Cast Timeline: consolidateCastMember backfill', () => {
    it('backfills history_entries and story_event_entries from legacy markers without losing backstory', () => {
        const userEdited: Record<string, boolean> = {};
        const consolidated = consolidateCastMember(
            {
                id: 'C1',
                name: 'Clara Vance',
                core_flaw: 'Trusts nobody',
                details: {
                    history: 'Trusts nobody\nRaised at the lighthouse.\n[New]: Found the ledger.',
                    story_events: 'Initial arrival.\n- Locked the gate.'
                }
            },
            0,
            userEdited
        );

        expect(consolidated.details?.history).toBe(
            'Raised at the lighthouse.\n[New]: Found the ledger.'
        );
        expect(consolidated.details?.history_entries).toEqual([
            { coord: '0.0', text: 'Found the ledger.', source: 'init' }
        ]);
        expect(consolidated.details?.story_events).toBe('Initial arrival.\n- Locked the gate.');
        expect(consolidated.details?.story_event_entries).toEqual([
            { coord: '0.0', text: 'Locked the gate.', source: 'init' }
        ]);
    });
});

describe('Cast Timeline: worldUpdates.ts integration', () => {
    it('upserts scene history & story_events and replaces on scene rewrite without duplication', () => {
        const baseStory: WorldUpdateStoryState = {
            cast: [
                {
                    id: 'C1',
                    name: 'Clara Vance',
                    details: {
                        history: 'Raised at the lighthouse.',
                        story_events: 'Identified in conceptual worldbuilding'
                    }
                }
            ],
            lore: [],
            relationships: {},
            continuity_ledger: [],
            character_states: {}
        };

        const firstPass = applyWorldUpdates(
            baseStory,
            {
                cast_updates: [
                    {
                        name: 'Clara Vance',
                        append_history: 'Found the brass ledger.',
                        append_story_events: 'Unlocked the sea gate.'
                    }
                ]
            },
            [],
            2,
            3
        );

        expect(firstPass.cast?.[0]?.details?.history_entries).toEqual([
            { coord: '2.3', text: 'Found the brass ledger.', source: 'archivist' }
        ]);
        expect(firstPass.cast?.[0]?.details?.history).toBe(
            'Raised at the lighthouse.\n[New]: Found the brass ledger.'
        );
        expect(firstPass.cast?.[0]?.details?.story_event_entries).toEqual([
            { coord: '2.3', text: 'Unlocked the sea gate.', source: 'archivist' }
        ]);
        expect(firstPass.cast?.[0]?.details?.story_events).toBe(
            'Identified in conceptual worldbuilding\n- Unlocked the sea gate.'
        );

        // Rewrite at the same scene coordinate (2.3) should replace instead of duplicating
        const rewritePass = applyWorldUpdates(
            firstPass,
            {
                cast_updates: [
                    {
                        name: 'Clara Vance',
                        append_history: 'Found the silver key instead.',
                        append_story_events: 'Sealed the sea gate.'
                    }
                ]
            },
            [],
            2,
            '2.3'
        );

        expect(rewritePass.cast?.[0]?.details?.history_entries).toEqual([
            { coord: '2.3', text: 'Found the silver key instead.', source: 'archivist' }
        ]);
        expect(rewritePass.cast?.[0]?.details?.history).toBe(
            'Raised at the lighthouse.\n[New]: Found the silver key instead.'
        );
        expect(rewritePass.cast?.[0]?.details?.story_event_entries).toEqual([
            { coord: '2.3', text: 'Sealed the sea gate.', source: 'archivist' }
        ]);
        expect(rewritePass.cast?.[0]?.details?.story_events).toBe(
            'Identified in conceptual worldbuilding\n- Sealed the sea gate.'
        );
    });

    it('merges new_characters history into existing cast via upsertCastTimelineEntry', () => {
        const baseStory: WorldUpdateStoryState = {
            cast: [
                {
                    id: 'C1',
                    name: 'Clara Vance',
                    details: { history: 'Raised at the lighthouse.' }
                }
            ],
            lore: [],
            relationships: {},
            continuity_ledger: [],
            character_states: {}
        };

        const merged = applyWorldUpdates(
            baseStory,
            {
                new_characters: [
                    {
                        name: 'Clara Vance',
                        details: { history: 'Spotted boarding the schooner.' }
                    }
                ]
            },
            [],
            1,
            2
        );

        expect(merged.cast?.[0]?.details?.history_entries).toEqual([
            { coord: '1.2', text: 'Spotted boarding the schooner.', source: 'archivist' }
        ]);
        expect(merged.cast?.[0]?.details?.history).toBe(
            'Raised at the lighthouse.\n[New]: Spotted boarding the schooner.'
        );
    });

    it('rollbackCastHistoryForScene rolls back all cast members to targetCoord', () => {
        const story: WorldUpdateStoryState = {
            cast: [
                {
                    id: 'C1',
                    name: 'Clara Vance',
                    details: {
                        history: 'Raised at the lighthouse.\n[New]: User note.\n[New]: Scene 1.1.\n[New]: Scene 2.1.',
                        history_entries: [
                            { coord: 'user', text: 'User note.', source: 'user' },
                            { coord: '1.1', text: 'Scene 1.1.', source: 'archivist' },
                            { coord: '2.1', text: 'Scene 2.1.', source: 'archivist' }
                        ],
                        story_events: 'Identified in conceptual worldbuilding\n- Act 1 event.\n- Act 2 event.',
                        story_event_entries: [
                            { coord: '1.1', text: 'Act 1 event.', source: 'archivist' },
                            { coord: '2.1', text: 'Act 2 event.', source: 'archivist' }
                        ]
                    }
                }
            ]
        };

        const rolled = rollbackCastHistoryForScene(story, '1.1');
        expect(rolled.cast?.[0]?.details?.history_entries).toEqual([
            { coord: 'user', text: 'User note.', source: 'user' },
            { coord: '1.1', text: 'Scene 1.1.', source: 'archivist' }
        ]);
        expect(rolled.cast?.[0]?.details?.history).toBe(
            'Raised at the lighthouse.\n[New]: User note.\n[New]: Scene 1.1.'
        );
        expect(rolled.cast?.[0]?.details?.story_event_entries).toEqual([
            { coord: '1.1', text: 'Act 1 event.', source: 'archivist' }
        ]);
        expect(rolled.cast?.[0]?.details?.story_events).toBe(
            'Identified in conceptual worldbuilding\n- Act 1 event.'
        );
    });
});

describe('Cast Timeline: cleanPreservedCastMember', () => {
    it('preserves baseline backstory after legacy [New]: lines and rolls back structured entries to 0.0', () => {
        const preserved = cleanPreservedCastMember({
            id: 'C1',
            name: 'Clara Vance',
            details: {
                history:
                    'Raised at the lighthouse.\n[New]: Scene 1 mutation.\nTrained as a cartographer.',
                story_events: 'Identified in conceptual worldbuilding\n- Met Rowan.'
            }
        });

        expect(preserved.details?.history).toBe(
            'Raised at the lighthouse.\nTrained as a cartographer.'
        );
        expect(preserved.details?.story_events).toBe('Identified in conceptual worldbuilding');

        const structured = cleanPreservedCastMember({
            id: 'C2',
            name: 'Rowan',
            details: {
                history: 'Former harbor pilot.\n[New]: Author note.\n[New]: Scene 1.2 action.',
                history_entries: [
                    { coord: 'user', text: 'Author note.', source: 'user' },
                    { coord: '1.2', text: 'Scene 1.2 action.', source: 'archivist' }
                ],
                story_events: 'Newly added to cast.\n- Boarded the cutter.',
                story_event_entries: [
                    { coord: '1.2', text: 'Boarded the cutter.', source: 'archivist' }
                ]
            }
        });

        expect(structured.details?.history_entries).toEqual([
            { coord: 'user', text: 'Author note.', source: 'user' }
        ]);
        expect(structured.details?.history).toBe('Former harbor pilot.\n[New]: Author note.');
        expect(structured.details?.story_event_entries).toEqual([]);
        expect(structured.details?.story_events).toBe('Newly added to cast.');
    });
});

describe('Cast Timeline: CastView manual edit clears stale entries', () => {
    it('clears history_entries on details.history edit and story_event_entries on details.story_events edit', () => {
        const initialDetails: CastDetails = {
            history: 'Old backstory.\n[New]: Stale scene note.',
            history_entries: [{ coord: '1.1', text: 'Stale scene note.', source: 'archivist' }],
            story_events: 'Initial.\n- Stale event.',
            story_event_entries: [{ coord: '1.1', text: 'Stale event.', source: 'archivist' }]
        };

        const afterHistoryEdit = applyCastNestedFieldUpdate(
            initialDetails,
            'details.history',
            'history',
            'User rewritten backstory.'
        );
        expect(afterHistoryEdit.history).toBe('User rewritten backstory.');
        expect(afterHistoryEdit.history_entries).toEqual([]);
        expect(afterHistoryEdit.story_event_entries).toEqual([
            { coord: '1.1', text: 'Stale event.', source: 'archivist' }
        ]);

        const afterEventsEdit = applyCastNestedFieldUpdate(
            afterHistoryEdit,
            'details.story_events',
            'story_events',
            'User rewritten events.'
        );
        expect(afterEventsEdit.story_events).toBe('User rewritten events.');
        expect(afterEventsEdit.story_event_entries).toEqual([]);
    });
});

describe('Cast Timeline: Backstory-Only Archivist Prompts & Coordinate-Scoped Tool Reads', () => {
    it('restricts append_history to pre-story backstory only in continuity.ts and continuityPipeline.ts', () => {
        const expectedRule =
            'Pre-story backstory newly revealed in dialogue or interiority during this scene ONLY (omit current-scene plot actions — put those in append_story_events or scene_synopsis).';

        expect(PROMPTS.archivist).toContain(`"append_history": "${expectedRule}"`);

        const pipelineSrc = fs.readFileSync(
            path.resolve(process.cwd(), 'src/pipeline/continuityPipeline.ts'),
            'utf8'
        );
        expect(pipelineSrc).toContain(`"append_history": "${expectedRule}"`);
    });

    it('inspect_character_state excludes > currentCoord history_entries and story_event_entries while preserving <= currentCoord and baseline', () => {
        const story = {
            cast: [
                {
                    id: 'C1',
                    name: 'Clara Vance',
                    role: 'Protagonist',
                    core_flaw: 'Trusts nobody',
                    core_desire: 'Uncover the harbor truth',
                    details: {
                        history:
                            'Raised at the lighthouse.\n[New]: Author note.\n[New]: Found the brass key.\n[New]: Burned the harbor ledger.',
                        history_entries: [
                            { coord: 'user', text: 'Author note.', source: 'user' as const },
                            { coord: '1.2', text: 'Found the brass key.', source: 'archivist' as const },
                            { coord: '2.3', text: 'Burned the harbor ledger.', source: 'archivist' as const }
                        ],
                        story_events:
                            'Arrived at the pier.\n- Unlocked the boathouse.\n- Escaped on the cutter.',
                        story_event_entries: [
                            { coord: '1.1', text: 'Unlocked the boathouse.', source: 'archivist' as const },
                            { coord: '2.3', text: 'Escaped on the cutter.', source: 'archivist' as const }
                        ]
                    }
                }
            ],
            character_states: {
                'Clara Vance': {
                    physical_state: 'Soaked from rain',
                    emotional_state: 'Wary',
                    unresolved_tension: 'Who tipped off the harbor master?'
                }
            }
        };

        // Rewriting scene 1.2: should include baseline, user, 1.1, 1.2; must NOT leak 2.3
        const resWithState = executeLocalTool(
            'inspect_character_state',
            { character_id: 'Clara Vance' },
            { story, sequenceData: { number: 1 }, sceneNumber: 2 }
        ) as { found: boolean; state: Record<string, unknown> };

        expect(resWithState.found).toBe(true);
        expect(resWithState.state.history).toBe(
            'Raised at the lighthouse.\n[New]: Author note.\n[New]: Found the brass key.'
        );
        expect(resWithState.state.history).not.toContain('Burned the harbor ledger.');
        expect(resWithState.state.story_events).toBe('Arrived at the pier.\n- Unlocked the boathouse.');
        expect(resWithState.state.story_events).not.toContain('Escaped on the cutter.');

        // Fallback branch when character_states has no entry for the character
        const storyWithoutCharState = {
            ...story,
            character_states: {}
        };
        const resFallback = executeLocalTool(
            'inspect_character_state',
            { character_id: 'Clara Vance' },
            { story: storyWithoutCharState, currentCoord: '1.2' }
        ) as { found: boolean; state: Record<string, unknown> };

        expect(resFallback.found).toBe(true);
        expect(resFallback.state.history).toBe(
            'Raised at the lighthouse.\n[New]: Author note.\n[New]: Found the brass key.'
        );
        expect(resFallback.state.story_events).toBe('Arrived at the pier.\n- Unlocked the boathouse.');
    });

    it('inspect_character_state preserves secret_vault mask.history_mask over coordinate-scoped history', () => {
        const story = {
            cast: [
                {
                    id: 'C1',
                    name: 'Clara Vance',
                    role: 'Protagonist',
                    details: {
                        history: 'Raised at the lighthouse.\n[New]: Secretly stole the cipher.',
                        history_entries: [
                            { coord: '1.1', text: 'Secretly stole the cipher.', source: 'archivist' as const }
                        ]
                    }
                }
            ],
            character_states: {
                'Clara Vance': {
                    emotional_state: 'Guilty about stealing the cipher'
                }
            },
            secret_vault: [
                {
                    status: 'hidden',
                    truth: 'stole the cipher',
                    reveal_anchor: { sequence_number: 5 },
                    cover_story: {
                        character_masks: {
                            'Clara Vance': {
                                apparent_flaw: 'Overly cautious',
                                history_mask: 'Raised at the lighthouse; has never touched a cipher.'
                            }
                        }
                    }
                }
            ]
        };

        const res = executeLocalTool(
            'inspect_character_state',
            { character_id: 'Clara Vance' },
            { story, sequenceData: { number: 1 }, sceneNumber: 2 }
        ) as { found: boolean; state: Record<string, unknown> };

        expect(res.found).toBe(true);
        expect(res.state.history).toBe('Raised at the lighthouse; has never touched a cipher.');
        expect(res.state.history).not.toContain('Secretly stole the cipher.');
    });
});
