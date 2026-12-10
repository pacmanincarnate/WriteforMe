/**
 * @module domain/serial/serialSceneTracking
 * Post-scene serial report folding, next-arc carry-over, and dashboard overview summary.
 */

import { applySeriesSceneReport } from '@/domain/series/sceneReport';
import { isThreadOpen } from '@/domain/series/seriesThreads';
import { storySequenceCount } from '@/domain/story/form';
import type {
    ArcCastPlan,
    CastRotation,
    EpisodePlan,
    OpenThread,
    RosterEntry,
    SerialInfo,
    SerialThread,
    SerialThreadMeta,
    Story
} from '@/types';
import { applyArcCast, planArcCast } from './serialCast';
import { phaseOf } from './scheduler';
import { episodePlanFor } from './serialScenePlanning';
import {
    arcWindowOf,
    defaultMeta,
    episodeOfScene,
    isSerialStory,
    lower,
    mainThreadId,
    serialStateOf,
    syncSerial,
    threadMetaOf,
    type LongformSceneReportResult,
    type SerialSceneFacts,
    type SerialSceneReport
} from './serialStoryState';

/**
 * Applies the continuity pass's report for one scene. For a serial it also moves the serial
 * fields: thread movement counted once per episode, closes, parked threads, who was on the page
 * and which scenes make up the episode. Any other story gets `applySeriesSceneReport` unchanged.
 */
