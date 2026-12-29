/**
 * @module domain/story/bookends
 * Bookends outlining: the story's ends are fixed before its middle. The closing scene, the first
 * turn (the event that breaks the status quo) and the midpoint are planned as concrete events, the
 * sequences from the first turn on are anchored from the outside in, and every planner below is
 * told where the story is heading. What comes before the first turn is left to the status quo.
 * Which sequence each fixed point belongs to comes from the story's form. See `docs/BOOKENDS.md`.
 */

import type { ScrubbableSecret } from '@/domain/continuity/secretScrub';
import { escapeXml, extractAllTags, extractTag } from '@/utils';
import type { StoryForm } from '@/types';
import { cleanBookendText, entryTellsAnySecret } from './bookendSecretAlignment';
import { formOf, formSequenceCount, formSequences } from './form';
import { sequenceRangeLabel } from './formPrompt';

/** One fixed point of the story: what happens, what rides on it, and what it closes off for good. */
export interface StoryAnchor {
    event: string;
    stakes: string;
    no_return: string;
}

export interface StoryDestination {
    closing: StoryAnchor;
    /** The first turn: the event that breaks the status quo and opens the first anchored sequence. */
    opening: StoryAnchor;
    midpoint: StoryAnchor;
}

/** Where one sequence starts and where it has to land. */
export interface SpineEntry {
    number: number;
    opens: string;
    closes: string;
    stakes: string;
}

/** Present on a story only when it was outlined with bookends. */
export interface StoryBookends {
    destination: StoryDestination;
    spine: SpineEntry[];
}

/** Where the fixed points of a form sit, and the order its sequences are anchored in. */
export interface BookendsShape {
    /** How many sequences the form has. The last one ends on the closing scene. */
    count: number;
    /**
     * The first sequence that is anchored: it opens on the first turn. The ones before it are the
     * status quo, given room to build the world and held to nothing but stopping where the first
     * turn begins.
     */
    first: number;
    /** The sequence that ends on the midpoint. */
    midpoint: number;
    /**
     * The order sequences are anchored in: both ends, the midpoint, then inward. Each round is one
     * model call that sees every anchor fixed before it.
     */
    rounds: number[][];
}

/**
 * The fixed points of a form. The first turn opens the form's `inciting` sequence, or the one
 * after its `status_quo` sequence, or the second; the midpoint closes its `midpoint` sequence, or
 * the middle one.
 *
 * Sequences from `first` through `count` are anchored in chronological half-chaining rounds:
 * first half (`first..midpoint`) in forward chunks of 2 ending on `midpoint`, then second half
 * (`midpoint+1..count`) in forward chunks of 2 ending on `count`. Every sequence therefore sees
 * its immediate predecessor already anchored (or directly above it in the same round), eliminating
 * outside-in collision loops while keeping round count minimal.
 */
export function bookendsShape(form: StoryForm): BookendsShape {
    const count = formSequenceCount(form);
    const role = (name: string) => formSequences(form).find((seq) => seq.role === name)?.number;
    const statusQuo = role('status_quo');
    const first = Math.min(count, role('inciting') ?? (statusQuo ? statusQuo + 1 : 2));
    const midpoint = Math.min(
        count,
        Math.max(first, role('midpoint') ?? Math.ceil((first + count) / 2) - 1)
    );

    const chunkChronological = (start: number, end: number): number[][] => {
        const chunks: number[][] = [];
        for (let n = start; n <= end; n += 2) {
            chunks.push(n + 1 <= end ? [n, n + 1] : [n]);
        }
        return chunks;
    };

    const rounds: number[][] =
        first === count
            ? [[count]]
            : [
                  ...chunkChronological(first, midpoint),
                  ...(midpoint < count ? chunkChronological(midpoint + 1, count) : [])
              ];
    return { count, first, midpoint, rounds };
}

/** The fixed points as the bookends planners are told them. */
export function formatFixedPointsXml(shape: BookendsShape): string {
    const statusQuo = sequenceRangeLabel(1, shape.first - 1);
    return `<fixed_points>
  <status_quo>${statusQuo === 'none' ? 'No sequence. The book opens on the first turn.' : statusQuo}</status_quo>
  <first_turn>Opens Sequence ${shape.first}</first_turn>
  <midpoint>Closes Sequence ${shape.midpoint}</midpoint>
  <closing_scene>Closes Sequence ${shape.count}</closing_scene>
</fixed_points>`;
}

