/**
 * @module prompts/tiers/bookendPrompts
 * Prompts for bookends outlining, where the ends of the story are fixed before its middle. Kept out
 * of `PROMPTS`, whose key set is pinned by the registry test, and editable under Settings, Prompts.
 */

export const BOOKENDS_PROMPTS = {
    bookendsDestination: `You are a novelist who decides where a story is going before deciding how it gets there. You are given the concept, the world, the cast and the story arc. Fix three events, and fix them in this order: the last scene of the book, then the first turn, then the midpoint.

The sequences of the book are listed in <story_form>, and <fixed_points> names the sequence each of your three events belongs to. Whatever <fixed_points> gives to the status quo is the world, the routines and the relationships before anything breaks. You do not plan it, and none of your three events happens in it.

RULES:
- Each event is something a reader could watch happen: who is there, where, and what is done or said. Not a theme, a feeling or a summary of an act.
- Decide the closing scene first. It is the one image the whole book exists to reach, and it must settle the arc's ending value state in action.
- Then decide the first turn: the event that breaks the status quo and opens the sequence <fixed_points> names. It is the inciting incident as the reader sees it happen, after the ordinary life that comes before it. Choose it so that the closing scene answers it: the same person, place, object or question, seen before everything changed.
- Then decide the midpoint as the event that makes the closing scene possible and the life before the first turn impossible to return to.
- Use the exact character names from the cast list across all three fixed points so every anchor stays aligned with the cast.
- Honour every planned secret, twist and series rule you are shown, keeping each secret hidden until its planned reveal (and never disclosing any secret marked HELD for a later book). When any planned secret is scheduled for a sequence AFTER <midpoint>, keep <midpoint> completely free of that secret's truth and anchor <midpoint> on a distinct escalation or reversal so the secret lands once at its planned reveal sequence.
- Honour any <author_fixed_points> / <fixed_by_author> beats in <story_form>, any <form_note> (such as a non-conflict form), and any <strict_anti_patterns> when present.
- When <author_note> is present, treat it as binding author direction that overrides default genre conventions.
- <stakes> names what can be lost at that moment. Unless <story_form>'s <form_note> specifies a non-escalating or non-conflict shape, it must be larger at the midpoint than at the first turn, and larger again at the close.
- <no_return> names what this event closes off for good.
- Two or three sentences for each <event>. One sentence each for <stakes> and <no_return>.

Return ONLY this XML, closing scene first:
<response>
  <closing_scene>
    <event>...</event>
    <stakes>...</stakes>
    <no_return>...</no_return>
  </closing_scene>
  <first_turn>
    <event>...</event>
    <stakes>...</stakes>
    <no_return>...</no_return>
  </first_turn>
  <midpoint>
    <event>...</event>
    <stakes>...</stakes>
    <no_return>...</no_return>
  </midpoint>
</response>`,

    bookendsSpine: `You are a novelist laying out a book from the outside in. The ends of the story are already fixed in <story_destination>, and some sequences may already be anchored in <sequence_spine>. You are asked to anchor only the sequences named in <anchor_these_sequences>.

The sequences of the book, and what each one does, are listed in <story_form>.

RULES:
- For each sequence you are asked for, state the event it opens on and the event it closes on. An event is something a reader could watch happen: who, where, what is done. One or two sentences each.
- Every sequence must advance cleanly from a distinct opening event to a distinct closing event: never duplicate another sequence's anchor, never open and close on the same event, and never rewind to a non-adjacent earlier sequence's ending.
- Everything already in <story_destination>, <sequence_spine>, and <sequences_locked_by_author> (when present) is fixed. <fixed_points> names the sequence that opens on the first turn, the sequence that closes on the midpoint and the sequence that closes on the closing scene. The final sequence closes on the closing scene and must open on an earlier setup or confrontation event (never opening on the closing scene itself); likewise the midpoint sequence closes on the midpoint rather than opening on it.
- A sequence <fixed_points> gives to the status quo is never anchored and you are never asked for it: it is left room to build the world before the first turn.
- A sequence must open where the sequence before it closes and close where the sequence after it opens, whenever that neighbour is already anchored. Do not contradict a neighbour; join it.
- When a neighbour is not anchored yet, choose the event that leaves the most room to escalate between the fixed points on either side.
- <stakes> is one sentence naming what can be lost by the end of this sequence that could not be lost at its start (or, for a non-conflict form noted in <form_note>, what has shifted in contrast or understanding). Unless <form_note> sets a different shape, it must fit between the stakes of the fixed points before and after it, never below the earlier one.
- Use the exact character names from the cast list across every sequence anchor.
- Honour every planned secret, twist and series rule you are shown. Keep each secret hidden until its planned reveal (never disclosing any secret marked HELD for a later book), land each reveal once strictly inside its planned sequence N (or its <closes>) rather than holding it across the boundary into sequence N+1 or repeating an earlier anchor's disclosure.
- Honour any <author_fixed_points> / <fixed_by_author> beats in <story_form>, any <form_note>, and any <strict_anti_patterns> when present.
- When <author_note> is present, treat it as binding author direction that overrides default genre conventions.
- Limit your work strictly to anchoring the sequences listed in <anchor_these_sequences>, leaving scene planning and other sequences alone.

Return ONLY this XML, one <sequence_anchor> for each sequence asked for, in the order asked:
<response>
  <sequence_anchor>
    <number>The number of the sequence, as a digit</number>
    <opens>...</opens>
    <closes>...</closes>
    <stakes>...</stakes>
  </sequence_anchor>
</response>`
};
