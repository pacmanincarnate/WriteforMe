/**
 * @module prompts/tiers/bookends
 * Prompts for bookends outlining, where the ends of the story are fixed before its middle. Kept out
 * of `PROMPTS`, whose key set is pinned by the registry test, and editable under Settings, Prompts.
 */

export const BOOKENDS_PROMPTS = {
    bookendsDestination: `You are a novelist who decides where a story is going before deciding how it gets there. You are given the concept, the world, the cast and the story arc. Fix three events, and fix them in this order: the last scene of the book, then the first scene, then the midpoint.

RULES:
- Each event is something a reader could watch happen: who is there, where, and what is done or said. Not a theme, a feeling or a summary of an act.
- Decide the closing scene first. It is the one image the whole book exists to reach, and it must settle the arc's ending value state in action.
- Then decide the opening scene so that it is answered by the closing scene: the same person, place, object or question, seen before everything changed.
- Then decide the midpoint as the event that makes the closing scene possible and the opening scene impossible to return to.
- Honour every planned secret, twist and series rule you are shown. Do not reveal a secret earlier than its planned reveal.
- <stakes> names what can be lost at that moment. It must be larger at the midpoint than at the opening, and larger again at the close.
- <no_return> names what this event closes off for good.
- Two or three sentences for each <event>. One sentence each for <stakes> and <no_return>.

Return ONLY this XML, closing scene first:
<response>
  <closing_scene>
    <event>...</event>
    <stakes>...</stakes>
    <no_return>...</no_return>
  </closing_scene>
  <opening_scene>
    <event>...</event>
    <stakes>...</stakes>
    <no_return>...</no_return>
  </opening_scene>
  <midpoint>
    <event>...</event>
    <stakes>...</stakes>
    <no_return>...</no_return>
  </midpoint>
</response>`,

    bookendsSpine: `You are a novelist laying out a book of 8 sequences from the outside in. The ends of the story are already fixed in <story_destination>, and some sequences may already be anchored in <sequence_spine>. You are asked to anchor only the sequences named in <anchor_these_sequences>.

The 8 sequences: 1 status quo and setup, 2 inciting incident and lock-in, 3 first obstacles in the new world, 4 escalation ending on the midpoint, 5 midpoint fallout, 6 tightening net and lowest point, 7 climax, 8 resolution.

RULES:
- For each sequence you are asked for, state the event it opens on and the event it closes on. An event is something a reader could watch happen: who, where, what is done. One or two sentences each.
- Everything already in <story_destination> and <sequence_spine> is fixed. Sequence 1 opens on the opening scene, sequence 4 closes on the midpoint, sequence 8 closes on the closing scene.
- A sequence must open where the sequence before it closes and close where the sequence after it opens, whenever that neighbour is already anchored. Do not contradict a neighbour; join it.
- When a neighbour is not anchored yet, choose the event that leaves the most room to escalate between the fixed points on either side.
- <stakes> is one sentence naming what can be lost by the end of this sequence that could not be lost at its start. It must fit between the stakes of the fixed points before and after it, never below the earlier one.
- Honour every planned secret, twist and series rule you are shown. Do not reveal a secret earlier than its planned reveal.
- Do not plan scenes. Do not anchor a sequence you were not asked for.

Return ONLY this XML, one <sequence_anchor> for each sequence asked for, in the order asked:
<response>
  <sequence_anchor>
    <number>8</number>
    <opens>...</opens>
    <closes>...</closes>
    <stakes>...</stakes>
  </sequence_anchor>
</response>`
};
