/**
 * @module pipeline/arcAndActs
 * Tier 1.1 Story Arc Planner, Tier 2.1/2.2 Act Architect, and Tier 3.1/3.2 8-Sequence Weaver.
 *
 * Thin aggregator: implementations live in the sibling modules below.
 */
export {
    buildStoryArcGeneratorPrompt,
    buildStoryArcReviewerPrompt,
    type StoryArcPromptParams
} from './storyArcPromptsBuilder';
export { generateStoryArc } from './storyArcGenerator';
export { type ParsedActItem, type ParsedActsPayload } from './actsXmlParser';
export { generateActsAndSequences } from './actsAndSequencesGenerator';
export { generateSequences } from './sequenceWeaver';
