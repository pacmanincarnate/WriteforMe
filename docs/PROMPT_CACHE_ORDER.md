# Prompt order for caching

Every model service and every local model can skip re-reading a prompt, but only for the part at
its start that is the same as the last time. Claude, OpenAI, Gemini and DeepSeek bill that part at
a fraction of the price. KoboldCPP and llama.cpp do not have to read it again, which on a slow
machine is most of the wait. So the rule is: **what changes least goes first.**

## The four tiers

| Tier | Changes | In the scene-writing prompt |
| --- | --- | --- |
| story | only when the story settings change | `<author_voice>`, `<genre_and_pacing>`, `<story_boundaries>`, `<world_primer>` |
| cast | only when the people in the scene change | `<character_sheets>`, `<character_interviews>`, `<scene_cast>` |
| scene | with every scene | `<story_so_far>`, serial/series blocks, `<relevant_lore>`, `<story_state>`, `<earlier_scene_index>`, `<previous_scene_ending>`, `<scene_brief>`, `<story_position>`, `<scene_style>`, `<dialogue_guidance>`, `<overused_wording>`, `<writing_anchor>` |
| call | with every call | `<recent_review_notes>`, `<prior_draft_context>`, `<fresh_rewrite_mandate>`, `<user_directive>` |

The scene-writing prompt was already close to this order. One thing moved: the character voices and
profiles now come **before** the story so far, because consecutive scenes often share a cast while
the story so far changes after every scene.

`cacheOrderProblems()` in `src/domain/prompt/cacheLayout.ts` reads a built prompt and names any
section that sits after a faster-changing one. A unit test runs it on the real prompt, so a later
edit that puts something volatile ahead of something stable fails the test with a sentence saying
which section to move.

## The cache point

The scene-writing prompt marks the end of its scene tier. Everything before the mark is the same,
letter for letter, for every call that writes that scene: the writing agent's later turns (it may
look things up with tools before it commits) and any rewrite after a critique or a directive.

The mark is an invisible character sequence (`CACHE_POINT`). It is taken out of the prompt before
anything is sent or logged, in the two places every prompt passes through
(`pipeline/aiDispatch.ts` and `services/llm/agenticLoop.ts`), and turned into a position.

- **Claude, directly or through OpenRouter**, is told the position, as a cache mark on the opening
  message. Before this change the opening message of the writing agent's conversation had no mark,
  so each of its turns paid full price to re-read the whole scene prompt.
- **OpenAI, Gemini, DeepSeek, nano-GPT, KoboldCPP** cache by matching the start of the prompt by
  themselves. They are not told anything; they benefit from the order alone.

Any other prompt builder can use the same mark: put `CACHE_POINT` where the repeated part ends. Conceptual Development (`CONCEPT_SECTION_TIERS` in `src/domain/prompt/cacheLayout.ts`, sharing one system prompt and frozen story prefix across its three sequential passes plus `<established_story_direction>` from Pass 2 to Pass 3 — see `docs/CONCEPT_DEVELOPMENT.md`), the Story Arc Agent (`ARC_SECTION_TIERS` in `src/domain/prompt/cacheLayout.ts`), the Sequence Agent (`SEQUENCE_SECTION_TIERS` in `src/domain/prompt/cacheLayout.ts` — keeping static `<book_scale>` inside `<overall_story_information>` through `<narrative_threads>` byte-identical across act/sub-act batches, with batch-scoped `<story_scale>` and Bookends blocks after `<narrative_threads>` and `<batch_mission>` / `<review_mission>` strictly after `CACHE_POINT`), and the Scene Agent (`SCENE_SECTION_TIERS` in `src/domain/story/scenePromptContext.ts` — opening with Stage 1 story foundation: `<overall_story_information>`, `<story_boundaries>`, `<genre_classification>`, `<tone_and_atmosphere>`, `<world_primer>`, `<narrative_threads>`, `<scene_styles_catalog>`) all place `CACHE_POINT` at the end of their shared context so consecutive passes, Generators, Reviewers, and Structural Surgical Editors reuse the same cached prefix letter for letter.

## Prompts without a mark

Most prompts are built once per step and carry no mark. For those, the dispatcher
(`pipeline/aiDispatch.ts`) finds the cache point by itself, with `sharedPrefixPoints()` in
`src/domain/prompt/sharedPrefix.ts`. It remembers the last prompt of each step (per story and
model). When the same step runs again within five minutes and its prompt starts with the same
text, the end of that shared start becomes the cache point: written on the second call, read
back from the third on.

- Nothing is marked on a step's first call, so a prompt that is sent once never pays the write
  charge.
- The shared start has to be at least 4,000 characters (about a thousand tokens, Claude's
  smallest cacheable size) and ends at a line break.
- A point that still fits is reused letter for letter, because a provider only reads back a
  start that ends in the same place.
- When the shared start has grown by 4,000 characters or more past that point, a second point
  goes at its new end. The first is read, the second is written for the next call.

## Marked prompts that also share a start

The scene writer and its reviewer mark the end of the scene's own context, which pays off
inside one scene (a second turn, a rewrite). Across scenes that mark never matches: the next
scene's prompt differs before it. But scene after scene those prompts open with the same
voices, profiles and most of the story so far, about two thirds of the prompt. So the shared
points above are added to marked prompts as well, ahead of the builder's mark. Each scene reads
the start it shares with the last one and writes only what is new.

Both the dispatcher and the writing agent's loop (`services/llm/agenticLoop.ts`) do this. The
points travel as `cacheSharedPoints` next to `cacheSplitIndex`; `cacheSegments()` cuts the
prompt at all of them. Claude takes four marks a request: the system prompt has one, the
prompt gets at most three.

The Style & Sensory Polish prompt opened with the act, sequence and scene blueprint, so two
scenes shared nothing. It now opens with the character voices, which are most of it.

This covers a retry that adds a note to the end of the same prompt, a review that runs again
after a fix, and a loop whose prompts open with the same story context. It cannot help a prompt
that opens with text of its own. The Scene Planner was such a prompt (it opened with the
sequence it was planning), so its order changed: story bible, author note, styles, world primer
and cast roster first, then the sequence. Planning the next sequence, or retrying this one, now
shares that start.

The lore steps (distiller, cluster synthesizer) have nothing more to cache: each call shares
only its system prompt, which was already marked.

## What it costs

Claude charges about a quarter more than normal to write a part into its cache, and about a tenth
of normal to read it back, and a cached part is kept for five minutes. So:

- A scene whose writer takes two or more turns, or that is rewritten within five minutes, costs
  less: each re-read of the scene prompt is about 90% cheaper.
- A scene written in one turn and never rewritten costs about a quarter more for the marked part.

The mark is always sent; there is no setting for it. A service that does not take cache marks
never sees it. The Logs page already shows how many tokens of each call were read from cache, which is how to see
whether it pays off for a given story and model.

## Not done

- Other prompts that open with call-specific text (most review and continuity prompts) still
  share only their system prompt between different scenes. Each needs the Scene Planner's
  reorder before the dispatcher can find a shared start.
- No second mark at the end of the story tier of the scene-writing prompt. It would help only
  when the next scene is written within five minutes, and would cost a little on every scene
  otherwise.
- KoboldCPP keeps the work for one prompt at a time, so the saved start is lost as soon as a
  different kind of call (a review, a summary) runs. Adventure solves that by saving the model's
  state to disk between calls; that is not ported here.
- Not measured against a real Claude key yet. The Author's Log shows cache read and cache write
  per call, which is where to check.
