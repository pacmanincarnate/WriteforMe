# Unified Memory, State & Canon Architecture

EllipsisProse stores world state, tracked entities, bi-temporal conditions, pinned commitments, scene handoffs, and canon lore inside a single versioned document on each story: `story.memory: UnifiedStoryMemory` (`version: 1`). It replaces the legacy `story.lore`, `story.pending_lore`, `story.continuity_ledger`, `GraphManager`, Tier 6.4 `continuityArchivist`, Tier 6.5 `triggerLoreExtraction`, hidden `'Lore Merger'` calls, and global un-scoped vector store.

## 1. Data Model (`src/types/memory.ts`)

| Collection | Purpose |
| --- | --- |
| `entities` | Canonical `TrackedEntity` registry keyed by typed ID (`world_main`, `place_*`, `conn_*`, `obj_*`, `group_*`, `char_*`). Supports `aliases`, `parent_place_id` containment trees, `connects_place_ids` edges, `attached_to` current custody links, optional `owner_id` (distinct from current holder), optional non-identifying `qualifiers` (kept out of `canonical_name` and `<story_state>`), and `merged_into_id` redirects. |
| `state_slots` | Non-destructive bi-temporal `TemporalSlotRecord` rows with `valid_from_coord`, `valid_until_coord`, `expires_at_day`, `expires_on_break`, and `quote_evidence`. |
| `active_heads` | O(1) index mapping `${entity_id}::${slot_key}` to the currently open `TemporalSlotRecord.id` (`valid_until_coord === null`). Rebuilt automatically on commit and rollback. |
| `pinned_flags` | Event-locked `PinnedFlagRecord` statements (oaths, deadlines, non-slot physical facts) immune to passive story-clock expiration until explicitly resolved (`resolved_at_coord`). Optional structured `flag_key` (`${entity_id}::${slug}`) enables exact supersession across paraphrased updates. |
| `canon_entries` | Worldbuilding `CanonEntry` records carrying `authority` (`'user_canon'` or `'prose_derived'`), `scope` (`global` \| `regional` \| `local`), `category`, `entity_ids`, structured `primary_entity_id`, closed `facet`, composite `canon_key` (`${primary_entity_id}::${facet}`), `salience`, `valid_from_coord`, `parent_canon_id`, and `status`. Multi-paragraph Status Quo blocks split into unique `"Status Quo — <Heading>"` chunk topics. |
| `scene_handoffs` | Per-scene physical ending snapshots (`SceneHandoffRecord`, up to 5 bullets per scene) carried forward across continuous transitions. |
| `custody_transfers` | Non-destructive bi-temporal `CustodyTransferRecord` spans (`object_id`, `from_holder_id`, `to_holder_id`, `valid_from_coord`, `valid_until_coord`, `quote_evidence`) projecting cached `TrackedEntity.attached_to` heads. |
| `alias_records` | Provenance records (`entity_id`, `alias`, `created_coord`) so scene rollbacks cleanly remove scene-added aliases. |
| `selected_slot_keys` | Optional story-specific active slot keys chosen at Tier 0.1 (`<tracking_slots>`), falling back to genre matching when omitted. |
| `world_clock` | Monotonic `{ story_day, last_coord }` updated from scene transitions by `clockParser.ts`. |

## 2. Genre Registry & Pure Domain Core (`src/config/entityRegistry.ts`, `entitySlotExtensions.ts`, `src/domain/memory/`)

