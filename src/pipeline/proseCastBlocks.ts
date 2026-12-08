/**
 * @module pipeline/proseCastBlocks
 * Cast-facing prompt blocks: canonical interview voices, character sheets, and the
 * active-characters profile block.
 */

import {
    getVoiceDescriptionForCharacter,
    type AudioStoryLike,
    type VoiceCastMember
} from '@/domain/audio';
import { normalizeCastBoard, sideLine, sideOfMember } from '@/domain/cast';
import { characterSheetBlock } from '@/domain/imports';
import type {
    CanonicalInterviewsBlockOptions,
    ProseContextCastMember,
    ProseContextStoryInput
} from './proseContextTypes';
/** Renders <active_characters_profiles> from an already-sanitized cast array. */
export function buildActiveCharacterProfilesBlock(
    sanitizedActiveCast: ProseContextCastMember[],
    storyToUse: ProseContextStoryInput,
    castBoard: ReturnType<typeof normalizeCastBoard>
): string {
    return sanitizedActiveCast
        .filter(Boolean)
        .map((ch) => {
            const flaw = ch.core_flaw || ch.details?.history || 'Unspecified flaw';
            const desire = ch.core_desire || 'Unspecified desire';
            const cadence = getVoiceDescriptionForCharacter(
                ch as VoiceCastMember,
                storyToUse as unknown as AudioStoryLike
            );
            const cornerXml = [
                ch.corner_role ? `  <corner_role>${ch.corner_role}</corner_role>` : '',
                ch.why_it_makes_sense
                    ? `  <why_it_makes_sense>${ch.why_it_makes_sense}</why_it_makes_sense>`
                    : '',
                ch.what_it_costs_them
                    ? `  <what_it_costs_them>${ch.what_it_costs_them}</what_it_costs_them>`
                    : '',
                ch.way_of_living ? `  <way_of_living>${ch.way_of_living}</way_of_living>` : '',
                ch.why_it_is_appealing
                    ? `  <why_it_is_appealing>${ch.why_it_is_appealing}</why_it_is_appealing>`
                    : '',
                ch.shared_outlook ? `  <shared_outlook>${ch.shared_outlook}</shared_outlook>` : '',
                ch.why_they_are_tempting
                    ? `  <why_they_are_tempting>${ch.why_they_are_tempting}</why_they_are_tempting>`
                    : '',
                ch.the_hidden_trap ? `  <the_hidden_trap>${ch.the_hidden_trap}</the_hidden_trap>` : '',
                ch.how_they_ended_up
                    ? `  <how_they_ended_up>${ch.how_they_ended_up}</how_they_ended_up>`
                    : '',
                ch.human_sympathy ? `  <human_sympathy>${ch.human_sympathy}</human_sympathy>` : '',
                ch.the_wake_up_call
                    ? `  <the_wake_up_call>${ch.the_wake_up_call}</the_wake_up_call>`
                    : ''
            ]
                .filter(Boolean)
                .join('\n');
            const stands = sideLine(sideOfMember(castBoard, ch));
            const appearance =
                typeof ch.details?.appearance === 'string' ? ch.details.appearance.trim() : '';
            return `<character_profile>
  <name>${ch.name || 'Character'}</name>
  <role>${ch.role || 'Character'}</role>
${stands ? `  <stands_with>${stands}</stands_with>\n` : ''}${appearance ? `  <appearance>${appearance}</appearance>\n` : ''}${cornerXml ? `${cornerXml}\n` : ''}  <psychological_wound>${flaw}</psychological_wound>
  <core_yearning>${desire}</core_yearning>
  <vocal_cadence>${cadence}</vocal_cadence>
</character_profile>`;
        })
        .join('\n');
}

/**
 * Formats `<canonical_character_interview_voice>` (and optional `<character_sheet>` blocks)
 * from an already-sanitized active cast array.
 */
export function buildCanonicalInterviewsBlock(
    sanitizedActiveCast: Array<ProseContextCastMember | null | undefined>,
    options: CanonicalInterviewsBlockOptions = {}
): string {
    const {
        includeSheets = true,
        includeMandate = true,
        includeVocalCadence = false
    } = options;
    const canonicalInterviews = (sanitizedActiveCast || [])
        .filter((ch): ch is ProseContextCastMember => Boolean(ch))
        .map((ch) => {
            const rawInterview =
                ch.details?.deep_profile ||
                ch.deep_profile ||
                ch.details?.personality ||
                '';
            const cadenceLine =
                includeVocalCadence && ch.vocal_cadence
                    ? `\nVocal Cadence: ${ch.vocal_cadence}`
                    : '';
            if ((!rawInterview || rawInterview.length < 20) && !cadenceLine) return '';
            const mandateLine = includeMandate
                ? '[CANONICAL VOICE MANDATE — ADOPT THIS EXACT VOICE, SPEECH RHYTHM, AND PSYCHOLOGICAL DEFENSE STYLE IN PROSE AND DIALOGUE]:\n'
                : '';
            return `<character_canonical_voice name="${ch.name || 'Character'}">
${mandateLine}${rawInterview}${cadenceLine}
</character_canonical_voice>`;
        })
        .filter(Boolean)
        .join('\n\n');
    const sheets = includeSheets
        ? (sanitizedActiveCast || [])
              .filter((ch): ch is ProseContextCastMember => Boolean(ch))
              .map((ch) => characterSheetBlock(ch))
              .filter(Boolean)
              .join('')
        : '';
    return `${sheets}${
        canonicalInterviews
            ? `<canonical_character_interview_voice>
${
    includeMandate
        ? '[CANONICAL VOICE MANDATE: The following excerpts represent each character\'s authentic voice, speech rhythm, emotional defense mechanisms, and vocabulary. In dialogue and POV narration, you MUST honor the vocal cadence, idioms, and emotional defense style established in their own words below.]\n'
        : ''
}${canonicalInterviews}
</canonical_character_interview_voice>\n`
            : ''
    }`;
}
