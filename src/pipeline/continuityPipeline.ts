/**
 * @module pipeline/continuityPipeline
 * Continuity pipeline barrel: Retroactive State Injection (RSI) & secret clue
 * seeding, upstream entity name repair, Tier 6.4 Scene Archivist, and Tier 0.2
 * Character Profile/Interview orchestration.
 */

export {
    checkAndExecuteRSI,
    retroactivelyInjectClue,
    type RsiSlotResult
} from './continuityRsiAndClues';
export {
    repairBannedEntitiesWithAI,
    type RepairBannedEntitiesParams,
    type RepairBannedEntitiesResult
} from './continuityBannedEntityRepair';
export { runArchivistForScene } from './continuityArchivist';
export { runPostSceneMemoryUpdate } from './postSceneCommit';
export {
    computeSpawnedCharacterVoiceSeed,
    generateCharacterProfile,
    getCharacterDetails,
    type CharacterProfileResult
} from './continuityCharacterSpawn';
