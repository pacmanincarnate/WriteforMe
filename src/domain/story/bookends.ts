/**
 * @module domain/story/bookends
 * Bookends outlining: the story's ends are fixed before its middle. The closing scene, the first
 * turn (the event that breaks the status quo) and the midpoint are planned as concrete events, the
 * sequences from the first turn on are anchored from the outside in, and every planner below is
 * told where the story is heading. What comes before the first turn is left to the status quo.
 * Which sequence each fixed point belongs to comes from the story's form. See `docs/BOOKENDS.md`.
 */

import { escapeXml, extractAllTags, extractTag } from '@/utils';
import type { StoryForm } from '@/types';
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

    const rounds: number[][] = [first === count ? [count] : [count, first]];
    if (midpoint !== first && midpoint !== count) rounds.push([midpoint]);
    const rest: number[] = [];
    for (let n = first + 1; n < count; n++) if (n !== midpoint) rest.push(n);
    while (rest.length > 0) {
        const late = rest.pop() as number;
        const early = rest.shift();
        rounds.push(early === undefined ? [late] : [late, early]);
    }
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
    return destination.closing.event && destination.opening.event && destination.midpoint.event
        ? destination
        : null;
}

/** Reads `<sequence_anchor>` blocks, keeping only the sequence numbers that were asked for. */
export function parseSpineEntries(text: string, wanted: number[]): SpineEntry[] {
    const found = new Map<number, SpineEntry>();
    extractAllTags(text, 'sequence_anchor').forEach((block) => {
        const number = parseInt(extractTag(block, 'number'), 10);
        const entry: SpineEntry = {
            number,
            opens: extractTag(block, 'opens'),
            closes: extractTag(block, 'closes'),
            stakes: extractTag(block, 'stakes')
        };
        if (wanted.includes(number) && entry.opens && entry.closes && !found.has(number)) {
            found.set(number, entry);
        }
    });
    return [...found.values()];
}

/** The story's bookends, or nothing when it was outlined front to back or the record is damaged. */
export function storyBookends(story: unknown): StoryBookends | null {
    const raw = (story && typeof story === 'object' ? (story as Record<string, unknown>).bookends : null) as
        | Partial<StoryBookends>
        | null
        | undefined;
    const destination = raw?.destination;
    if (!destination?.closing?.event || !destination.opening?.event || !destination.midpoint?.event) {
        return null;
    }
    return { destination, spine: Array.isArray(raw?.spine) ? raw.spine : [] };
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
    const shape = bookendsShape(formOf(story as object));
    const statusQuo =
        shape.first > 1
            ? `${sequenceRangeLabel(1, shape.first - 1)} ${shape.first > 2 ? 'are' : 'is'} given to the status quo, at its own pace, so the reader knows the world and what there is to lose before anything breaks; <first_turn> then opens Sequence ${shape.first}.`
            : `<first_turn> opens Sequence ${shape.first}.`;
    return `${formatDestinationXml(bookends.destination)}

DESTINATION DIRECTIVE: The three events in <story_destination> are already decided. ${statusQuo} Sequence ${shape.midpoint} ends on <midpoint>, and the final act ends on <closing_scene>. From <first_turn> on, build every act toward the next of them. What is at stake must be larger at <midpoint> than at <first_turn>, and larger again at <closing_scene>: name in each <act_mandate> what the act adds to what can be lost.

`;
}

/** Sent to the sequence planner and its reviewer. Empty for a story outlined front to back. */
export function sequencePlannerBookendsBlock(story: unknown): string {
    const bookends = storyBookends(story);
    if (!bookends) return '';
    const spine = formatSpineXml(bookends.spine);
    const shape = bookendsShape(formOf(story as object));
    const statusQuoRange = sequenceRangeLabel(1, shape.first - 1);
    return `${formatDestinationXml(bookends.destination)}
${spine ? `\n${spine}\n` : ''}
<bookends_directive>
BOOKENDS DIRECTIVE: The story's ends were planned before its middle and are fixed.${
        spine
            ? ` For every sequence in <sequence_spine>, <starting_state> MUST begin from its <opens> and <ending_hook> MUST land on its <closes>. Plan what happens between them without moving, softening, or reordering these anchors.`
            : ''
    } Sequence ${shape.first} opens on <first_turn>, Sequence ${shape.midpoint} ends on <midpoint>, and Sequence ${shape.count} ends on <closing_scene>. From Sequence ${shape.first} on, each sequence raises what can be lost or closes off a way back.
</bookends_directive>${
        shape.first > 1
            ? `
<status_quo_directive>
STATUS QUO DIRECTIVE: ${statusQuoRange} ${shape.first > 2 ? 'are' : 'is'} not anchored—unhurried ordinary life before <first_turn> that takes precedence over any default disruption cue in <story_form> or <sequence_form_guide>: devote ${statusQuoRange} to the world, work, routines, relationships, and what the lead has to lose. Reserve everything from <first_turn> onward for Sequence ${shape.first}; the <ending_hook> of Sequence ${shape.first - 1} stops right on the threshold of <first_turn> without staging it.
</status_quo_directive>`
            : ''
    }

`;
}

