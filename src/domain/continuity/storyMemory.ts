/**
 * @module domain/continuity/storyMemory
 * Pure hierarchical "Story So Far" memory engine (Telescoping Pyramid):
 * - Active Sequence: keyed per-scene causal deltas (`story_memory.scenes["seqIdx-sceneIdx"]`)
 * - Current Act (completed sequences): compressed sequence summaries (`story_memory.sequences["seqIdx"]`)
 * - Completed Acts: compressed act summaries (`story_memory.acts["actNum"]`)
 *
 * Deterministically renders `story.story_so_far` in strict chronological order so prompts stay
 * bounded (~450–1,100 words) without losing early setup or accumulating tactical handoff bloat.
 */

export * from './storyMemoryCore';
export * from './storyMemoryMutations';
export * from './storyMemoryCompression';
export * from './storyMemoryRenderer';
