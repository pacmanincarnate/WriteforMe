import { describe, expect, it, vi } from 'vitest';
import {
    applyEventsDigest,
    castDueForDigest,
    eventsDigestAt,
    rollbackCastTimelineToCoord,
    undigestedEvents,
    upsertCastTimelineEntry
} from '@/domain/cast';
import type { CastDetails, CastMember } from '@/types';
import { editCastField } from '@/domain/cast/editCastField';

vi.mock('@/pipeline/escalation', () => ({
    runAgentWithEscalation: vi.fn(async (_ctx: unknown, opts: { parserFn: (raw: string) => unknown; validateFn: (d: unknown) => { valid: boolean } }) => {
        const parsedData = opts.parserFn(
            '<response><character_record>Kai borrowed from the river guild, failed to repay, and lost the mill to them; Wren stood by him and he owes her his freedom.</character_record></response>'
        );
        if (!opts.validateFn(parsedData).valid) throw new Error('invalid');
        return { parsedData };
    })
}));

/** A character with one baseline line and `n` scene events at 1.1, 1.2, ... */
function withEvents(n: number): CastDetails {
    let details: CastDetails = { story_events: 'A miller in Vell.' };
    for (let i = 1; i <= n; i++) {
        details = upsertCastTimelineEntry(details, 'story_events', `1.${i}`, `Event ${i} happened.`, 'archivist');
    }
    return details;
}

describe('cast events digest', () => {
    it('is due once a character has ten new events, most overdue first', () => {
        const cast: CastMember[] = [
            { name: 'Kai', details: withEvents(10) },
            { name: 'Wren', details: withEvents(12) },
            { name: 'Mira', details: withEvents(9) }
        ] as CastMember[];
        expect(castDueForDigest(cast)).toEqual(['Wren', 'Kai']);
        expect(castDueForDigest(cast, 1)).toEqual(['Wren']);
    });

    it('replaces the covered lines with one line and keeps the events', () => {
        const before = withEvents(10);
        const after = applyEventsDigest(before, 'Kai lost the mill.', undigestedEvents(before))!;
        expect(after.story_events).toBe('A miller in Vell.\n[So far]: Kai lost the mill.');
        expect(after.story_event_entries).toHaveLength(10);
        expect(after.story_events_digest).toEqual({ text: 'Kai lost the mill.', through: '1.10', count: 10 });
        expect(undigestedEvents(after)).toEqual([]);
    });

    it('lists later events after the digest, and counts on from it', () => {
        let d = applyEventsDigest(withEvents(10), 'Kai lost the mill.', undigestedEvents(withEvents(10)))!;
        d = upsertCastTimelineEntry(d, 'story_events', '2.1', 'Kai left Vell.', 'archivist');
        expect(d.story_events).toBe('A miller in Vell.\n[So far]: Kai lost the mill.\n- Kai left Vell.');
        expect(undigestedEvents(d).map((e) => e.coord)).toEqual(['2.1']);
        const again = applyEventsDigest(d, 'Kai lost the mill and left Vell.', undigestedEvents(d))!;
        expect(again.story_events_digest).toMatchObject({ through: '2.1', count: 11 });
        expect(again.story_events).toBe('A miller in Vell.\n[So far]: Kai lost the mill and left Vell.');
    });

    it('does not apply a digest written from events that have since changed', () => {
        const before = withEvents(10);
        const covered = undigestedEvents(before);
        const moved = upsertCastTimelineEntry(before, 'story_events', '1.3', 'Event 3 was rewritten.', 'archivist');
        expect(applyEventsDigest(moved, 'Stale.', covered)).toBe(moved);
    });

    it('drops the digest when a scene inside its span is rewritten', () => {
        const d = applyEventsDigest(withEvents(10), 'Kai lost the mill.', undigestedEvents(withEvents(10)))!;
        const rewritten = upsertCastTimelineEntry(d, 'story_events', '1.4', 'Event 4, rewritten.', 'archivist');
        expect(rewritten.story_events_digest).toBeUndefined();
        expect(rewritten.story_events).toContain('- Event 4, rewritten.');
        expect(rewritten.story_events).not.toContain('[So far]');
        expect(rewritten.story_events!.split('\n')).toHaveLength(11);
    });

    it('drops the digest when the story is rolled back to before it', () => {
        const d = applyEventsDigest(withEvents(10), 'Kai lost the mill.', undigestedEvents(withEvents(10)))!;
        const rolled = rollbackCastTimelineToCoord({ name: 'Kai', details: d } as CastMember, '1.5');
        expect(rolled.details?.story_events_digest).toBeUndefined();
        expect(rolled.details?.story_events).toBe(
            ['A miller in Vell.', ...[1, 2, 3, 4, 5].map((i) => `- Event ${i} happened.`)].join('\n')
        );
        const kept = rollbackCastTimelineToCoord({ name: 'Kai', details: d } as CastMember, '2.1');
        expect(kept.details?.story_events).toContain('[So far]: Kai lost the mill.');
    });

    it('is hidden from a reading of the story as of an earlier scene', () => {
        const d = applyEventsDigest(withEvents(10), 'Kai lost the mill.', undigestedEvents(withEvents(10)))!;
        expect(eventsDigestAt(d, '1.5')).toBeUndefined();
        expect(eventsDigestAt(d, '1.10')?.text).toBe('Kai lost the mill.');
    });

    it('turns into plain text the moment the writer edits the field', () => {
        const d = applyEventsDigest(withEvents(10), 'Kai lost the mill.', undigestedEvents(withEvents(10)))!;
        const edited = editCastField(
            { cast: [{ name: 'Kai', details: d }] },
            0,
            'details.story_events',
            `${d.story_events} He regrets it.`
        ).cast[0].details;
        expect(edited.story_events).toBe('A miller in Vell.\nKai lost the mill. He regrets it.');
        expect(edited.story_events_digest).toBeUndefined();
        expect(edited.story_event_entries).toEqual([]);
        const next = upsertCastTimelineEntry(edited, 'story_events', '2.1', 'Kai left Vell.', 'archivist');
        expect(next.story_events).toBe('A miller in Vell.\nKai lost the mill. He regrets it.\n- Kai left Vell.');
    });
});