export function applyLongformSceneReport(
    story: Partial<Story> | null | undefined,
    report: SerialSceneReport | null | undefined,
    sceneLabel: string,
    facts?: SerialSceneFacts
): LongformSceneReportResult {
    if (!isSerialStory(story) || !facts || !report) return { ...applySeriesSceneReport(story, report, sceneLabel), serialNotes: [] };
    const at = episodeOfScene(story, facts);
    const ep = at.episode;
    const serial = syncSerial(story, ep);
    const book = story.series.book_number;
    const p = serial.policy.threads;
    const metaBefore = (t: OpenThread) => threadMetaOf(serial, t);
    const before = story.open_threads || [];
    const liveSide = before.filter((t) => isThreadOpen(t) && metaBefore(t).scope === 'side' && !metaBefore(t).parked).length;
    const openNow = before.filter(isThreadOpen).length;
    // The serial's own thread policy decides how many threads may be open, not the book's length.
    const base = applySeriesSceneReport(story, report, sceneLabel, { maxOpen: openNow + Math.max(0, p.side.max - liveSide), maxPayOffs: Number.MAX_SAFE_INTEGER });

    let threads = base.patch.open_threads ?? before;
    const plan = serial.plans[String(ep)];
    const thread_meta: Record<string, SerialThreadMeta> = { ...serial.thread_meta };
    const moved = new Set((report.open_thread_updates || []).map((u) => String(u?.id || '').toUpperCase()));
    const opened = new Set(base.openedThreads.map((t) => t.id));
    threads.forEach((t) => {
        if (opened.has(t.id)) {
            thread_meta[t.id] = { scope: 'side', opened_episode: ep, last_touched_episode: ep, last_moved_episode: ep, weight: 2, moves: 1, target_close_episode: ep + 6, spawned_from: plan?.open[0]?.grow_from };
            return;
        }
        if (!moved.has(t.id.toUpperCase()) || t.status === 'abandoned') return;
        const m = thread_meta[t.id] ?? defaultMeta(t, serial);
        thread_meta[t.id] = {
            ...m,
            last_touched_episode: ep,
            last_moved_episode: ep,
            moves: m.last_moved_episode === ep ? m.moves : m.moves + 1,
            parked: undefined, // a thread that moves on the page is no longer on hold
            closed_episode: t.status === 'resolved' ? (m.closed_episode ?? ep) : m.closed_episode
        };
    });
    const notes = (Array.isArray(report.serial_thread_notes) ? report.serial_thread_notes : []).filter((n) => n && (n.change === 'parked' || n.change === 'kept_warm'));
    notes.forEach((n) => {
        const id = String(n.id || '').toUpperCase();
        const t = threads.find((x) => x.id.toUpperCase() === id);
        if (!t || !isThreadOpen(t)) return;
        const note = String(n.note || '').trim() || (n.change === 'parked' ? 'Left on hold.' : 'Mentioned.');
        const m = thread_meta[t.id] ?? defaultMeta(t, serial);
        thread_meta[t.id] = { ...m, last_touched_episode: ep, ...(n.change === 'parked' ? { parked: { episode: ep, note } } : {}) };
        threads = threads.map((x) =>
            x.id === t.id ? { ...x, last_note: `Book ${book}, scene ${sceneLabel}: ${note}`, touches: [...(x.touches || []), { book, scene: sceneLabel, note }] } : x
        );
    });

    // An arc-sized thread may close whenever it is ready, so its pay-off is not a contract breach.
    const sideIds = new Set(threads.filter((t) => (thread_meta[t.id] ?? defaultMeta(t, serial)).scope === 'side').map((t) => t.id));
    const allowed = (v: { rule: string; subject: string }) => !(v.rule === 'must_stay_open' && sideIds.has(v.subject));
    const series = base.patch.series
        ? { ...base.patch.series, contract_violations: (base.patch.series.contract_violations || []).filter(allowed) }
        : base.patch.series;

    const present = new Set(facts.charactersPresent.map(lower));
    const pov = lower(facts.pov);
    const roster = serial.roster.map((r) => {
        const key = lower(r.name);
        if (!present.has(key) && key !== pov) return r;
        const firstThisEpisode = r.last_on_page_episode < ep || r.appearances === 0;
        return {
            ...r,
            last_on_page_episode: ep,
            appearances: r.appearances + (firstThisEpisode ? 1 : 0),
            pov_episodes: r.pov_episodes + (at.isFirst && key === pov ? 1 : 0)
        };
    });
    const existing = serial.episodes.find((e) => e.number === ep);
    const episode = {
        ...(existing ?? { number: ep, arc_number: book, kind: 'main' as const, scene_keys: [] as string[] }),
        scene_keys: Array.from(new Set([...(existing?.scene_keys ?? []), facts.sceneKey])),
        hook_kind: plan?.hook ?? existing?.hook_kind,
        pov: existing?.pov ?? (facts.pov || undefined)
    };
    const episodes = [...serial.episodes.filter((e) => e.number !== ep), episode].sort((x, y) => x.number - y.number);

    const serialNotes: string[] = [];
    if (at.isLast && plan) {
        plan.close
            .map((id) => threads.find((t) => t.id === id))
            .filter((t): t is OpenThread => !!t && isThreadOpen(t))
            .forEach((t) => serialNotes.push(`Episode ${ep} was planned to close "${t.title}" (${t.id}) and it is still open.`));
        plan.park
            .map((id) => threads.find((t) => t.id === id))
            .filter((t): t is OpenThread => !!t && isThreadOpen(t) && !thread_meta[t.id]?.parked)
            .forEach((t) => serialNotes.push(`Episode ${ep} was planned to park "${t.title}" (${t.id}) with an on-page exit, and no exit was reported.`));
    }

    return {
        patch: { ...base.patch, open_threads: threads, ...(series ? { series } : {}), serial: { ...serial, thread_meta, roster, episodes } },
        openedThreads: base.openedThreads,
        newViolations: base.newViolations.filter(allowed),
        serialNotes
    };
}

// --- the next arc ------------------------------------------------------------------------

const META_KEYS: Array<keyof SerialThreadMeta> = [
    'scope',
    'opened_episode',
    'last_touched_episode',
    'target_close_episode',
    'min_episodes_open',
    'weight',
    'depends_on',
    'closed_episode',
    'moves',
    'last_moved_episode',
    'parked',
    'resumed_episode',
    'spawned_from'
];

