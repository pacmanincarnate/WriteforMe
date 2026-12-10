/**
 * @module domain/serial/serialStoryState
 * Serial story types, load-time field normalization, episode mapping, and roster/thread state synchronization.
 */

import { isSeriesStory } from '@/domain/series/plan';
import { storySequenceCount } from '@/domain/story/form';
import type {
    ArcWindow,
    CastRotation,
    OpenThread,
    RosterEntry,
    RosterTier,
    RotateBy,
    SerialInfo,
    SerialState,
    SerialThread,
    SerialThreadMeta,
    SeriesInfo,
    Story
} from '@/types';
import type { SeriesSceneReport, SeriesSceneReportResult } from '@/domain/series/sceneReport';
import { DEFAULT_CAST_POLICY, DEFAULT_THREAD_POLICY } from './serialTypes';

export type SerialStory = Partial<Story> & { series: SeriesInfo; serial: SerialInfo };

export interface SerialSetup {
    rotation?: CastRotation;
    rotateBy?: RotateBy;
    episodesPerSequence?: number;
}

/** Where one scene sits in the arc. `sceneIdx` is 0-based; `seqNum` is the sequence's number (1-based). */
export interface SerialScenePosition {
    seqNum: number;
    sceneIdx: number;
    sceneCount: number;
    sequenceCount: number;
}

export interface SerialSceneFacts extends SerialScenePosition {
    /** The existing `"seq-scene"` prose key. */
    sceneKey: string;
    charactersPresent: string[];
    pov?: string;
}

export type SerialThreadNote = { id: string; change: 'parked' | 'kept_warm'; note: string };
export type SerialSceneReport = SeriesSceneReport & { serial_thread_notes?: SerialThreadNote[] };

export interface LongformSceneReportResult extends Omit<SeriesSceneReportResult, 'patch'> {
    patch: SeriesSceneReportResult['patch'] & { serial?: SerialInfo };
    /** Plain notes about the episode plan, for the user: what was planned and did not happen. */
    serialNotes: string[];
}

const clampInt = (val: unknown, min: number, max: number, fallback: number) => {
    const n = Math.floor(Number(val));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
export const lower = (s: unknown) => (typeof s === 'string' ? s.trim().toLowerCase() : '');

export function isSerialStory(story: Partial<Story> | null | undefined): story is SerialStory {
    return isSeriesStory(story) && Boolean(story.serial) && typeof story.serial === 'object';
}

export function createSerialInfo(setup: SerialSetup = {}): SerialInfo {
    return {
        arc_time: { mode: 'forward', start: { day: 0 } },
        policy: {
            threads: { ...DEFAULT_THREAD_POLICY },
            cast: {
                ...DEFAULT_CAST_POLICY,
                rotation: setup.rotation === 'ensemble' ? 'ensemble' : 'anchored',
                rotateBy: setup.rotateBy ?? DEFAULT_CAST_POLICY.rotateBy
            },
            episodesPerSequence: clampInt(setup.episodesPerSequence, 1, 3, 2)
        },
        roster: [],
        episodes: [],
        arc_first_episode: 1,
        thread_meta: {},
        plans: {}
    };
}

/** Load-time guard. A story without `serial` passes through untouched; a broken one is repaired or dropped. */
export function normalizeSerialFields<T extends Record<string, unknown>>(story: T): T {
    if (!story || typeof story !== 'object' || !('serial' in story)) return story;
    const s = story as Record<string, unknown>;
    const raw = s.serial as Partial<SerialInfo> | null;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !isSeriesStory(s as Partial<Story>)) {
        delete s.serial;
        return story;
    }
    const base = createSerialInfo();
    const policy = (raw.policy || {}) as Partial<SerialInfo['policy']>;
    const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
    s.serial = {
        ...raw,
        arc_time: isRecord(raw.arc_time) && isRecord(raw.arc_time.start) ? raw.arc_time : base.arc_time,
        policy: {
            threads: { ...base.policy.threads, ...(isRecord(policy.threads) ? policy.threads : {}) },
            cast: { ...base.policy.cast, ...(isRecord(policy.cast) ? policy.cast : {}) },
            episodesPerSequence: clampInt(policy.episodesPerSequence, 1, 3, base.policy.episodesPerSequence),
            ...(policy.interludeAfterArcs ? { interludeAfterArcs: policy.interludeAfterArcs } : {})
        },
        roster: Array.isArray(raw.roster) ? raw.roster.filter((r) => r && typeof r.name === 'string' && r.name) : [],
        episodes: Array.isArray(raw.episodes) ? raw.episodes.filter((e) => e && Number.isFinite(e.number)) : [],
        arc_first_episode: clampInt(raw.arc_first_episode, 1, Number.MAX_SAFE_INTEGER, 1),
        thread_meta: isRecord(raw.thread_meta) ? raw.thread_meta : {},
        plans: isRecord(raw.plans) ? raw.plans : {}
    } as SerialInfo;
    return story;
}

