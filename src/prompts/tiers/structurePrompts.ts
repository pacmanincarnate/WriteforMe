/**
 * @module prompts/tiers/structurePrompts
 */

import { STRUCTURE_ACT_SEQUENCE_PROMPTS } from './structureActSequencePrompts';
import { STRUCTURE_ARC_PROMPTS } from './structureArcPrompts';
import { STRUCTURE_SCENE_PROMPTS } from './structureScenePrompts';

export const STRUCTURE_PROMPTS = {
    ...STRUCTURE_ARC_PROMPTS,
    ...STRUCTURE_ACT_SEQUENCE_PROMPTS,
    ...STRUCTURE_SCENE_PROMPTS
};
