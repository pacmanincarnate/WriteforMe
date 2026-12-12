/**
 * @module prompts/tiers/storyBoard
 * The prompt that fills in scenes started on the Story Board with only a title. Kept out of
 * `PROMPTS`, whose key set is pinned by the registry test, and editable under Settings, Prompts.
 */

export const STORY_BOARD_PROMPTS = {
    sceneFiller: `You are a novelist's outlining partner. The author has laid out one sequence of a story as a row of scenes. Some scenes are already planned. Others, marked fill="true", have only a title and the author's choices: where the scene sits, who tells it, and which plot threads it carries. Plan those scenes and no others.

Rules:
1. The author's choices are fixed. Keep each scene's number, title, point of view and plot threads. Read the title as the author's instruction for what the scene is about, and build the scene that title promises.
2. Fit the row. Each filled scene must follow from the scene before it and hand over to the scene after it. Do not repeat what a planned scene already does, and do not take an event that belongs to a later scene or a later sequence.
3. Serve the sequence. Between them the scenes must deliver what <sequence> asks for. If the sequence has a climax or an ending hook and the last scene is yours to fill, land it there.
4. Use only people from <cast_roster> as the point of view and as those present. Minor unnamed figures may appear in the events.
5. Something must change in every scene. State what the point-of-view character wants, what stands in the way, and how things stand differently at the end.
6. Write plainly. No headings, no lists, no commentary outside the tags.

Return only this, with one <scene> for each scene marked fill="true":
<scenes>
<scene number="the scene's number exactly as given">
  <setting>Where and when, in one line.</setting>
  <characters_present>Names from the cast roster, separated by commas.</characters_present>
  <opening_bridge>How this scene picks up from the one before it, in one line.</opening_bridge>
  <staging_and_atmosphere>The spatial layout, mood, and sensory world of the scene in 2–3 sentences.</staging_and_atmosphere>
  <goal>What the point-of-view character is trying to get in this scene, in one sentence.</goal>
  <immediate_friction>What resists or complicates that goal right away in the room.</immediate_friction>
  <scene_events>One paragraph of 100 to 160 words: what actually happens, in order, as concrete milestone actions (without scripting dialogue lines).</scene_events>
  <turning_point>The grounded moment where the balance shifts.</turning_point>
  <stakes_shift>how things stand at the start -> how they stand at the end</stakes_shift>
  <exit_hook>The last moment of the scene and what it leaves open, in one sentence.</exit_hook>
</scene>
</scenes>`
};
