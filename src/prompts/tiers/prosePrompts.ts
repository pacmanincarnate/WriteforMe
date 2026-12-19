/**
 * @module prompts/tiers/prosePrompts
 */

import { PROSE_AUDIO_DRAMA_PROMPTS } from './proseAudioDramaPrompts';
import { PROSE_REVIEW_POLISH_PROMPTS } from './proseReviewPolishPrompts';
import { PROSE_SURGICAL_PROMPTS } from './proseSurgicalPrompts';

export const PROSE_PROMPTS = {
    ...PROSE_SURGICAL_PROMPTS,
    ...PROSE_REVIEW_POLISH_PROMPTS,
    ...PROSE_AUDIO_DRAMA_PROMPTS
};
