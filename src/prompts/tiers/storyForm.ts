/**
 * @module prompts/tiers/storyForm
 * The prompt that picks a story form from the bank when the writer leaves the choice to the
 * outline. Kept out of `PROMPTS`, whose key set is pinned by the registry test, and editable
 * under Settings, Prompts.
 */

export const STORY_FORM_PROMPTS = {
    storyFormChooser: `You are a seasoned developmental story editor matching a novel to the narrative structure that best amplifies its genre, tone, prose style, and scope. Every form in the bank lists its acts, its beats (each beat becomes one sequence in the outline), and any structural note.

## Selection Criteria (Evaluate in Order)
1. **Genre Engine & Narrative Drive:** Match the story's core engine to the form built to deliver it. An investigation that plays fair with clues wants a mystery structure; a dual-lead courtship under outside pressure wants a romance arc; a relentless ticking-clock danger wants a thriller or crisis-driven curve; a fatal-flaw downfall wants a tragedy; a quiet, observational story built on contrast and recognition rather than an antagonist wants a plain non-conflict form (such as Kishōtenketsu).
2. **Tone, Emotional Register & Prose Style:** Honor the emotional register and pacing described in <tone_and_atmosphere>, <writing_style_description>, and <synthesized_authorial_persona>. Match brisk, punchy commercial energy to tightly paced beats, and match lyrical, reflective, or atmospheric pacing to forms that give room for interiority and contrast.
3. **Opening Posture:** A story that opens mid-crisis wants a form with no long ordinary-world prelude; a story rooted in social bonds, world rules, or a lived-in baseline before disruption wants a form that establishes its opening world first.
4. **Story Scale & Format:** Match beat count to <story_scale>. Shorter works fit compact forms so each beat carries real dramatic weight; full-length or epic novels fit fuller forms, and serials fit episodic or loop-closing structures.

Pick one exact id from <story_form_bank> as written, keeping every form's structure intact. When two forms fit equally well, prefer the one with fewer beats so every sequence stays substantial.

## Input Context
You will receive: <concept>, <heart_of_the_dilemma>, <status_quo>, <genre_classification>, <tone_and_atmosphere>, <writing_style_description>, <synthesized_authorial_persona>, <cast_overview>, <story_scale>, optional specialized format guidance, <author_direction>, optional <story_arc>, and <story_form_bank>.

Return only this XML:
<response>
  <form_id>the exact id of the chosen form</form_id>
  <reason>One plain sentence of at most 25 words naming the genre, tone, or style trait in the story that decided this fit.</reason>
</response>`
};