function parseAnchor(block: string): StoryAnchor {
    return {
        event: extractTag(block, 'event'),
        stakes: extractTag(block, 'stakes'),
        no_return: extractTag(block, 'no_return')
    };
}

/** Reads the three fixed points from a model reply, or nothing if any of them has no event. */
export function parseDestination(text: string): StoryDestination | null {
    const destination: StoryDestination = {
        closing: parseAnchor(extractTag(text, 'closing_scene')),
        // `opening_scene` is what the first version of the prompt called it.
        opening: parseAnchor(extractTag(text, 'first_turn') || extractTag(text, 'opening_scene')),
        midpoint: parseAnchor(extractTag(text, 'midpoint'))
    };
    return destination.closing.event.trim() &&
        destination.opening.event.trim() &&
        destination.midpoint.event.trim()
        ? destination
        : null;
}

function parseAnchorNumber(raw: string): number {
    const cleaned = raw.trim();
    const match = /^(?:sequence\s*)?(\d+)$/i.exec(cleaned);
    return match ? parseInt(match[1], 10) : NaN;
}

/** Reads `<sequence_anchor>` blocks, keeping only the sequence numbers that were asked for. */
export function parseSpineEntries(text: string, wanted: number[]): SpineEntry[] {
    const found = new Map<number, SpineEntry>();
    extractAllTags(text, 'sequence_anchor').forEach((block) => {
        const number = parseAnchorNumber(extractTag(block, 'number'));
        const entry: SpineEntry = {
            number,
            opens: extractTag(block, 'opens'),
            closes: extractTag(block, 'closes'),
            stakes: extractTag(block, 'stakes')
        };
        if (
            wanted.includes(number) &&
            entry.opens.trim() &&
            entry.closes.trim() &&
            !found.has(number)
        ) {
            found.set(number, entry);
        }
    });
    return [...found.values()];
}

function isValidSpineEntry(value: unknown): value is SpineEntry {
    if (!value || typeof value !== 'object') return false;
    const entry = value as Partial<SpineEntry>;
    return (
        typeof entry.number === 'number' &&
        Number.isInteger(entry.number) &&
        entry.number >= 1 &&
        typeof entry.opens === 'string' &&
        entry.opens.trim().length > 0 &&
        typeof entry.closes === 'string' &&
        entry.closes.trim().length > 0 &&
        typeof entry.stakes === 'string'
    );
}

/** The story's bookends, or nothing when it was outlined front to back or the record is damaged. */
export function storyBookends(story: unknown): StoryBookends | null {
    const raw = (story && typeof story === 'object' ? (story as Record<string, unknown>).bookends : null) as
        | Partial<StoryBookends>
        | null
        | undefined;
    const destination = raw?.destination;
    if (
        !destination?.closing?.event?.trim() ||
        !destination.opening?.event?.trim() ||
        !destination.midpoint?.event?.trim()
    ) {
        return null;
    }
    const spine = Array.isArray(raw?.spine)
        ? raw.spine
              .map((item) =>
                  item && typeof item === 'object' && typeof (item as SpineEntry).stakes !== 'string'
                      ? { ...(item as SpineEntry), stakes: '' }
                      : item
              )
              .filter(isValidSpineEntry)
        : [];
    return { destination, spine };
}

function formatNumberList(numbers: number[]): string {
    if (numbers.length === 0) return 'none';
    const isContiguous = numbers.every((n, i) => i === 0 || n === numbers[i - 1] + 1);
    if (isContiguous) return sequenceRangeLabel(numbers[0], numbers[numbers.length - 1]);
    if (numbers.length === 1) return `Sequence ${numbers[0]}`;
    return `Sequences ${numbers.slice(0, -1).join(', ')} and ${numbers[numbers.length - 1]}`;
}

function formatClauseList(clauses: string[]): string {
    if (clauses.length <= 1) return clauses[0] || '';
    if (clauses.length === 2) return `${clauses[0]} and ${clauses[1]}`;
    return `${clauses.slice(0, -1).join(', ')}, and ${clauses[clauses.length - 1]}`;
}

