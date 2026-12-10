/**
 * @module pipeline/lorePipeline
 * World Bible lore pipeline entry point: Map-Reduce distillation, RAG vector
 * ingestion/rebuild, world-update synchronization, and Tier 6.5 lore extraction.
 */

export { distillLore, type DistillLoreOptions } from './loreDistillation';
export {
    ingestLore,
    ingestLoreBatch,
    type IngestedLoreResult,
    type IngestLoreBatchOptions,
    type LoreRebuildControl
} from './loreIngestion';
export { handleWorldUpdates, rebuildRagIndex, triggerLoreExtraction } from './loreRagRebuild';
