# Settings

Seven tabs, named in `src/config/settingsTabs.ts`. Name a tab by its label from there, also when another
page points to it. The ids (`pipeline`, `danger`) are stored, so they stay.

| Tab | Holds |
| --- | --- |
| **Models** | The AI service and its key, the model, how long it may think, models of their own for some steps, the search by meaning |
| **Writing** | What is checked, what else is done for a scene, Autopilot, lenses, the slop audit |
| **Prompts** | The text of each step's instructions (`docs/EDITABLE_PROMPTS.md`) |
| **Pictures** | The style of the open story, the author's own styles, the service that draws (`docs/OPENAI_IMAGES.md`, `docs/COMFYUI_LAUNCH.md`) |
| **Audio** | Which voices read, pauses and music, the voices of the open story, where Audio.cpp answers (`docs/AUDIO_SERVER.md`) |
| **Appearance** | Colours, sizes, fonts (`docs/APPEARANCE_SIZE.md`) |
| **Data** | A backup file of the open story, Reset story, Delete all stories |

## Order

What most authors change comes first, and what one in a hundred needs comes last. On Writing that is:

1. The checks, on the Off / Flag / Auto-fix scale (`docs/CHECK_MODES.md`), and the real names for the planner.
2. The steps that cost time and money for better text.
3. Autopilot: where it pauses and what a run may use (`docs/AUTOPILOT_LIMITS.md`).
4. Lenses, with the author's own.
5. The slop audit. Its lists are folded; a search opens the ones that have the word.
6. The Antigravity bridge, for developers.

## Models

- **A key is asked for once**, under the first row that uses its service (`isFirstUse` in `SettingsModelsTab.tsx`,
  `SettingsServiceAccess`). Keys of services that no row uses are folded at the end.
- **Thinking** is one choice for all steps: Off, Short, Medium or Long (`src/config/thinkingLevels.ts`). "By step"
  shows a menu per step. New authors start on Medium; what an author had is kept and shown as the choice it matches.
  Anthropic, OpenRouter and Gemini take three levels, so nothing above Long would think longer there.
- **"Same as AI service"** is a step without a model of its own. Picking a service clears the model, because the id
  means nothing to another service. The text model also writes characters and interviews (role `prose`); the
  checks model reviews, repairs and keeps the memory (role `review`).

- **The search by meaning** cannot compare the vectors of two services, so the facts of the open story are read
  again once the new service accepts its key (`src/hooks/useSearchReindex.ts`).
- "By step" keeps its levels while one level for all steps is tried (`thinkingByStep` in the UI store).

## Pictures

- Gemini and OpenRouter take the key from Models unless one is typed here. OpenAI has none to take.
- "Another model" takes any id the list does not have.
- A style added here is used by the open story. What is typed in the form is kept when the tab is left
  (`imageStyleDraft`), and another style takes its place only after a question.

## Audio

- The voices stand in the order of what they ask for, from the device voice to 28 GB of models. Their names and
  lines are `TTS_PIPELINE_TIERS` in `src/config/audioVoices.ts`.
- From Breeze 2 on (`FIRST_AUDIO_CPP_TIER`) they need Audio.cpp. The row under them says whether it answers and
  who reads if not (`tierThatReads`, the same choice as `src/hooks/ttsTierResolution.ts`). Finding it running
  lifts the fallback of this session, so nothing has to be reloaded.
- The cast of the open story is `castVoices` (`src/domain/audio/castVoices.ts`). A row shows what decides the
  voice (`VoiceDetails`): the description, and for a voice that is made also the sample and the seed. What a
  change does to recorded scenes is in `docs/READER_AUDIO.md`.
- Everything about running Audio.cpp is in the last fold. An empty number is automatic.

## Data

- The backup file holds the story without its pictures and audio. The EPUB from the Overview holds those too, and
  Import on the Bookshelf reads both.
- What a deletion takes with it is said in the question it asks, not on the page.
- With no story begun, only "Delete all stories" is there.

## A row

`SettingRow` in a `SettingGroup` (`src/components/common/SettingRow.tsx`): the name on the left, the
control on the right.

- The help line says what the setting costs or changes, in one or two sentences. Leave it out when the name
  says it all. For a check it says what the chosen state does, and Off has none.
- The help line is read out with a `Switch` or `ChoiceBar` in the row (`useSettingHelp`). Another control
  takes it with `aria-describedby={useSettingHelp()}`.
- A number with bounds is a `NumberField`: what is typed counts once it is within them.
- A menu is a `SettingMenu`, or a `ProviderSelect` for a service, so all of them look and measure the same.
- A choice whose options need a line each is a `ChoiceList`; short ones are a `ChoiceBar`.
- A size is a `SettingSlider`. Its Reset shows once the size has moved.
- A list too long to show folds into `FoldRow`s under a `SearchField`, and ends with `SettingsFileButtons` if it
  can be kept in a file.
- A setting works by itself. If another one decides whether it does anything, the help line says so, as the
  slop audit does when the Reviewer is not on Auto-fix.
- A group has a title only where its rows do not say by themselves what they are about ("Pause" needs
  "Autopilot" over it, "Reviewer" needs nothing).
- What can be lost sits at the far left of the last row, in red, and asks first.

## The slop lists

`slopListGroups` (`src/domain/slop/slopListGroups.ts`) turns the registry into Phrases, Names and places, and
Patterns. The author's own words (`CUSTOM_SLOP_LIST`) stand above them, because they are the one list that
starts empty. In any list the words the author added come first. A rule that counts over many lines
(`density`) has no Auto-fix, because no one sentence can be rewritten to meet it. "Restore the lists"
(`withDefaultSlopLists`) leaves the author's own words, em dashes and every other setting alone.
The `note` of a list is for the model that rewrites a find and is not shown.