export interface SequenceBookendsOptions {
    /** Last sequence number planned in the active batch; later spine entries telling `futureSecrets` are withheld. */
    batchTo?: number;
    /** Unrevealed secrets held beyond this batch (or for a later book) to scrub from destination and spine. */
    futureSecrets?: ReadonlyArray<ScrubbableSecret>;
    /** Cast names ignored when matching telling secret words. */
    castNames?: readonly string[];
}

export interface SceneBookendsOptions {
    /** Unrevealed secrets held beyond this sequence (or for a later book) to scrub from `<story_heading>`. */
    unrevealedSecrets?: ReadonlyArray<ScrubbableSecret>;
    /** Cast names ignored when matching telling secret words. */
    castNames?: readonly string[];
    /** True when the immediately preceding sequence already has drafted prose. */
    hasPreviousProse?: boolean;
}

function anchorXml(tag: string, anchor: StoryAnchor): string {
    return `  <${tag}>
    <event>${escapeXml(anchor.event)}</event>
    <stakes>${escapeXml(anchor.stakes)}</stakes>
    <no_return>${escapeXml(anchor.no_return)}</no_return>
  </${tag}>`;
}

/** The fixed points in story order, as the planners are shown them. */
export function formatDestinationXml(destination: StoryDestination): string {
    return `<story_destination>
${anchorXml('first_turn', destination.opening)}
${anchorXml('midpoint', destination.midpoint)}
${anchorXml('closing_scene', destination.closing)}
</story_destination>`;
}

/** The anchored sequences in story order. */
export function formatSpineXml(spine: SpineEntry[]): string {
    if (spine.length === 0) return '';
    const rows = [...spine]
        .sort((a, b) => a.number - b.number)
        .map(
            (entry) => `  <sequence_anchor>
    <number>${entry.number}</number>
    <opens>${escapeXml(entry.opens)}</opens>
    <closes>${escapeXml(entry.closes)}</closes>
    <stakes>${escapeXml(entry.stakes)}</stakes>
  </sequence_anchor>`
        )
        .join('\n');
    return `<sequence_spine>\n${rows}\n</sequence_spine>`;
}

/** Sent to the act planner. Empty for a story outlined front to back. */
export function actPlannerBookendsBlock(story: unknown): string {
    const bookends = storyBookends(story);
    if (!bookends) return '';
    const form = formOf(story as object);
    const shape = bookendsShape(form);
    const isPlain = form.craft === 'plain';
    const statusQuo =
        shape.first > 1
            ? `${sequenceRangeLabel(1, shape.first - 1)} ${shape.first > 2 ? 'are' : 'is'} given to the status quo, at its own pace, taking precedence over any default disruption cue in <story_form>, so the reader knows the world and what there is to lose before anything breaks; <first_turn> then opens Sequence ${shape.first}.`
            : `<first_turn> opens Sequence ${shape.first}.`;
    const escalationRule = isPlain
        ? 'Build each act around how its turn deepens or recasts what came before, honoring the non-conflict shape in <story_form>.'
        : `The central stakes (what can be won, lost, risked, or transformed in this story's genre) must carry greater weight at <midpoint> than at <first_turn>, and greater weight again at <closing_scene> (unless <story_form>'s <form_note> sets a different shape): name in each <act_mandate> how the act deepens or raises what is at stake.`;
    return `${formatDestinationXml(bookends.destination)}

DESTINATION DIRECTIVE: The three events in <story_destination> are already decided. ${statusQuo} Sequence ${shape.midpoint} ends on <midpoint>, and the final act ends on <closing_scene>. From <first_turn> on, build every act toward the next of them. ${escalationRule}

`;
}

