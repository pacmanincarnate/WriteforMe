/**
 * @module pipeline/continuityPipeline
 * Continuity pipeline barrel: Retroactive State Injection (RSI) & secret clue
 * seeding, upstream entity name repair, post-scene memory update, and Tier 0.2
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
export { runPostSceneMemoryUpdate } from './postSceneCommit';
export {
    computeSpawnedCharacterVoiceSeed,
    generateCharacterProfile,
    getCharacterDetails,
    type CharacterProfileResult
} from './continuityCharacterSpawn';
