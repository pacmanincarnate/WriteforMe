/**
 * @module domain/validation/sceneCompletenessNormalizer
 * Output completeness normalizer for Scene Agent XML tags without fabricating placeholder scenes.
 */

import type { CompletenessReport } from './actCompletenessNormalizer';

/**
 * Heals unclosed XML wrapper tags in truncated Scene Agent output WITHOUT fabricating
 * missing placeholder scenes, so true truncation or omissions are caught by validation.
 */
export function normalizeSceneOutputFormatting(rawOutput: unknown): CompletenessReport {
    if (!rawOutput || typeof rawOutput !== 'string') {
        return { rawOutput: String(rawOutput || ''), repaired: false, repairs: [] };
    }

    let updatedOutput = rawOutput.trim();
    const repairs: string[] = [];

    const healUnclosed = (tag: string, indent = '      ') => {
        const opens = (updatedOutput.match(new RegExp(`<${tag}(?:\\s+[^>]*)?>`, 'gi')) || []).length;
        const closes = (updatedOutput.match(new RegExp(`</${tag}>`, 'gi')) || []).length;
        if (opens > closes) {
            updatedOutput = `${updatedOutput.trim()}\n${indent}</${tag}>`;
            repairs.push(`Healed unclosed <${tag}> tag`);
        }
    };

    healUnclosed('staging_and_atmosphere', '      ');
    healUnclosed('atmospheric_overview', '      ');
    healUnclosed('scene_events', '      ');
    healUnclosed('active_threads', '      ');
    healUnclosed('story_commitments', '      ');
    healUnclosed('relationship_shift', '      ');
    healUnclosed('knowledge_shifts', '      ');
    healUnclosed('target_epistemic_deltas', '      ');
    healUnclosed('scene', '    ');

    if (/<scene(?:\s+[^>]*)?>/i.test(updatedOutput) && !/<scenes(?:\s+[^>]*)?>/i.test(updatedOutput)) {
        updatedOutput = `<scenes>\n${updatedOutput}\n</scenes>`;
        repairs.push('Wrapped scene blocks in <scenes>');
    } else if (/<scenes(?:\s+[^>]*)?>/i.test(updatedOutput) && !/<\/scenes>/i.test(updatedOutput)) {
        updatedOutput = `${updatedOutput.trim()}\n  </scenes>`;
        repairs.push('Added missing </scenes> closing tag');
    }

    if (/<scenes(?:\s+[^>]*)?>/i.test(updatedOutput) && !/<response(?:\s+[^>]*)?>/i.test(updatedOutput)) {
        updatedOutput = `<response>\n${updatedOutput}\n</response>`;
        repairs.push('Wrapped scenes in <response> root tag');
    } else if (/<response(?:\s+[^>]*)?>/i.test(updatedOutput) && !/<\/response>/i.test(updatedOutput)) {
        updatedOutput = `${updatedOutput.trim()}\n</response>`;
        repairs.push('Added missing </response> closing tag');
    }

    return {
        rawOutput: updatedOutput,
        repaired: repairs.length > 0,
        repairs
    };
}