// --- episodes over sequences ----------------------------------------------------

const perSequence = (serial: SerialInfo) => clampInt(serial.policy.episodesPerSequence, 1, 3, 2);

/** The global episode numbers that sequence `seqNum` holds. An arc's length is `sequences x episodesPerSequence`. */
export function episodesOfSequence(story: SerialStory, seqNum: number): number[] {
    const k = perSequence(story.serial);
    const first = story.serial.arc_first_episode + (Math.max(1, Math.floor(seqNum)) - 1) * k;
    return Array.from({ length: k }, (_, i) => first + i);
}

/** The episode a scene belongs to: a sequence's scenes are split evenly, in order. */
export function episodeOfScene(story: SerialStory, pos: SerialScenePosition): { episode: number; isFirst: boolean; isLast: boolean } {
    const eps = episodesOfSequence(story, pos.seqNum);
    const count = Math.max(1, pos.sceneCount);
    const chunk = (idx: number) => Math.min(eps.length - 1, Math.floor((Math.max(0, idx) * eps.length) / count));
    const here = chunk(pos.sceneIdx);
    return {
        episode: eps[here],
        isFirst: pos.sceneIdx === 0 || chunk(pos.sceneIdx - 1) !== here,
        isLast: pos.sceneIdx >= count - 1 || chunk(pos.sceneIdx + 1) !== here
    };
}

function leavingNames(serial: SerialInfo): string[] {
    if (!serial.next_cast) return [];
    const staying = new Set(serial.next_cast.active.map(lower));
    return serial.roster.filter((r) => r.status === 'active' && !staying.has(lower(r.name))).map((r) => r.name);
}

export function arcWindowOf(
    story: SerialStory,
    sequenceCount = storySequenceCount(story)
): ArcWindow {
    const first = story.serial.arc_first_episode;
    const count = Math.max(1, Math.floor(sequenceCount) || storySequenceCount(story)) * perSequence(story.serial);
    return { startsAt: first, endsAt: first + count - 1, leaving: leavingNames(story.serial) };
}

// --- roster and ledger view -------------------------------------------------------

type CastLike = { name?: unknown; corner_role?: unknown; is_initial_cast?: unknown };

function castOf(story: Partial<Story>): CastLike[] {
    return (Array.isArray(story.cast) ? (story.cast as CastLike[]) : []).filter((c) => c && lower(c.name));
}

function leadName(story: Partial<Story>): string | undefined {
    const cast = castOf(story);
    const lead = cast.find((c) => lower(c.corner_role) === 'main_character') || cast[0];
    return lead ? String(lead.name).trim() : undefined;
}

function tierOf(c: CastLike): RosterTier {
    if (lower(c.corner_role)) return 'core';
    return c.is_initial_cast ? 'supporting' : 'minor';
}

/**
 * Brings the roster in line with the story's cast: the cast the arc was actually given is who is on
 * stage, whatever the plan asked for. A parked thread whose owner is back is picked up again.
 * A story with no cast yet (a new arc before its cast step) is left as it is.
 */