- **`entityRegistry.ts` & `entitySlotExtensions.ts`** define typed `ENTITY_SUBTYPES`, universal + genre-filtered `ENTITY_SLOT_SPECS` covering all 14 `PREMISE_GENRES` (plus nautical/medical sub-genres), `TransitionClockRule` patterns (incl. fortnights, weekdays, meal breaks, and season skips), and `MEMORY_LIMITS`. `object.custody_state` defaults to `'untracked'`.
- **`clockParser.ts`** parses scene transitions, provides `getStoryDayAtCoord` for historical rewrites, and advances `season` via `nextSeasonForDayDelta` on linear jumps `>= 90` days.
- **`entityCollisionGuard.ts`** resolves exact IDs, names, aliases, and `merged_into_id` redirects while capping entity creation per scene (`maxEntityCreationsPerScene = 4`) and repointing `propositions`, `holds_belief_edges`, `second_order_edges`, and `entities` on sequence-boundary merges.
- **`stateStore.ts` & `custodyStore.ts`** handle bi-temporal slot writes (`commitSlotUpdate`), `NORMAL_PRUNE`, read-time TTL expiration (`queryActiveSlotsAt`), bi-temporal object custody transfers (`commitCustodyTransfer`, `queryCustodyHolderAt`, `rebuildAttachedToHeads`) with cycle protection, pinned flag CRUD, and `rebuildActiveHeads`.
- **`chronology.ts`** extracts relative years-ago / calendar-year signals from historical canon, sorts `history` canon chronologically, and flags numeric date contradictions.
- **`canonKeyHelpers.ts`** provides closed `CanonFacet` inference, composite `primary_entity_id::facet` key builders, shared `isStatusQuoTopic`, and `splitStatusQuoChunksWithTopics` for unique `"Status Quo — <Heading>"` chunk topics.
- **`entityLinker.ts`** auto-links canon text against live non-world entity names/aliases (`linkTextToEntityIds`, `relinkWorldOnlyCanonEntries`).
- **`historyCompaction.ts`** provides `cloneUnifiedMemory` (fast structural clone) and threshold-gated `compactMemoryHistory` (`> 400` closed rows, preserving active heads, open flags, `user_canon`, `custody_transfers`, and the last 2 sequences).
- **`settingResolver.ts`**, **`deterministicPull.ts`**, and **`contextBudgeter.ts`** resolve scene cast/settings/ancestors, pull active state and flashback-accurate custody strictly at `targetCoord`, and pack XML output into `<story_state>` and `<relevant_lore>` under `maxPreDraftStateChars` (`3600`) and `maxPreDraftLoreChars` (`4200`).

## 3. Pre-Draft Context Assembly & `<fact_requests>` (`src/pipeline/sceneMemoryAssembly.ts`)

1. **Deterministic pull (Stage 1–2):** continuous handoff bullets, active slots, object custody chains, active pinned flags, and direct setting canon (`maxCanonPerSetting = 6`).
2. **Targeted `<fact_requests>` (Stage 3):** scene blueprints may emit up to 4 short `<fact_requests>`. Each request runs through `resolveFactRequests` using pre-fusion thresholded hybrid canon search with a Safe Miss Guard distinguishing `hit`, `verify_via_tool` (near miss), and `unestablished_safe_to_invent`.
3. **Keyword fallback sweep (Stage 4):** fills remaining budget with high-confidence unmatched canon (`maxFallbackSweepHits = 4`).
4. **Priority budgeting (Stage 5):** emits `<story_state>` and `<relevant_lore>` blocks while keeping prompt cache layout stable.

See [LORE_SEARCH.md](./LORE_SEARCH.md) for hybrid search thresholds, BM25 calibration, and VectorStore v2 details.

## 4. Two-Call Cache-Shared Post-Scene Extractor (`src/pipeline/postSceneExtraction.ts`, `postSceneCommit.ts`)

Post-scene updates run through `runPostSceneMemoryUpdate` using two sequential calls sharing the immutable system prompt `PROMPTS.postSceneMemorySystem` and a byte-identical frozen context prefix ending in `CACHE_POINT` (maximizing KV prefix cache reuse):

1. **`Archivist (1/2)` (`postSceneNarrativeTask`):** extracts `scene_synopsis`, `scene_importance`, `cast_updates` (pre-story backstory only in `append_history`), `new_characters`, `character_state_updates` (`emotional_state`, `unresolved_tension`, `location`, `physical_state`), `relationship_updates`, `epistemic_transitions`, and longform series/serial thread notes.
2. **`Archivist (2/2)` (`postSceneWorldTask`):** extracts `continuity_handoff`, `entity_creations` (capped at 4), `alias_additions`, objective `slot_updates` (including `[only: ...]` subtype constraints printed by `formatActiveRegistryForPrompt`), bi-temporal `custody_transfers`, `pinned_flag_creations`, `resolved_pinned_flag_ids`, and `emergent_canon` (capped at 3, optional `chronology` for `category: "history"`).

