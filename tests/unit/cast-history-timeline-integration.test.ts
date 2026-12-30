import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { castTextToRead, editCastField, upsertCastTimelineEntry } from '@/domain/cast';
import {
    rollbackCastHistoryForScene,
    syncWorldUpdateCast,
    type WorldUpdateStoryState
} from '@/domain/continuity/worldUpdates';
import { cleanPreservedCastMember } from '@/domain/lifecycle';
import { PROMPTS } from '@/prompts';
import { executeLocalTool } from '@/services/llm/tools';
import type { CastDetails } from '@/types';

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

        const firstPass: WorldUpdateStoryState = {
            ...baseStory,
            cast: syncWorldUpdateCast(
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
                '2.3'
            )
        };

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
        const rewritePass: WorldUpdateStoryState = {
            ...firstPass,
            cast: syncWorldUpdateCast(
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
                '2.3'
            )
        };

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

        const merged: WorldUpdateStoryState = {
            ...baseStory,
            cast: syncWorldUpdateCast(
                baseStory,
                {
                    new_characters: [
                        {
                            name: 'Clara Vance',
                            details: { history: 'Spotted boarding the schooner.' }
                        }
                    ]
                },
                '1.2'
            )
        };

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

describe('Cast Timeline: an edit by the author', () => {
    const edit = (details: CastDetails, field: string, value: string): CastDetails =>
        editCastField({ cast: [{ name: 'Clara Vance', details }] }, 0, field, value).cast[0].details;

    it('makes what the scenes had added part of the text, for the edited field only', () => {
        const afterHistoryEdit = edit(
            {
                history: 'Old backstory.\n[New]: Stale scene note.',
                history_entries: [{ coord: '1.1', text: 'Stale scene note.', source: 'archivist' }],
                story_events: 'Initial.\n- Stale event.',
                story_event_entries: [{ coord: '1.1', text: 'Stale event.', source: 'archivist' }]
            },
            'details.history',
            'User rewritten backstory.'
        );
        expect(afterHistoryEdit.history).toBe('User rewritten backstory.');
        expect(afterHistoryEdit.history_entries).toEqual([]);
        expect(afterHistoryEdit.story_event_entries).toEqual([
            { coord: '1.1', text: 'Stale event.', source: 'archivist' }
        ]);

        const afterEventsEdit = edit(afterHistoryEdit, 'details.story_events', 'User rewritten events.');
        expect(afterEventsEdit.story_events).toBe('User rewritten events.');
        expect(afterEventsEdit.story_event_entries).toEqual([]);
    });

    it('keeps the list the author left in the text when the next scene adds to it', () => {
        const details: CastDetails = {
            history: 'Raised at the lighthouse.\n[New]: Has a sister in Vell.',
            history_entries: [{ coord: '1.1', text: 'Has a sister in Vell.', source: 'archivist' }],
            story_events: 'Identified in conceptual worldbuilding\n- Found the logbook.',
            story_event_entries: [{ coord: '1.1', text: 'Found the logbook.', source: 'archivist' }]
        };
        const seen = castTextToRead(details.story_events);
        expect(seen).toBe('• Found the logbook.');

        const events = edit(details, 'details.story_events', `${seen}\n- Hid it from her father.`);
        const later = upsertCastTimelineEntry(events, 'story_events', '1.2', 'Lost the logbook.', 'archivist');
        expect(castTextToRead(later.story_events)).toBe(
            '• Found the logbook.\n• Hid it from her father.\n• Lost the logbook.'
        );
        // Who was there from the start is read from the first line.
        expect(later.story_events).toMatch(/^Identified in conceptual worldbuilding\n/);

        const past = edit(details, 'details.history', castTextToRead(details.history));
        const grown = upsertCastTimelineEntry(past, 'history', '1.2', 'Cannot swim.', 'archivist');
        expect(castTextToRead(grown.history)).toBe(
            'Raised at the lighthouse.\n• Has a sister in Vell.\n• Cannot swim.'
        );
    });
});

describe('Cast Timeline: Backstory-Only Archivist Prompts & Coordinate-Scoped Tool Reads', () => {
    it('restricts append_history to pre-story backstory only in postSceneMemoryPrompts.ts', () => {
        expect(PROMPTS.postSceneNarrativeTask).toMatch(/pre-story backstory.*ONLY/i);
        expect(PROMPTS.postSceneNarrativeTask).toMatch(/omit current-scene actions/i);

        const pipelineSrc = fs.readFileSync(
            path.resolve(process.cwd(), 'src/prompts/tiers/postSceneMemoryPrompts.ts'),
            'utf8'
        );
        expect(pipelineSrc).toMatch(/append_history.*pre-story backstory/i);
    });

    it('lookup_character_dossier excludes > currentCoord history_entries and story_event_entries while preserving <= currentCoord and baseline', async () => {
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
        const resWithState = (await executeLocalTool(
            'lookup_character_dossier',
            { character_name: 'Clara Vance' },
            { story: story as never, sequenceData: { number: 1 }, sceneNumber: 2 }
        )) as { ok: boolean; dossier: Record<string, unknown>; recent_events?: string };

        expect(resWithState.ok).toBe(true);
        expect(resWithState.dossier.history).toBe(
            'Raised at the lighthouse.\n[New]: Author note.\n[New]: Found the brass key.'
        );
        expect(resWithState.dossier.history).not.toContain('Burned the harbor ledger.');
        expect(resWithState.recent_events).toBe('Arrived at the pier.\n- Unlocked the boathouse.');
        expect(resWithState.recent_events).not.toContain('Escaped on the cutter.');

        // Fallback branch when character_states has no entry for the character
        const storyWithoutCharState = {
            ...story,
            character_states: {}
        };
        const resFallback = (await executeLocalTool(
            'lookup_character_dossier',
            { character_name: 'Clara Vance' },
            { story: storyWithoutCharState as never, currentCoord: '1.2' }
        )) as { ok: boolean; dossier: Record<string, unknown>; recent_events?: string };

        expect(resFallback.ok).toBe(true);
        expect(resFallback.dossier.history).toBe(
            'Raised at the lighthouse.\n[New]: Author note.\n[New]: Found the brass key.'
        );
        expect(resFallback.recent_events).toBe('Arrived at the pier.\n- Unlocked the boathouse.');
    });

    it('lookup_character_dossier redacts unrevealed secret_vault truths from coordinate-scoped history', async () => {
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

        const res = (await executeLocalTool(
            'lookup_character_dossier',
            { character_name: 'Clara Vance' },
            { story: story as never, sequenceData: { number: 1 }, sceneNumber: 2 }
        )) as { ok: boolean; dossier: Record<string, unknown> };

        expect(res.ok).toBe(true);
        expect(String(res.dossier.history)).not.toContain('stole the cipher');
    });
});