describe('condenseDueCastEvents', () => {
    it('condenses the characters that are due and leaves the rest', async () => {
        const { condenseDueCastEvents } = await import('@/pipeline/castDigest');
        const story = { cast: [{ name: 'Kai', details: withEvents(10) }, { name: 'Mira', details: withEvents(3) }] };
        let committed: Record<string, unknown> = story;
        const ctx = {
            setLoadingStep: () => {},
            setStory: (fn: (prev: Record<string, unknown>) => Record<string, unknown>) => (committed = fn(committed))
        };
        const out = await condenseDueCastEvents(ctx as never, story);
        const [kai, mira] = out.cast as CastMember[];
        expect(kai.details?.story_events).toMatch(/^A miller in Vell\.\n\[So far\]: Kai borrowed from the river guild/);
        expect(kai.details?.story_event_entries).toHaveLength(10);
        expect(mira.details?.story_events_digest).toBeUndefined();
        expect((committed.cast as CastMember[])[0].details?.story_events_digest?.through).toBe('1.10');
    });

    it('makes no call when nobody is due', async () => {
        const { condenseDueCastEvents } = await import('@/pipeline/castDigest');
        const { runAgentWithEscalation } = await import('@/pipeline/escalation');
        vi.mocked(runAgentWithEscalation).mockClear();
        const story = { cast: [{ name: 'Mira', details: withEvents(3) }] };
        expect(await condenseDueCastEvents({} as never, story)).toBe(story);
        expect(runAgentWithEscalation).not.toHaveBeenCalled();
    });
});
