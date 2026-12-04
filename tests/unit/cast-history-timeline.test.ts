import { describe, expect, it } from 'vitest';
import {
    consolidateCastMember,
    extractBaselineText,
    filterCastEntriesUpToCoord,
    renderCastTimelineText,
    rollbackCastTimelineToCoord,
    upsertCastTimelineEntry
} from '@/domain/cast/canonicalCast';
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