export function syncSerial(story: SerialStory, episode: number): SerialInfo {
    const serial = story.serial;
    const cast = castOf(story);
    if (cast.length === 0) return serial;
    const onStage = new Map(cast.map((c) => [lower(c.name), c]));
    const known = new Set(serial.roster.map((r) => lower(r.name)));
    const lead = lower(leadName(story));
    const anchored = serial.policy.cast.rotation === 'anchored';
    const hasAnchor = serial.roster.some((r) => r.anchored);
    const roster: RosterEntry[] = serial.roster.map((r) => {
        if (r.status === 'dead' || r.status === 'retired' || r.status === 'guest') return r;
        const active = onStage.has(lower(r.name));
        if (active === (r.status === 'active')) return r;
        return active
            ? { ...r, status: 'active' as const, active_since_episode: episode, rested_arcs: 0 }
            : { ...r, status: 'resting' as const };
    });
    cast.forEach((c) => {
        const key = lower(c.name);
        if (known.has(key)) return;
        known.add(key);
        roster.push({
            name: String(c.name).trim(),
            tier: tierOf(c),
            status: 'active',
            introduced_episode: episode,
            last_on_page_episode: Math.max(0, episode - 1),
            appearances: 0,
            pov_episodes: 0,
            thread_ids: [],
            active_since_episode: episode,
            ...(anchored && !hasAnchor && key === lead ? { anchored: true } : {})
        });
    });
    const activeNames = new Set(roster.filter((r) => r.status === 'active').map((r) => lower(r.name)));
    const ownersOf = new Map((story.open_threads || []).map((t) => [t.id, (t.owners || []).map(lower)]));
    const thread_meta: Record<string, SerialThreadMeta> = {};
    Object.entries(serial.thread_meta).forEach(([id, m]) => {
        // Parked in an earlier arc and the owner is in this arc's cast: the thread is picked up again.
        const back = m.parked && m.parked.episode < serial.arc_first_episode && (ownersOf.get(id) || []).some((o) => activeNames.has(o));
        thread_meta[id] = back ? { ...m, parked: undefined, resumed_episode: episode } : m;
    });
    return { ...serial, roster, thread_meta };
}

export function defaultMeta(t: OpenThread, serial: SerialInfo): SerialThreadMeta {
    const first = serial.arc_first_episode;
    // A thread the story opened, or one the plan pays off in this arc, is arc-sized. The rest are the spine.
    const side = t.source === 'model' || t.intent === 'pay_off';
    const moved = (t.touches || []).filter((x) => x.scene !== 'plan').length;
    return {
        scope: side ? 'side' : 'series',
        opened_episode: first,
        last_touched_episode: Math.max(0, first - 1),
        weight: side ? 2 : 1,
        moves: Math.max(1, moved)
    };
}

/** The serial fields of one ledger thread, with defaults for a thread the serial layer has not seen yet. */
export function threadMetaOf(serial: SerialInfo, thread: OpenThread): SerialThreadMeta {
    return serial.thread_meta[thread.id] ?? defaultMeta(thread, serial);
}

export function mainThreadId(story: Partial<Story>): string {
    const first = Array.isArray(story.threads) ? (story.threads[0] as { id?: unknown } | undefined) : undefined;
    return String(first?.id || 'T1');
}

/**
 * The scheduler's view of the story with `episode` as the next one to plan. The arc's main thread
 * is the book's own A-story, which the series ending contract already closes; it is added here as
 * a thread of scope `main` and is never written back to the ledger.
 */
export function serialStateOf(story: SerialStory, episode: number): SerialState {
    const serial = syncSerial(story, episode);
    const first = serial.arc_first_episode;
    const ledger: SerialThread[] = (story.open_threads || []).map((t) => ({
        ...t,
        owners: t.owners || [],
        ...threadMetaOf(serial, t)
    }));
    const a = (Array.isArray(story.threads) ? story.threads[0] : undefined) as { name?: unknown; title?: unknown; description?: unknown } | undefined;
    const lead = leadName(story);
    const main: SerialThread = {
        id: mainThreadId(story),
        title: String(a?.name || a?.title || "This arc's main plot"),
        description: String(a?.description || ''),
        status: 'open',
        origin_book: story.series.book_number,
        scope: 'main',
        owners: lead ? [lead] : [],
        weight: 3,
        opened_episode: first,
        last_touched_episode: Math.max(first, episode - 1),
        moves: Math.max(1, episode - first),
        touches: []
    };
    const threads = [main, ...ledger];
    const nextId = ledger.reduce((max, t) => Math.max(max, Number(/^S(\d+)$/i.exec(t.id)?.[1]) || 0), 0) + 1;
    return {
        arc_number: story.series.book_number,
        arc_time: serial.arc_time,
        policy: serial.policy,
        threads,
        roster: serial.roster.map((r) => ({
            ...r,
            thread_ids: threads.filter((t) => t.owners.some((o) => lower(o) === lower(r.name))).map((t) => t.id)
        })),
        episodes: serial.episodes,
        next_episode: episode,
        next_thread_id: nextId
    };
}