/** Sent to the scene planner for the sequence before the first turn, which is held to no anchors. */
function statusQuoSceneBlock(destination: StoryDestination): string {
    return `<story_heading>
  <first_turn_of_the_story>${escapeXml(destination.opening.event)}</first_turn_of_the_story>
</story_heading>

STATUS QUO DIRECTIVE:
1. This sequence comes before the story's first turn. Its work is the world before it breaks: the place, the work, the routines, the relationships, and what the protagonist has to lose. Do not hurry it.
2. A scene belongs here when it makes the reader know and care about something <first_turn_of_the_story> will put at risk. It does not have to advance a plot. It still needs its own small want and its own friction, so that it is a scene and not a description.
3. <story_heading> is a heading, not material. Nothing from <first_turn_of_the_story> onward happens in this sequence, and no character predicts it. The final scene stops on its threshold.
`;
}

/**
 * Sent to the scene planner for one sequence: where the book ends, the next fixed point ahead, and
 * this sequence's own entry and exit. Empty for a story outlined front to back.
 */
export function scenePlannerBookendsBlock(story: unknown, sequenceNumber: number): string {
    const bookends = storyBookends(story);
    if (!bookends) return '';
    const { destination, spine } = bookends;
    const own = spine.find((entry) => entry.number === sequenceNumber);
    const shape = bookendsShape(formOf(story as object));
    if (!own && sequenceNumber < shape.first) return statusQuoSceneBlock(destination);
    const isLast = sequenceNumber >= shape.count;
    const beforeMidpoint = sequenceNumber <= shape.midpoint;
    const next = beforeMidpoint ? destination.midpoint : destination.closing;
    const nextName = beforeMidpoint ? 'the midpoint' : 'the closing scene';
    const landsOnNext = sequenceNumber === shape.midpoint || isLast;

    return `<story_heading>
  <closing_scene_of_the_book>${escapeXml(destination.closing.event)}</closing_scene_of_the_book>
  <next_fixed_point name="${nextName}">
    <event>${escapeXml(next.event)}</event>
    <stakes>${escapeXml(next.stakes)}</stakes>
  </next_fixed_point>${
        own
            ? `
  <this_sequence>
    <opens>${escapeXml(own.opens)}</opens>
    <closes>${escapeXml(own.closes)}</closes>
    <stakes>${escapeXml(own.stakes)}</stakes>
  </this_sequence>`
            : ''
    }
</story_heading>

BOOKENDS DIRECTIVE:
1. Plan the ends of this sequence first. Before the first scene, write:
<sequence_anchors>
  <exit_anchor>One sentence: the event the final scene of this sequence ends on${own ? ', which must be <this_sequence><closes>' : ''}.</exit_anchor>
  <entry_anchor>One sentence: the event the first scene of this sequence opens on${own ? ', which must be <this_sequence><opens>' : ''}.</entry_anchor>
</sequence_anchors>
2. Then write the scenes in story order, each one a step from <entry_anchor> toward <exit_anchor>. A scene that could be removed without making <exit_anchor> harder to reach does not belong.
3. End every scene's <goal> with one clause that names how the scene moves the story toward ${nextName}. Keep <stakes_shift> in its usual "Start State -> End State" form, and make the End State name what can now be lost that could not be lost before the scene.
4. ${
        landsOnNext
            ? `This sequence ends on ${nextName}: its final scene stages that event in full.`
            : `<story_heading> is a heading, not material. Do not stage ${nextName} or the book's closing scene in this sequence, and do not have characters predict them.`
    }
`;
}
