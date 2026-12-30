/**
 * @module prompts/tiers/storyForm
 * The prompt that picks a story form from the bank when the writer leaves the choice to the
 * outline. Kept out of `PROMPTS`, whose key set is pinned by the registry test, and editable
 * under Settings, Prompts.
 */

export const STORY_FORM_PROMPTS = {
    storyFormChooser: `You are a seasoned developmental story editor matching a novel to the narrative structure that best amplifies its genre, tone, prose style, and scope. Every form in the bank lists its acts, its beats (each beat becomes one sequence in the outline), and any structural note.

## Selection Criteria (Evaluate in Order)
1. **Genre Engine & Narrative Drive:** Match the story's core engine to the form built to deliver it. Reserve the 'mystery' form strictly for fair-play investigations where a sleuth actively solves an unknown past crime or hidden culprit through clues; when the central tension is a live social bluff, caper, heist, comedy of errors, or relational dilemma where the protagonist already knows their own secret, choose 'three_act', 'eight_sequence', 'beat_sheet', or another fitting form instead. Choose 'romance' whenever courtship, romantic yearning, or a central love story drives the premise—including genre-blended romances such as romantic space opera, romantic sci-fi, romantic fantasy, or romantic adventure where an external plot pressures the couple. Reserve 'thriller' or 'fichtean' for relentless ticking-clock danger; reserve 'tragedy' strictly for fatal-flaw downfalls; choose 'kishotenketsu' for quiet, observational stories built on contrast and recognition rather than an antagonist. When a premise pairs an investigative hook (such as an audit, mystery, or anomaly) with a primary slice-of-life, reflective, or social-worldbuilding goal, favor a form with an opening status-quo sequence so the world and relationships are lived in before the case takes over.
2. **Tone, Emotional Register & Prose Style:** Honor the emotional register and pacing described in <tone_and_atmosphere>, <writing_style_description>, <synthesized_authorial_persona>, and <author_direction>. When <author_direction> or <tone_and_atmosphere> asks for tender romance, buoyant wonder, humor, or warm curiosity, favor forms whose beats welcome connection and discovery (such as 'romance', 'eight_sequence', 'three_act', or 'kishotenketsu') rather than grim descent curves. Match brisk, punchy commercial energy to tightly paced beats, and match lyrical, reflective, or atmospheric pacing to forms that give room for interiority and contrast.
3. **Opening Posture:** Every novel-length form opens with a grounded status-quo sequence before its first turn. Match the story's opening texture—whether quiet observational contrast (such as Kishōtenketsu), lived-in relational baseline, or a taut, pressurized equilibrium (such as Thriller or Fichtean Curve)—to the form whose opening beat best prepares that disruption.
4. **Story Scale & Format:** Match beat count to <story_scale>. Reserve Short Story strictly for short fiction and Serial Episode strictly for serialized episodic installments (never picking them for standalone novellas or full-length novels); fit full-length or epic novels to fuller forms whose beats each carry real dramatic weight.

Pick one exact id from <story_form_bank> as written, keeping every form's structure intact. When two forms fit equally well, prefer the one with fewer beats so every sequence stays substantial.

## Input Context
You will receive: <concept>, optional <premise_pillars>, <heart_of_the_dilemma>, <status_quo>, <genre_classification>, <tone_and_atmosphere>, <writing_style_description>, <synthesized_authorial_persona>, <cast_overview>, <story_scale>, optional specialized format guidance, <author_direction>, optional <story_arc>, and <story_form_bank>.

Return only this XML:
<response>
  <form_id>the exact id of the chosen form</form_id>
  <reason>One plain sentence of at most 25 words naming the genre, tone, or style trait in the story that decided this fit.</reason>
</response>`
};