/** Sent to the sequence planner and its reviewer. Empty for a story outlined front to back. */
export function sequencePlannerBookendsBlock(
    story: unknown,
    options: SequenceBookendsOptions = {}
): string {
    const bookends = storyBookends(story);
    if (!bookends) return '';
    const form = formOf(story as object);
    const shape = bookendsShape(form);
    const isPlain = form.craft === 'plain';
    const futureSecrets = options.futureSecrets || [];
    const castNames = options.castNames || [];
    const scrub = (text: string) => cleanBookendText(text, futureSecrets, castNames);

    const scrubAnchor = (anchor: StoryAnchor): StoryAnchor | null => {
        if (futureSecrets.length === 0) return anchor;
        const event = scrub(anchor.event);
        if (!event) return null;
        return { event, stakes: scrub(anchor.stakes), no_return: scrub(anchor.no_return) };
    };

    const visibleOpening = scrubAnchor(bookends.destination.opening);
    const visibleMidpoint = scrubAnchor(bookends.destination.midpoint);
    const hideClosing = options.batchTo !== undefined && options.batchTo < shape.count;
    const visibleClosing = hideClosing ? null : scrubAnchor(bookends.destination.closing);
    const destinationParts = [
        visibleOpening ? anchorXml('first_turn', visibleOpening) : '',
        visibleMidpoint ? anchorXml('midpoint', visibleMidpoint) : '',
        visibleClosing ? anchorXml('closing_scene', visibleClosing) : ''
    ].filter(Boolean);
    const destinationXml =
        destinationParts.length > 0
            ? `<story_destination>\n${destinationParts.join('\n')}\n</story_destination>`
            : '';

    const visibleSpine =
        futureSecrets.length === 0
            ? bookends.spine
            : bookends.spine.flatMap((entry) => {
                  if (
                      options.batchTo !== undefined &&
                      entry.number > options.batchTo &&
                      entryTellsAnySecret(entry, futureSecrets, castNames)
                  ) {
                      return [];
                  }
                  const opens = scrub(entry.opens);
                  const closes = scrub(entry.closes);
                  if (!opens || !closes) return [];
                  return [{ ...entry, opens, closes, stakes: scrub(entry.stakes) }];
              });
    const spine = formatSpineXml(visibleSpine);

    // Exclude any status-quo sequence already anchored in a legacy story's spine so directives never contradict.
    const anchoredNumbers = new Set(bookends.spine.map((e) => e.number));
    const unanchoredStatusQuo: number[] = [];
    for (let n = 1; n < shape.first; n++) {
        if (!anchoredNumbers.has(n)) unanchoredStatusQuo.push(n);
    }
    const hasStatusQuoDirective = unanchoredStatusQuo.length > 0;
    const statusQuoRange = formatNumberList(unanchoredStatusQuo);
    const stopsAtThreshold =
        hasStatusQuoDirective &&
        unanchoredStatusQuo[unanchoredStatusQuo.length - 1] === shape.first - 1;

    const fixedPointClauses = [
        visibleOpening ? `Sequence ${shape.first} opens on <first_turn>` : '',
        visibleMidpoint ? `Sequence ${shape.midpoint} ends on <midpoint>` : '',
        visibleClosing ? `Sequence ${shape.count} ends on <closing_scene>` : ''
    ].filter(Boolean);
    const escalationClause = isPlain
        ? ` From Sequence ${shape.first} on, each sequence develops the situation or deepens the contrast toward the turn and conclusion.`
        : ` From Sequence ${shape.first} on, each sequence deepens what is at stake in this genre or narrows the path back to the old normal (unless <story_form>'s <form_note> sets a different shape).`;

    const directiveBlock =
        destinationXml || spine
            ? `<bookends_directive>
BOOKENDS DIRECTIVE: The story's ends were planned before its middle and are fixed.${
                  spine
                      ? ` For every sequence in <sequence_spine>, <starting_state> MUST begin from its <opens> and <ending_hook> MUST land on its <closes>. Plan what happens between them without moving, softening, or reordering these anchors.`
                      : ''
              }${fixedPointClauses.length > 0 ? ` ${formatClauseList(fixedPointClauses)}.` : ''}${escalationClause}
</bookends_directive>`
            : '';

    const statusQuoBlock = hasStatusQuoDirective
        ? `<status_quo_directive>
STATUS QUO DIRECTIVE: ${statusQuoRange} ${unanchoredStatusQuo.length > 1 ? 'are' : 'is'} not anchored—build ${statusQuoRange} as a live, self-contained opening mini-arc rooted in the ordinary world BEFORE <first_turn> that takes precedence over any default disruption cue in <story_form> or <sequence_form_guide>: ${
              isPlain
                  ? 'introduce the people, place, everyday rhythm, and lived-in relationships through active human moments and subtle contrast, without manufacturing antagonism or ticking clocks.'
                  : 'center the sequence’s <dramatic_question> and <sequence_climax> on a strictly ordinary, status-quo-native pursuit (daily livelihood, obligation, local friction, or active relationships with supporting cast) that proves why the protagonist guards their Safety Habit—planting grounded foreshadowing of coming pressures while keeping <first_turn> itself completely unstaged.'
          }${
              stopsAtThreshold
                  ? ` Reserve every event, discovery, or chase in <first_turn> strictly for Sequence ${shape.first}; bring the <ending_hook> of Sequence ${shape.first - 1} causally onto the threshold of <first_turn> without triggering it.`
                  : ''
          }
</status_quo_directive>`
        : '';

    const parts = [destinationXml, spine, directiveBlock, statusQuoBlock].filter(Boolean);
    if (parts.length === 0) return '';
    return `${parts.join('\n\n')}\n\n`;
}

