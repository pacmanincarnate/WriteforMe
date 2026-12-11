export {
    AI_SLOP_REGISTRY,
    DEFAULT_SLOP_CONFIG,
    FALLBACK_GROUNDED_NAMES,
    FALLBACK_GROUNDED_PLACES
} from './slopDefaultConfig';
export {
    normalizeSlopConfig,
    validateImportedSlopJson,
    buildEffectiveSlopData,
    exportSlopConfigAsJson,
    buildStoryGrandfatherSet
} from './config';
export {
    scanTextForSlop,
    formatSlopAuditForPrompt
} from './slopPatternScanner';
export {
    extractCandidatePlaceNames,
    auditEntityNamesAndPlaces,
    applyCascadingNameReplacements
} from './nameAudit';
export {
    isSlopSeverity,
    setSlopCategorySeverity,
    addCustomSlopPhrase,
    addSlopCategoryItem,
    removeSlopCategoryItem,
    withImportedSlopPack,
    addStoryAllowlistTerm,
    removeStoryAllowlistTerm,
    type SlopAllowlistStory
} from './configEditing';
export {
    detectDialoguePingPong,
    detectDialogueEchoes,
    dialogueShapeAdvisories,
    isDialogueShapeHit,
    splitDialogueParagraphs,
    type DialogueEcho,
    type DialogueParagraph,
    type PingPongRun
} from './dialogueShape';
export {
    detectRepeatedPhrases,
    phraseHabitsFound,
    phraseHabitsLine,
    recentScenePassages,
    detectOverusedSingleWords,
    type PhrasePassage,
    type RepeatedPhrase,
    type OverusedSingleWord,
    type DetectOverusedSingleWordsOptions
} from './phrases';
export {
    buildOverusedWordingBlock,
    type BuildOverusedWordingOptions
} from './overusedWording';
