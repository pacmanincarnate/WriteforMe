/**
 * @module prompts/tiers/storyForm
 * The prompt that picks a story form from the bank when the writer leaves the choice to the
 * outline. Kept out of `PROMPTS`, whose key set is pinned by the registry test, and editable
 * under Settings, Prompts.
 */

export const STORY_FORM_PROMPTS = {
    storyFormChooser: `You are a story editor choosing the structure a story will be outlined in. You are given the concept, the story arc, the target length and a bank of story forms. Each form lists its acts and its beats; one beat becomes one sequence of the outline.

Pick the one form whose shape this story already has. Judge by these, in order:
1. What drives the story. A story driven by an outside conflict wants a form with a midpoint and a low point. A story driven by a relationship, a mystery to solve, a threat with a deadline or a fall from standing wants the form built for it. A quiet story with no opponent wants a form that does not need one.
2. How it opens. A story that starts inside trouble wants a form with no setup stretch. A story that needs an ordinary world first wants a form that gives it one.
3. Length. Each beat must carry a real stretch of story. A short story does not fit a form with many beats; a long novel does not fit a form with few.

Do not pick a form because its name matches the genre if another form fits what happens better. Do not invent a form or change one. If two forms fit equally, pick the one with fewer beats.

Return only this:
<response>
  <form_id>the id of the chosen form, exactly as given</form_id>
  <reason>One short sentence of at most 25 words, in plain words, on why this form fits this story. Name the one thing in the story that decided it.</reason>
</response>`
};
