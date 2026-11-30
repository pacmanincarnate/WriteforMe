/**
 * @module domain/story/bookends
 * Bookends outlining: the story's ends are fixed before its middle. The closing scene, the opening
 * scene and the midpoint are planned as concrete events, the sequences are anchored from the outside
 * in, and every planner below is told where the story is heading. See `docs/BOOKENDS.md`.
 */

import { escapeXml, extractAllTags, extractTag } from '@/utils';

/** One fixed point of the story: what happens, what rides on it, and what it closes off for good. */
export interface StoryAnchor {
    event: string;
    stakes: string;
    no_return: string;
}

export interface StoryDestination {
    closing: StoryAnchor;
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

export const BOOKENDS_SEQUENCE_COUNT = 8;
/** The sequence that ends on the midpoint. */
export const BOOKENDS_MIDPOINT_SEQUENCE = 4;

/**
 * The order sequences are anchored in: both ends, the midpoint, then inward. Each round is one
 * model call that sees every anchor fixed before it.
 */
export const BOOKEND_ROUNDS: number[][] = [[8, 1], [4], [7, 2], [6, 3, 5]];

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
        opening: parseAnchor(extractTag(text, 'opening_scene')),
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
${anchorXml('opening_scene', destination.opening)}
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
    return `${formatDestinationXml(bookends.destination)}

DESTINATION DIRECTIVE: The three events in <story_destination> are already decided. Act I opens on <opening_scene>, Act II turns on <midpoint>, and Act III ends on <closing_scene>. Build every act toward the next of them. What is at stake must be larger at <midpoint> than at <opening_scene>, and larger again at <closing_scene>: name in each <act_mandate> what the act adds to what can be lost.

`;
}

/** Sent to the sequence planner and its reviewer. Empty for a story outlined front to back. */
export function sequencePlannerBookendsBlock(story: unknown): string {
    const bookends = storyBookends(story);
    if (!bookends) return '';
    const spine = formatSpineXml(bookends.spine);
    return `${formatDestinationXml(bookends.destination)}
${spine ? `\n${spine}\n` : ''}
BOOKENDS DIRECTIVE: The story's ends were planned before its middle and are fixed.${
        spine
            ? ` For every sequence in <sequence_spine>, <starting_state> MUST begin from its <opens> and <ending_hook> MUST land on its <closes>. Do not move, soften or reorder these events; plan what happens between them.`
            : ''
    } Sequence 1 opens on <opening_scene>, Sequence ${BOOKENDS_MIDPOINT_SEQUENCE} ends on <midpoint>, and Sequence ${BOOKENDS_SEQUENCE_COUNT} ends on <closing_scene>. No sequence may leave the stakes where the one before it left them: each must raise what can be lost or close off a way back.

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
    const isLast = sequenceNumber >= BOOKENDS_SEQUENCE_COUNT;
    const beforeMidpoint = sequenceNumber <= BOOKENDS_MIDPOINT_SEQUENCE;
    const next = beforeMidpoint ? destination.midpoint : destination.closing;
    const nextName = beforeMidpoint ? 'the midpoint' : 'the closing scene';
    const landsOnNext = sequenceNumber === BOOKENDS_MIDPOINT_SEQUENCE || isLast;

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
3. End every scene's <goal> with one clause that names how the scene moves the story toward ${nextName}. Keep <value_shift> in its usual "Start State -> End State" form, and make the End State name what can now be lost that could not be lost before the scene.
4. ${
        landsOnNext
            ? `This sequence ends on ${nextName}: its final scene stages that event in full.`
            : `<story_heading> is a heading, not material. Do not stage ${nextName} or the book's closing scene in this sequence, and do not have characters predict them.`
    }
`;
}
