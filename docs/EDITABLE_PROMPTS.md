# Editable prompts

**Settings, Prompts** lists the core system prompts, one per agent, grouped by stage: concept and cast, story
structure, writing and revision, continuity and lore, the Editorial Desk, and book series. Open one to reword it.

## Rules

- **A save that would break the app is refused.** Each default shows the model which XML tags or JSON fields to
  write, and the app reads replies by them. A wording that drops one is not saved, and the message names what is
  missing. The tags and fields to keep are listed under the edit box. An empty prompt is refused too.
- **Edits survive updates.** Your wording is stored apart from the shipped one (browser storage key
  `ellipsisprose_prompt_overrides_v1`), with a fingerprint of the default it replaced. With the local server or the
  desktop app it is saved to disk with the other settings.
- **"New default" flag.** When an update changes a default you have reworded, yours stays in use and the prompt is
  flagged, with **Show default** to compare.
- **"Not in use" flag.** If an update's new default needs a tag your wording lacks, the default is used until you
  fix or reset yours. Your text is kept.
- **Reset to default** removes your wording. Saving text identical to the default does the same.
- A saved wording is used from the next model call. No reload is needed.

## Export and import

**Export** downloads one JSON file (`ellipsisprose-prompts-<date>.json`) holding only the prompts you have
reworded. **Import** reads such a file back, on this machine or another.

- Import merges. A prompt in the file replaces your saved wording of the same prompt; prompts the file does not
  mention are left alone. When the file would replace a prompt you have edited, it names them and asks first.
- A wording that lacks a tag this version needs is still imported and flagged "Not in use", the same as after an
  update. Nothing in the file is thrown away for that reason.
- A prompt name this version does not have is skipped and counted in the message.
- The file keeps the fingerprint of the default each wording replaced, so "New default" still shows after a move
  to a newer version.

## What is and is not editable

Editable: every system prompt in the registry (`PROMPTS` in `src/prompts/`, `SERIES_PROMPTS` and `SERIAL_PROMPTS`), about sixty.
The Audio Drama Writer is built from the Writer's audio rules plus the editable "Audio drama writing modifier".

Not editable: the per-call user prompts that pipeline code builds (context blocks and output schemas, such as the
concept step's `<output_format_description>`), and shared protocol text that is baked into several prompts at
build time. Rewording a prompt changes only that prompt.

The guard reads only the system prompt. Where the output format is given in the per-call prompt, there is nothing
to drop, and the edit box lists no tags.

## Where the code is

| Part | File |
| --- | --- |
| List, checks, apply, export, import | `src/prompts/overrides.ts` |
| Storage and state | `src/hooks/usePromptOverrides.ts` |
| Settings tab | `src/views/settings/SettingsPromptsTab.tsx` |
| Applied at startup | `hydrateAllStoresFromStorage` in `src/stores/index.ts` |

`applyPromptOverrides` writes the wording in use into the live registry objects, which pipeline code reads at call
time. With no overrides the registry is byte-identical to the shipped prompts, which a unit test asserts.

## How the shipped prompts are written

- **Markdown for instructions, XML for data.** Prompts use Markdown headings for rules and guidelines, and XML tags only for data the app passes in and replies the app reads back. Adding wrapper tags like `<instructions>` would lock them into `requiredTagsOf()` for user overrides.
- **Affirmative rules first.** Rules state what to do; safety rails (secret leaks, parser formats) pair any "never" with an affirmative alternative.
- **Professional authorial language.** Prompts use clear, nuanced craft language a working author or editor would use—avoiding academic jargon and rigid percentage quotas where natural goals fit better.
- **Frozen contracts.** XML tag names, JSON keys, `UPPER_SNAKE` tokens, bracketed markers, edit-type words, palette names, and `${...}` interpolations are pinned by `tests/unit/prompt-contracts.test.ts`. Review the snapshot diff carefully before updating it with `-u`.

## Not built

- A diff view between your wording and a new default.
- Per-story prompts. Overrides apply to every story.
