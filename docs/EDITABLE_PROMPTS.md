# Editable prompts

**Settings, Prompts** holds the instructions of each step, folded in the order a story is made. A search opens the
groups that have what is looked for. Open a prompt to read it, and type in it to change it.

## Names

`src/prompts/promptCatalog.ts` gives each prompt its group, its name and one sentence on what it does. A new prompt
needs an entry there; a unit test names the ones that have none.

- A name is the one the author sees elsewhere: the title of the step on Live Progress (`pipelineStepTitle`), of the
  page (`VIEW_LABELS`) or of the setting (`WRITING_SETTING_TITLES` in `src/config/writingSettings.ts`).
- The sentence has to make sense by itself, because a search can hide the rows around it.
- The key is stored with an author's own text and written into exports, so a key is never renamed.

## Rules

- **What is typed is kept** (`promptDrafts` in the UI store) until it is saved or cancelled, also while other pages
  are open. The row and its group say "Not saved". A reload drops it.
- **A text that would break the app cannot be saved.** Each default shows the model which XML tags or JSON fields to
  write, and the app reads replies by them. While one is missing, the line under the field names it and Save is off.
  Nothing is said while nothing is missing.
- **Edits survive updates.** The author's text is stored apart from the shipped one (browser storage key
  `ellipsisprose_prompt_overrides_v1`), with a fingerprint of the default it replaced. With the local server or the
  desktop app it is saved to disk with the other settings.
- **"New default".** An update changed a default the author has replaced. Theirs stays in use. "Keep mine" stores the
  new fingerprint and takes the mark off.
- **"Not in use".** The new default needs a tag the author's text lacks, so the default is used until theirs is
  repaired or reset. The text is kept.
- **Show changes** compares with the default and shows only the lines that differ (`changedLines` in
  `src/domain/editing/passageDiff.ts`), or the whole default when almost nothing of it is left.
- **Reset to default** asks first. Saving a text identical to the default does the same.
- A saved text is used from the next model call. No reload is needed.
- A group shows one state, the most pressing of its prompts.

## Export and import

**Export** downloads one JSON file (`ellipsisprose-prompts-<date>.json`) holding only the prompts the author has
changed. **Import** reads such a file back, on this machine or another.

- Import merges. A prompt in the file replaces the author's text for the same prompt; prompts the file does not
  mention are left alone. When it would replace a text of theirs, saved or only typed, it names them and asks first.
- A text that lacks a tag this version needs is still imported, marked "Not in use" and counted in the message.
- A prompt this version does not have is skipped and counted in the message.
- The file keeps the fingerprint of the default each text replaced, so "New default" still shows after a move
  to a newer version.

## What is and is not editable

Editable: every system prompt in the tables of `src/prompts/` (`PROMPT_TABLES`) that a step reads, about sixty-five.
The writer of an audio drama is built from the writer's audio rules plus the editable "Audio drama, writing".

Not editable: the per-call user prompts that pipeline code builds (context blocks and output schemas, such as the
concept step's `<output_format_description>`), and shared protocol text that is baked into several prompts at
build time. Rewording a prompt changes only that prompt.

The guard reads only the system prompt. Where the output format is given in the per-call prompt, there is nothing
to drop, and any text can be saved.

## Where the code is

| Part | File |
| --- | --- |
| List, checks, apply, export, import | `src/prompts/overrides.ts` |
| Storage and state | `src/hooks/usePromptOverrides.ts` |
| Names, groups and what each does | `src/prompts/promptCatalog.ts` |
| Settings tab | `src/views/settings/SettingsPromptsTab.tsx`, `PromptEditor.tsx` |
| Applied at startup | `hydrateAllStoresFromStorage` in `src/stores/index.ts` |

`applyPromptOverrides` writes the wording in use into the live registry objects, which pipeline code reads at call
time. With no overrides the registry is byte-identical to the shipped prompts, which a unit test asserts.

## How the shipped prompts are written

- **Markdown for instructions, XML for data.** Prompts use Markdown headings for rules and guidelines, and XML tags only for data the app passes in and replies the app reads back. Adding wrapper tags like `<instructions>` would lock them into `requiredTagsOf()` for user overrides.
- **Affirmative rules first.** Rules state what to do; safety rails (secret leaks, parser formats) pair any "never" with an affirmative alternative.
- **Professional authorial language.** Prompts use clear, nuanced craft language a working author or editor would use—avoiding academic jargon and rigid percentage quotas where natural goals fit better.
- **Frozen contracts.** XML tag names, JSON keys, `UPPER_SNAKE` tokens, bracketed markers, edit-type words, palette names, and `${...}` interpolations are pinned by `tests/unit/prompt-contracts.test.ts`. Review the snapshot diff carefully before updating it with `-u`.

## Not built

- Per-story prompts. Overrides apply to every story.