/** Sent to the scene planner for the sequence before the first turn, which is held to no anchors. */
function statusQuoSceneBlock(
    destination: StoryDestination,
    unrevealedSecrets: ReadonlyArray<ScrubbableSecret>,
    castNames: readonly string[],
    isPlain: boolean
): string {
    const firstTurnEvent = cleanBookendText(destination.opening.event, unrevealedSecrets, castNames);
    const heading = firstTurnEvent
        ? `<story_heading>\n  <first_turn_of_the_story>${escapeXml(firstTurnEvent)}</first_turn_of_the_story>\n</story_heading>\n\n`
        : '';
    if (isPlain) {
        return `${heading}STATUS QUO DIRECTIVE:
1. This sequence opens the world before the story's first turn. Build it as a lived-in, self-contained opening stretch introducing the place, everyday craft or rhythm, active relationships (including supporting cast), and subtle details that later turns will recast—without inventing artificial antagonists or rising stakes.
2. Give every scene concrete physical activity, live human interaction or keen observation, and a quiet shift in mood, understanding, or situation so each beat feels alive rather than a static description.
3. ${firstTurnEvent ? '<story_heading> is a heading, not material. Keep everything from <first_turn_of_the_story> onward unplayed and unpredicted in this sequence, closing cleanly on its threshold.' : 'Keep everything from the first turn onward unplayed and unpredicted in this sequence, closing cleanly on its threshold.'}
`;
    }
    return `${heading}STATUS QUO DIRECTIVE:
1. This sequence takes place BEFORE the story's first turn in the normal world under quiet stress. Build it as a self-contained opening mini-arc—never static solo routines and never an early preview of ${firstTurnEvent ? '<first_turn_of_the_story>' : 'the first turn'}—introducing canonical locations, everyday stakes, active relationships (including secondary supporting cast C5–C6), and why the lead clings to their Safety Habit.
2. Center Scenes 1 through N-1 on a strictly ordinary, status-quo-native pursuit: each scene needs an active immediate want, live interpersonal friction or practical obstacle, and a genuine shift in tension that earns reader investment before ${firstTurnEvent ? '<first_turn_of_the_story>' : 'the coming first turn'} breaks the world open.
3. ${firstTurnEvent ? '<story_heading> is an UNWRITTEN FUTURE HORIZON, not material for this sequence. Keep every trigger event, discovery, or chase in <first_turn_of_the_story> completely unplayed and unpredicted across Scenes 1 through N-1; bring only the final closing beat of the last scene causally onto its threshold.' : 'Keep everything from the first turn onward completely unplayed and unpredicted across Scenes 1 through N-1; bring only the final closing beat of the last scene causally onto its threshold.'}
`;
}

/**
 * Sent to the scene planner for one sequence: where the book ends, the next fixed point ahead, and
 * this sequence's own entry and exit. Empty for a story outlined front to back.
 */