Both JSON passes are parsed independently so a failure in one pass never drops the other. `postSceneCommit.ts` + `postSceneReconcile.ts` apply upstream banned-entity name repairs, roll back both `story.memory` (including `custody_transfers` and `alias_records`) and single-scene cast timeline entries via `removeCastTimelineEntriesAtCoord`, use `getStoryDayAtCoord` for historical rewrites, auto-synthesize fallback `story_events` when Call 1 omits them, conservatively reconcile acute injuries from `physical_state` into `injury_severity: 'moderate'` when `healthy`, log structured diagnostics for rejected updates/conflicts, clear `memory_stale` on the scene prose, and trigger threshold-gated `compactMemoryHistory`. Manual Writer prose edits stamp `memory_stale: true`, which marks **Update Memory** as out of date in `WriterSceneActions`.

## 5. Autonomous Canon Conflict Gate (`src/pipeline/postSceneCanonGate.ts`)

Every `emergent_canon` candidate passes through:
1. Secret scrubbing against unrevealed `secret_vault` truths.
2. Exact statement deduplication and near-duplicate cosine check (`>= 0.96`).
3. Ambiguous collision check (`0.80–0.95` cosine, or token Jaccard `>= 0.72` when embeddings are inactive) via `PROMPTS.canonCollisionClassifier` (`DUPLICATE` \| `REFINEMENT` \| `CONTRADICTION`).
4. Authority protection: `user_canon` is never overwritten by `prose_derived` updates; contradictions against `user_canon` are rejected/logged cleanly.
5. Incremental hash-stamped embedding sync via `syncCanonEmbeddings`.

## 6. Atomic Rollback & Legacy Migration

- **Rollback (`src/domain/memory/rollbackEngine.ts`):** `rollbackMemoryForSingleScene` reverts an exact scene coordinate (including `custody_transfers`, `alias_records`, and `castTimeline.removeCastTimelineEntriesAtCoord`); `truncateMemoryFromCoord` truncates `>= targetCoord`; `shiftMemoryCoordsAfterSceneDelete` drops the deleted scene and shifts surviving scenes in the same sequence down by 1 across `story.memory` and `story.epistemic_graph`.
- **Legacy migration (`src/domain/memory/legacyMigration.ts`):** `migrateLegacyStoryToUnifiedMemory` idempotently upgrades older saves on hydration, import, or sequel carry-over:
  - `story.lore` → `user_canon` `CanonEntry` rows
  - `story.continuity_ledger` `Opinion` rows → `epistemic_graph` `HOLDS_OPINION` propositions & belief edges
  - permanent world/place ledger rows → `prose_derived` `CanonEntry` rows
  - remaining ledger rows → typed entities (attaching migrated objects to resolved cast owners via `attached_to`) + `PinnedFlagRecord` rows
  - deletes `story.continuity_ledger` and `story.pending_lore` once migrated.

## 7. Preserved Subsystems

The following systems remain intact alongside `story.memory`:
- Telescoping *Story So Far* (`story.story_memory` + sequence/act compression)
- *Scene Recall* (`EllipsisSceneVectorStore` + `sceneRecall.ts`)
- GESM epistemic graph & `secret_vault`
- Character timelines, digests (`castDigest.ts`), and walk-on gate (`walkOnGate.ts`)
- Book series & serial tracking (`open_threads`, `series`, `serial`)
- All 6 Author's Desk tools (`lookup_world_bible`, `read_earlier_scene`, `lookup_character_dossier`, `search_story_record`, `check_upcoming_scene`, `draw_scene_complication`)
- World Builder (`story.generated_world`, emitting typed `place` trees, `group` entities, and `user_canon` entries)
