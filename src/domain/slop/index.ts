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
    shouldAutoNormalizeSmartQuotes,
    buildStoryGrandfatherSet,
    type EffectiveSlopData
} from './config';
export { normalizeSmartQuotesToAscii } from './slopTextSpans';
export {
    scanTextForSlop,
    formatSlopAuditForPrompt
} from './slopPatternScanner';
export { groupSlopHits, slopFindings, reportOfGroup, type SlopHitGroup } from './slopHitGroups';
export {
    extractCandidatePlaceNames,
    auditEntityNamesAndPlaces,
    applyCascadingNameReplacements
} from './nameAudit';
export {
    isSlopSeverity,
    setSlopCategorySeverity,
    addSlopCategoryItem,
    removeSlopCategoryItem,
    withImportedSlopPack,
    addStoryAllowlistTerm,
    removeStoryAllowlistTerm,
    type SlopAllowlistStory,
    withDefaultSlopLists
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
    auditInterviewQuality,
    buildOverusedWordingBlock,
    detectInterviewEchoesInProse,
    type BuildOverusedWordingOptions,
    type InterviewQualityAudit
} from './overusedWording';
export {
    CUSTOM_SLOP_LIST,
    ownSlopList,
    slopListGroups,
    type SlopListEntry,
    type SlopListGroup
} from './slopListGroups';