export function scenePlannerBookendsBlock(
    story: unknown,
    sequenceNumber: number,
    options: SceneBookendsOptions = {}
): string {
    const bookends = storyBookends(story);
    if (!bookends) return '';
    const { destination, spine } = bookends;
    const unrevealedSecrets = options.unrevealedSecrets || [];
    const castNames = options.castNames || [];
    const scrub = (text: string) => cleanBookendText(text, unrevealedSecrets, castNames);

    const own = spine.find((entry) => entry.number === sequenceNumber);
    const form = formOf(story as object);
    const shape = bookendsShape(form);
    const isPlain = form.craft === 'plain';
    if (!own && sequenceNumber < shape.first) {
        return statusQuoSceneBlock(destination, unrevealedSecrets, castNames, isPlain);
    }
    const isLast = sequenceNumber >= shape.count;
    const beforeMidpoint = !isLast && sequenceNumber <= shape.midpoint;
    const next = beforeMidpoint ? destination.midpoint : destination.closing;
    const nextName = beforeMidpoint ? 'the midpoint' : 'the closing scene';
    const landsOnNext = sequenceNumber === shape.midpoint || isLast;

    const nextEvent = scrub(next.event);
    const nextStakes = scrub(next.stakes);
    const ownOpens = own ? scrub(own.opens) : '';
    const ownCloses = own ? scrub(own.closes) : '';
    const ownStakes = own ? scrub(own.stakes) : '';

    const hasNext = Boolean(nextEvent);
    const hasOwn = Boolean(own && ownOpens && ownCloses);
    if (!hasNext && !hasOwn) return '';

    const headingParts = [
        hasNext
            ? `  <next_fixed_point name="${nextName}">\n    <event>${escapeXml(nextEvent)}</event>\n    <stakes>${escapeXml(nextStakes)}</stakes>\n  </next_fixed_point>`
            : '',
        hasOwn
            ? `  <this_sequence>\n    <opens>${escapeXml(ownOpens)}</opens>\n    <closes>${escapeXml(ownCloses)}</closes>\n    <stakes>${escapeXml(ownStakes)}</stakes>\n  </this_sequence>`
            : ''
    ].filter(Boolean);

    const goalClause = hasNext
        ? `End every scene's <goal> with one clause that names how the scene moves the story toward ${nextName}. `
        : '';
    const stakesClause = isPlain
        ? 'Keep <stakes_shift> in its usual "Start State -> End State" form, and make the End State name what has shifted in understanding, contrast, or situation by the end of the scene.'
        : 'Keep <stakes_shift> in its usual "Start State -> End State" form, and make the End State name what has concretely shifted in risk, leverage, relationship, or commitment by the end of the scene.';
    const stagingRule = landsOnNext && hasNext
        ? `This sequence ends on ${nextName}: its final scene stages that event in full.${
              !isLast
                  ? " Do not stage the book's closing scene in this sequence, and do not have characters predict it."
                  : ''
          }`
        : hasNext
          ? `<story_heading> is a heading, not material. Do not stage ${nextName} in this sequence, do not copy its wording into any scene's <exit_hook>, and do not have characters predict it.`
          : '';

    const proseReconcileClause =
        options.hasPreviousProse && hasOwn
            ? " When <previous_sequence> contains drafted prose that already diverged slightly in location or state from <this_sequence><opens>, open Scene 1 cleanly from <previous_sequence>'s live terminal prose state and bridge naturally into <this_sequence><opens> without teleporting or resetting characters."
            : '';

    const lines = [
        `1. Plan from the exit back to the entry before writing the scenes: fix the final scene's ending event first${hasOwn ? ' (which must land on <this_sequence><closes>)' : ''}, then fix the first scene's opening event${hasOwn ? ' (which must open on <this_sequence><opens>)' : ''}.${proseReconcileClause} Do NOT emit extra wrapper tags outside <scenes>.`,
        `2. Write the scenes inside <scenes> in story order, each one a necessary causal step from the sequence's opening event toward its exit event. A scene that could be removed without making the exit harder to reach does not belong.`,
        `3. ${goalClause}${stakesClause}`,
        stagingRule ? `4. ${stagingRule}` : ''
    ].filter(Boolean);

    return `<story_heading>\n${headingParts.join('\n')}\n</story_heading>\n\nBOOKENDS DIRECTIVE:\n${lines.join('\n')}\n`;
}
