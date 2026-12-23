/**
 * @module domain/lifecycle/scopedRollback
 * Barrel re-exporting exact single-sequence rollback (`rollbackStoryForSequence`) and
 * timeline-truncating rewind (`rollbackStoryFromCoord`).
 */

export { rollbackStoryForSequence } from './rollbackForSequence';
export { rollbackStoryFromCoord, type RollbackFromCoordOptions } from './rollbackFromCoord';
