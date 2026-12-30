# Secret keeping

A secret in the Secret Vault has a truth and a planned reveal. Until the reveal, neither the Writer's prompt nor
the scene it writes should give the truth away. Two checks enforce that.

## 1. The scrub (code, no model call)

Before the reveal, the truth is taken out of the text the Writer is shown: the act mandate, each character's
interview and profile, the character state lines, and the previous scene's tail across a point-of-view change.

The scrub used to replace only the exact truth string. The same secret in another word order ("the ledger was
forged by Mara" for "Mara forged the ledger") went through. A unit test confirmed it before the fix.

It now also replaces any sentence that carries most of the truth's telling words:

- Telling words are the truth's words of four letters or more, minus filler words and cast names, with hyphenated
  compounds split and endings trimmed so "forged"/"forging" and "entries"/"entry" match.
- A sentence is replaced when it carries enough of the truth's telling words, or enough of the lead clause of a
  sentence before `;` or `—` (trailing prop lists after `—` are excluded so ordinary setting details stay intact).
- The rest of the field is kept. Character `summary`, `core_desire`, `core_flaw`, `deep_profile`, `history`,
  `appearance`, and `sheet` are all scrubbed, and **Characters write their own lines** filters generated lines
  with `textTellsSecret` before passing them to the Writer.

Code: `src/domain/continuity/secretScrub.ts`, `src/pipeline/proseCastSanitization.ts`,
`src/pipeline/characterLinesPipeline.ts`.

`tests/unit/secret-privacy.test.ts` holds the sentinel tests. A made-up word is planted in a truth, the prompts are
built before the reveal, and the word must not appear in any of them. It must appear once the secret is revealed or
the story reaches the reveal sequence. Add a case there whenever a new prompt block shows cast or plot text to the
Writer.

## 2. The leak judge & per-paragraph redaction

Word matching cannot see a secret told in entirely different words. Before the Style & Sensory Polish pass, the
review model checks unrevealed truths (with `cover_story.public_belief`, active `<planned_clues>`, and `<scene_pov>`
context) and classifies any candidate hit as `spoiler`, `near_spoiler`, or `clue_or_prop`:

- Quotes not found in the scene and `clue_or_prop` hits are dropped immediately.
- Candidate `spoiler` / `near_spoiler` paragraphs are checked by a **blind-reader pass** (`secretBlindCheck`) that
  never sees `<truth>`. If an unprimed reader sees no confirmed secret (`NONE`), the hit is dropped as a hindsight
  false positive.
- In `fix` mode, only the offending paragraph(s) are sent to `secretRedaction`. Each paragraph rewrite is accepted
  independently (keeping partial fixes), checked against a per-paragraph change cap and quote removal, and
  re-verified once with the blind reader (with one retry on failure).
- It fails open: any unfixed paragraph stays untouched, its structured warning is stored on `prose[key].secret_leaks`,
  and a warning toast names the secret and links to the Writer, where `SecretLeakBanner` offers **Rewrite passage**,
  **Keep as intended**, and **Reveal it in this sequence**.
- No call is made when the story has no unrevealed secret at that point (including series secrets checked via
  `isHiddenThisBook` and `getRevealSeq`).

Set it to Off or Flag (leaks are logged and flagged in the scene, not rewritten) under **Settings, Writing, Secrets
told too early**. The prompts (**Secret leak judge**, **Secret blind check**, **Secret redaction**) are editable under
Settings, Prompts.

Code: `src/pipeline/secretLeak.ts`, `src/domain/story/secretLeakRecords.ts`, `src/views/writer/SecretLeakBanner.tsx`,
called from `runProseQualityPasses` before Style & Sensory Polish.

## Limits

- The scrub can replace a sentence that shares the truth's words without telling it. It errs toward hiding.
- Series secrets with a later reveal book rely on `isHiddenThisBook` alongside vault status and are covered the same way.
- **Sequence Agent blind-until-reveal batching:** When active secrets exist, `planSequenceBatches` splits sequence planning into pre-reveal and reveal batches (`src/domain/story/sequencePromptContext.ts`). Pre-reveal batches receive only `<cover_reality>` and scheduled `<seed_to_plant>` directives (never `<truth>`), and `validateStructuralOutput('Sequence Agent', ...)` runs `textTellsSecret` on every pre-reveal sequence to catch leaks before review.
- **Scene Agent blind-until-reveal briefing & clamping:** `buildSceneSharedContext` (`src/domain/story/scenePromptContext.ts`) gives pre-reveal sequences only `<active_cover_realities>` and `<seeds_due_this_sequence>`, scrubs `<upcoming_sequence_boundary>`, `<previous_sequence>`, `<character_states>`, `<continuity_ledger>`, and `<what_characters_know_and_suspect>`, clamps any pre-reveal `<knowledge_shifts>` below reveal thresholds in `parseSceneBlueprintBlock`, and runs deterministic `textTellsSecret` + reveal-coverage checks in `validateSceneStructuralOutput`.
