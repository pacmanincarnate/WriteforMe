/**
 * @module domain/story/board
 * The story as a board: one column per sequence of its form, under its acts, and one lane per
 * plot thread or per point of view. Every scene is a card in the cell where its sequence and
 * lane meet; a sequence with no scenes yet shows its plan there instead. Pure: the Story Board
 * view only draws what this returns. See `docs/STORY_BOARD.md`.
 */
import { formOf, formSequences } from './form';

export type BoardLaneMode = 'thread' | 'pov';

/** `written` has prose, `outlined` has a plan, `titled` is a title and nothing else. */
export type BoardCardState = 'written' | 'outlined' | 'titled';

export interface BoardCard {
    /** `${seqIdx}-${sceneIdx}`, the key the scene's prose is stored under. */
    key: string;
    seqIdx: number;
    sceneIdx: number;
    /** As the outline shows it: "2.3". */
    number: string;
    title: string;
    pov: string;
    /** The first thread the scene carries, or '' when it names none. */
    threadId: string;
    laneId: string;
    state: BoardCardState;
}

/** What a sequence with no scenes yet plans for one lane, in place of its cards. */
export interface BoardPlaceholder {
    seqIdx: number;
    laneId: string;
    text: string;
}

export interface BoardColumn {
    seqIdx: number;
    number: number;
    title: string;
    act: number;
    /** The author fixed what happens here. */
    pinned: boolean;
    /** Its plan is kept when the outline is planned again. */
    locked: boolean;
}

export interface BoardAct {
    number: number;
    title: string;
    /** How many columns the act spans. */
    span: number;
}

export interface BoardLane {
    /** A thread id or a character name; '' is the lane for scenes that have neither. */
    id: string;
    name: string;
    /** 0-based place among the named lanes, for its colour; -1 for the unnamed lane. */
    tone: number;
}

export interface StoryBoard {
    acts: BoardAct[];
    columns: BoardColumn[];
    lanes: BoardLane[];
    cards: BoardCard[];
    placeholders: BoardPlaceholder[];
}

type Rec = Record<string, unknown>;

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
const list = (value: unknown): Rec[] =>
    Array.isArray(value) ? (value.filter((v) => v && typeof v === 'object') as Rec[]) : [];

/** The plan fields that make a scene more than a title. */
const PLAN_FIELDS = ['scene_events', 'synopsis', 'objective', 'goal', 'description', 'summary'];

function hasProse(entry: unknown): boolean {
    if (typeof entry === 'string') return entry.trim().length > 0;
    const rec = entry as Rec | null | undefined;
    return Boolean(rec && (text(rec.final) || text(rec.draft)));
}

/** A scene with a title and nothing planned under it. */
export function isSceneUnplanned(scene: object | null | undefined): boolean {
    const rec = (scene || {}) as Rec;
    return !PLAN_FIELDS.some((field) => text(rec[field]));
}

function cardState(scene: Rec, prose: unknown): BoardCardState {
    if (hasProse(prose)) return 'written';
    return isSceneUnplanned(scene) ? 'titled' : 'outlined';
}

/** A planned sequence in one line. */
const SEQUENCE_LINES = ['dramatic_question', 'tactical_question', 'sequence_objective', 'summary'];

/** What the plan says each thread does in a sequence, by thread id; the first entry wins. */
function threadPlans(sequence: Rec): Map<string, string> {
    const plans = new Map<string, string>();
    for (const entry of list(sequence.thread_storylines)) {
        const id = text(entry.thread_id);
        const line = text(entry.storyline_advancement);
        if (id && line && !plans.has(id)) plans.set(id, line);
    }
    return plans;
}

/** One line for the whole sequence: its question, or else what the author or the form asks. */
function sequenceLine(sequence: Rec | undefined, beat: { pinned?: string; summary?: string }) {
    if (!sequence) return text(beat.pinned) || text(beat.summary);
    return SEQUENCE_LINES.map((field) => text(sequence[field])).find(Boolean) || '';
}

/** The lane names for scenes with no thread, or no point of view. */
export const BOARD_NO_LANE: Record<BoardLaneMode, string> = {
    thread: 'No Thread',
    pov: 'No Point of View'
};

/**
 * The board of a story. Columns follow the form, so a story that has only chosen its form
 * already has an empty board; a sequence added by hand past the form gets a column too.
 */