function pickMeta(t: SerialThread): SerialThreadMeta {
    const out: Record<string, unknown> = {};
    META_KEYS.forEach((k) => {
        if (t[k] !== undefined) out[k] = t[k];
    });
    return out as unknown as SerialThreadMeta;
}

/**
 * The serial state the next arc starts with: episode numbering continues, the rotation seats the
 * cast (picked in the wrap-up, or now if the arc ended early), and only open threads keep their
 * serial fields.
 */
export function carrySerialToNextArc(source: Partial<Story> | null | undefined, sequenceCount?: number): SerialInfo | undefined {
    if (!isSerialStory(source)) return undefined;
    const count =
        sequenceCount ||
        (Array.isArray(source.sequences) ? source.sequences.length : 0) ||
        storySequenceCount(source);
    const lastWritten = source.serial.episodes.reduce((max, e) => Math.max(max, e.number), 0);
    const nextFirst = Math.max(lastWritten, arcWindowOf(source, count).endsAt) + 1;
    const state = serialStateOf(source, nextFirst);
    const seated: ArcCastPlan = source.serial.next_cast ?? planArcCast(state, []);
    const applied = applyArcCast(state, seated);
    const main = mainThreadId(source);
    const thread_meta: Record<string, SerialThreadMeta> = {};
    // Parked threads stay parked until their owner is really cast: syncSerial picks them up then.
    state.threads.filter((t) => t.id !== main && isThreadOpen(t)).forEach((t) => (thread_meta[t.id] = pickMeta(t)));
    const time = source.serial.arc_time;
    return {
        arc_time: { mode: 'forward', start: time.end ?? time.start },
        policy: source.serial.policy,
        roster: applied.roster.map((r) => ({ ...r, thread_ids: r.thread_ids.filter((id) => id !== main) })),
        episodes: source.serial.episodes,
        arc_first_episode: nextFirst,
        thread_meta,
        plans: {},
        seated
    };
}

// --- for the dashboard ---------------------------------------------------------------

export interface SerialSummary {
    arc: number;
    /** Episodes written in this arc, and the arc's planned length. */
    written: number;
    length: number;
    nextEpisode: number;
    phase: EpisodePlan['phase'] | 'done';
    rotation: CastRotation;
    spine: SerialThread[];
    side: SerialThread[];
    parked: SerialThread[];
    onStage: RosterEntry[];
    resting: RosterEntry[];
    /** What the scheduler would flag for the next episode. */
    warnings: string[];
}

/** A read-only overview of where the serial stands, for the dashboard card. */
export function summarizeSerial(story: Partial<Story> | null | undefined): SerialSummary | null {
    if (!isSerialStory(story)) return null;
    const count = (Array.isArray(story.sequences) ? story.sequences.length : 0) || storySequenceCount(story);
    const window = arcWindowOf(story, count);
    const inArc = story.serial.episodes.filter((e) => e.number >= window.startsAt && e.number <= window.endsAt);
    const nextEpisode = inArc.reduce((max, e) => Math.max(max, e.number), window.startsAt - 1) + 1;
    const done = nextEpisode > window.endsAt;
    const state = serialStateOf(story, Math.min(nextEpisode, window.endsAt));
    const open = state.threads.filter((t) => isThreadOpen(t) && t.scope !== 'main');
    const plan = done || state.roster.length === 0 ? null : episodePlanFor(story, nextEpisode, count);
    return {
        arc: story.series.book_number,
        written: inArc.length,
        length: window.endsAt - window.startsAt + 1,
        nextEpisode,
        phase: done ? 'done' : phaseOf(nextEpisode, window, state.policy.threads),
        rotation: state.policy.cast.rotation,
        spine: open.filter((t) => t.scope === 'series' && !t.parked),
        side: open.filter((t) => t.scope === 'side' && !t.parked),
        parked: open.filter((t) => t.parked),
        onStage: state.roster.filter((r) => r.status === 'active'),
        resting: state.roster.filter((r) => r.status === 'resting'),
        warnings: plan?.warnings ?? []
    };
}