export function buildStoryBoard(story: object | null | undefined, mode: BoardLaneMode): StoryBoard {
    const s = (story || {}) as Rec;
    const form = formOf(s);
    const beats = formSequences(form);
    const sequences = list(s.sequences);
    const scenes = (s.scenes && typeof s.scenes === 'object' ? s.scenes : {}) as Rec;
    const prose = (s.prose && typeof s.prose === 'object' ? s.prose : {}) as Rec;
    const lastAct = form.acts[form.acts.length - 1];

    const count = Math.max(beats.length, sequences.length);
    const columns: BoardColumn[] = Array.from({ length: count }, (_, seqIdx) => {
        const beat = beats[seqIdx];
        const act = beat ? (form.acts.find((a) => a.sequences.includes(beat)) ?? lastAct) : lastAct;
        return {
            seqIdx,
            number: seqIdx + 1,
            title: text(sequences[seqIdx]?.title) || beat?.title || `Sequence ${seqIdx + 1}`,
            act: act.number,
            pinned: Boolean(beat?.pinned),
            locked: Boolean(beat?.locked)
        };
    });
    const acts: BoardAct[] = form.acts
        .map((act) => ({
            number: act.number,
            // Planned titles often repeat their own number ("Act 1: ..."); the header shows it once.
            title: (
                text(list(s.acts).find((a) => Number(a.number) === act.number)?.title) ||
                act.label ||
                act.title
            ).replace(/^act\s+\w+\s*[:.-]\s*/i, ''),
            span: columns.filter((col) => col.act === act.number).length
        }))
        .filter((act) => act.span > 0);

    const cards: BoardCard[] = columns.flatMap(({ seqIdx }) =>
        list(scenes[String(seqIdx)]).map((scene, sceneIdx) => {
            const threads = Array.isArray(scene.active_thread_ids) ? scene.active_thread_ids : [];
            const threadId = text(threads[0]);
            const pov = text(scene.pov_character);
            const key = `${seqIdx}-${sceneIdx}`;
            return {
                key,
                seqIdx,
                sceneIdx,
                number: `${seqIdx + 1}.${sceneIdx + 1}`,
                title: text(scene.title) || `Scene ${seqIdx + 1}.${sceneIdx + 1}`,
                pov,
                threadId,
                laneId: mode === 'thread' ? threadId : pov,
                state: cardState(scene, prose[key])
            };
        })
    );

    // What stands in a column until it has a scene. By thread, the plan's own line for each
    // thread; otherwise one line for the sequence, which belongs to no lane.
    const empty = columns.filter(({ seqIdx }) => list(scenes[String(seqIdx)]).length === 0);
    const threadPlaceholders: BoardPlaceholder[] =
        mode === 'thread'
            ? empty.flatMap(({ seqIdx }) =>
                  [...threadPlans(sequences[seqIdx] || {})].map(([laneId, line]) => ({
                      seqIdx,
                      laneId,
                      text: line
                  }))
              )
            : [];

    const named: Array<{ id: string; name: string }> =
        mode === 'thread'
            ? list(s.threads)
                  .map((t) => ({ id: text(t.id), name: text(t.name) || text(t.id) }))
                  .filter((t) => t.id)
            : [];
    // A lane for every thread or narrator a card names, even one the story's lists do not hold.
    for (const { laneId } of [...cards, ...threadPlaceholders]) {
        if (laneId && !named.some((lane) => lane.id === laneId)) {
            named.push({ id: laneId, name: laneId });
        }
    }
    const lanes: BoardLane[] = named.map((lane, tone) => ({ ...lane, tone }));
    if (lanes.length === 0 || cards.some((card) => !card.laneId)) {
        lanes.push({ id: '', name: lanes.length === 0 ? '' : BOARD_NO_LANE[mode], tone: -1 });
    }
    // A sequence's own line sits in the top row, under its header, and never makes a row.
    const placeholders = empty.flatMap(({ seqIdx }): BoardPlaceholder[] => {
        const perThread = threadPlaceholders.filter((p) => p.seqIdx === seqIdx);
        if (perThread.length) return perThread;
        const line = sequenceLine(sequences[seqIdx], beats[seqIdx] || {});
        return line ? [{ seqIdx, laneId: lanes[0].id, text: line }] : [];
    });
    return { acts, columns, lanes, cards, placeholders };
}
