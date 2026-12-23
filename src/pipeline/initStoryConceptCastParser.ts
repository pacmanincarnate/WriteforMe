/**
 * @module pipeline/initStoryConceptCastParser
 * Parses Tier 0.1 Conceptual Development output into genre/tone/style/statusQuo,
 * narrator cadence, and starting cast (with fallback entity discovery and sequel merge).
 */

import {
    cleanCharacterNameFromVoiceProfile,
    getDeterministicVoiceSeed,
    isValidVoiceDesignProfile,
    synthesizeVoiceDesignProfile,
    type AudioStoryLike,
    type VoiceCastMember
} from '@/domain/audio';
import { withShortRole } from '@/domain/cast';
import { findSequelLead, mergeReturningCast, validateSequelLead } from '@/domain/series';
import { extractCharacterBrief } from '@/domain/story';
import type { CastMember } from '@/types';
import { decodeXmlEntities, extractAllTags, extractTag, extractTagList, readXmlAttr } from '@/utils';
import type { PipelineRuntimeContext } from './context';

export interface ParsedConceptFoundation {
    genre: string;
    styleDesc: string;
    toneAtmosphere: string;
    statusQuo: string;
    heartOfTheDilemma: string;
    authorialPersona: string;
    genreRules: string;
    strictAntiPatterns: string;
    narratorCadence: string;
    startingCast: Array<CastMember & Record<string, unknown>>;
    parsedCastCount: number;
}

/** Parses Tier 0.1 XML output into foundational story metadata and starting cast. */
export function parseConceptFoundation(args: {
    ctx: PipelineRuntimeContext;
    conceptOutput: string;
    conceptToUse: string;
    seriesReturningCast: Array<Record<string, unknown> & { name: string }>;
    allowPlaceholderFallback?: boolean;
}): ParsedConceptFoundation {
    const {
        ctx,
        conceptOutput,
        conceptToUse,
        seriesReturningCast,
        allowPlaceholderFallback = true
    } = args;
    const genre = extractTag(conceptOutput, 'genre_classification');
    const styleDesc = extractTag(conceptOutput, 'writing_style_description');
    const toneAtmosphere = extractTag(conceptOutput, 'tone_and_atmosphere');
    const statusQuo =
        extractTag(conceptOutput, 'status_quo') || extractTag(conceptOutput, 'world_bible');
    const heartOfTheDilemma = extractTag(conceptOutput, 'heart_of_the_dilemma') || '';
    const authorialPersona = extractTag(conceptOutput, 'synthesized_authorial_persona') || '';
    const genreRules = extractTag(conceptOutput, 'genre_pacing_and_dialogue_rules') || '';
    const strictAntiPatterns = extractTag(conceptOutput, 'strict_anti_patterns') || '';
    const rawNarratorCadence = decodeXmlEntities(
        extractTag(conceptOutput, 'narrator_vocal_cadence') || ''
    ).trim();
    const narratorCadence = isValidVoiceDesignProfile(rawNarratorCadence)
        ? cleanCharacterNameFromVoiceProfile(rawNarratorCadence, ['Narrator'])
        : synthesizeVoiceDesignProfile({ name: 'Narrator' }, 'Narrator', {
              genre,
              tone: toneAtmosphere,
              concept: conceptToUse
          } as AudioStoryLike);

    let startingCast: Array<CastMember & Record<string, unknown>> = [];
    const searchContainers = [
        extractTag(conceptOutput, 'character_briefs'),
        extractTag(conceptOutput, 'starting_cast'),
        extractTag(conceptOutput, 'cast_list'),
        extractTag(conceptOutput, 'characters'),
        extractTag(conceptOutput, 'cast'),
        conceptOutput
    ];
    const candidateItemTags = ['brief', 'character', 'character_brief', 'char'];

    for (const container of searchContainers) {
        if (!container) continue;
        for (const tag of candidateItemTags) {
            const items = extractTagList(container, tag);
            if (items && items.length > 0) {
                startingCast = items.map((b, idx) => {
                    const id =
                        extractTag(b, 'id') ||
                        extractTag(b, 'char_id') ||
                        readXmlAttr(b, 'id') ||
                        `C${idx + 1}`;
                    const rawName =
                        extractTag(b, 'name') ||
                        extractTag(b, 'char_name') ||
                        extractTag(b, 'character_name') ||
                        readXmlAttr(b, 'name');
                    let name = rawName ? decodeXmlEntities(rawName).trim() : '';
                    if (!name) {
                        name = b
                            .replace(/<[^>]+>[\s\S]*?<\/[^>]+>/g, '')
                            .replace(/<\/?[a-zA-Z0-9_]+>/g, '')
                            .trim()
                            .split('\n')[0]
                            .trim();
                    }
                    const decodedName = decodeXmlEntities(name || `Character ${idx + 1}`);
                    const decodedRole = decodeXmlEntities(
                        extractTag(b, 'role') ||
                            extractTag(b, 'brief_role') ||
                            extractTag(b, 'archetype') ||
                            ''
                    );
                    const decodedFlaw = decodeXmlEntities(
                        extractTag(b, 'core_flaw') ||
                            extractTag(b, 'flaw') ||
                            extractTag(b, 'lie_believed') ||
                            ''
                    );
                    const decodedDesire = decodeXmlEntities(
                        extractTag(b, 'core_desire') ||
                            extractTag(b, 'desire') ||
                            extractTag(b, 'goal') ||
                            ''
                    );
                    const rawCadence = decodeXmlEntities(
                        extractTag(b, 'vocal_cadence') ||
                            extractTag(b, 'cadence') ||
                            extractTag(b, 'voice') ||
                            ''
                    );
                    const cleanedCadence = cleanCharacterNameFromVoiceProfile(rawCadence, [
                        decodedName
                    ]);
                    const cornerRole = decodeXmlEntities(
                        extractTag(b, 'corner_role') ||
                            extractTag(b, 'corner') ||
                            (idx === 0
                                ? 'MAIN_CHARACTER'
                                : idx === 1
                                  ? 'THE_CHALLENGER'
                                  : idx === 2
                                    ? 'THE_COMFORTER'
                                    : idx === 3
                                      ? 'THE_WARNING'
                                      : 'SUPPORTING')
                    );
                    const whySense = decodeXmlEntities(
                        extractTag(b, 'why_it_makes_sense') || ''
                    );
                    const whatCosts = decodeXmlEntities(
                        extractTag(b, 'what_it_costs_them') || ''
                    );
                    const wayLiving = decodeXmlEntities(extractTag(b, 'way_of_living') || '');
                    const whyAppealing = decodeXmlEntities(
                        extractTag(b, 'why_it_is_appealing') || ''
                    );
                    const sharedOutlook = decodeXmlEntities(
                        extractTag(b, 'shared_outlook') || ''
                    );
                    const whyTempting = decodeXmlEntities(
                        extractTag(b, 'why_they_are_tempting') || ''
                    );
                    const hiddenTrap = decodeXmlEntities(extractTag(b, 'the_hidden_trap') || '');
                    const howEndedUp = decodeXmlEntities(
                        extractTag(b, 'how_they_ended_up') || ''
                    );
                    const humanSympathy = decodeXmlEntities(
                        extractTag(b, 'human_sympathy') || ''
                    );
                    const wakeUpCall = decodeXmlEntities(
                        extractTag(b, 'the_wake_up_call') || ''
                    );

                    return withShortRole({
                        id,
                        name: decodedName,
                        role: decodedRole,
                        summary: decodeXmlEntities(extractTag(b, 'summary') || ''),
                        core_flaw: decodedFlaw,
                        core_desire: decodedDesire,
                        initial_core_desire: decodedDesire,
                        created_coord: '0.0',
                        vocal_cadence: isValidVoiceDesignProfile(cleanedCadence)
                            ? cleanedCadence
                            : synthesizeVoiceDesignProfile(
                                  {
                                      id,
                                      name: decodedName,
                                      role: decodedRole,
                                      corner_role: cornerRole,
                                      core_flaw: decodedFlaw,
                                      core_desire: decodedDesire
                                  } as VoiceCastMember,
                                  decodedName,
                                  { genre, tone: toneAtmosphere, concept: conceptToUse } as AudioStoryLike
                              ),
                        voice_seed: getDeterministicVoiceSeed({ name: decodedName }, null),
                        corner_role: cornerRole,
                        why_it_makes_sense: whySense,
                        what_it_costs_them: whatCosts,
                        way_of_living: wayLiving,
                        why_it_is_appealing: whyAppealing,
                        shared_outlook: sharedOutlook,
                        why_they_are_tempting: whyTempting,
                        the_hidden_trap: hiddenTrap,
                        how_they_ended_up: howEndedUp,
                        human_sympathy: humanSympathy,
                        the_wake_up_call: wakeUpCall
                    });
                });
                break;
            }
        }
        if (startingCast.length > 0) break;
    }

    if (startingCast.length === 0) {
        const legacyBriefBlocks = extractAllTags(conceptOutput, 'character_briefs');
        if (legacyBriefBlocks.length > 0 && legacyBriefBlocks[0].includes('<char_id>')) {
            startingCast = legacyBriefBlocks.map(extractCharacterBrief) as unknown as Array<
                CastMember & Record<string, unknown>
            >;
        }
    }

    const parsedCastCount = startingCast.length;

    // Never scrape capitalized nouns from prose (which turns genre/place words like "Erotic" or "Rome" into cast).
    // When placeholder fallback is allowed (direct/pure parser callers), pad with clean role labels only.
    if (allowPlaceholderFallback && startingCast.length <= 1) {
        const existingNames = new Set(startingCast.map((c) => c.name.toLowerCase().trim()));
        const fallbackTemplates = [
            {
                role: 'Key Supporting Figure / Foil / Confidante',
                flaw: 'Shields internal vulnerability behind skepticism and emotional reserve.',
                desire: 'Seeks genuine connection and loyalty, but fears being compromised or abandoned.',
                cadence:
                    'A young female voice, mid-twenties, warm and smooth with a slight breathiness. Moderate pace, calm and reassuring delivery. Suitable for guided meditation or audiobook narration.'
            },
            {
                role: 'Antagonist / Pressure Agent / Rival',
                flaw: 'Believes that control, order, or individual victory supersedes all moral compromise.',
                desire: 'Unyielding ambition to enforce their agenda, directly colliding with the protagonist.',
                cadence:
                    'A middle-aged male voice, late forties, deep baritone with a gravelly, hoarse texture. Deliberate pace with pauses, serious and intense delivery. Suitable for dramatic audiobook narration or documentary voice-over.'
            },
            {
                role: 'Mentor / Mirror Character / Unexpected Ally',
                flaw: 'Haunted by a past failure, hesitant to commit fully until forced by crisis.',
                desire: 'Quiet yearning for redemption and passing the torch to a worthy successor.',
                cadence:
                    'An elderly male voice, mid-sixties, low resonant pitch with a raspy, mellow warmth. Slow, unhurried pace, gentle and soothing delivery. Suitable for historical chronicle narration or reflective audio drama.'
            }
        ];

        let templateIdx = 0;
        while (startingCast.length < 3) {
            const newId = `C${startingCast.length + 1}`;
            const tpl = fallbackTemplates[templateIdx % fallbackTemplates.length];
            templateIdx++;
            const charName =
                startingCast.length === 0
                    ? 'Central Protagonist'
                    : startingCast.length === 1
                      ? 'Secondary Foil & Confidante'
                      : 'Primary Antagonist / Rival';
            const synthesized = synthesizeVoiceDesignProfile(
                {
                    id: newId,
                    name: charName,
                    role: tpl.role,
                    core_flaw: tpl.flaw,
                    core_desire: tpl.desire
                } as VoiceCastMember,
                charName,
                { genre, tone: toneAtmosphere, concept: conceptToUse, cast: startingCast } as AudioStoryLike
            );
            startingCast.push({
                id: newId,
                name: charName,
                role: tpl.role,
                core_flaw: tpl.flaw,
                core_desire: tpl.desire,
                initial_core_desire: tpl.desire,
                created_coord: '0.0',
                vocal_cadence: synthesized || tpl.cadence,
                voice_seed: getDeterministicVoiceSeed({ name: charName }, null)
            });
            existingNames.add(charName.toLowerCase());
        }
    }

    const conceptParsedSuccessfully = Boolean(
        genre || styleDesc || statusQuo || startingCast.length > 0
    );
    ctx.logPipelineValidation(
        'Conceptual Development Gate (Tier 0.1)',
        conceptParsedSuccessfully,
        conceptParsedSuccessfully
            ? `Conceptual foundation established: Genre: ${genre || 'General Fiction'}, Starting Cast: ${startingCast.length} characters.`
            : 'Failed to parse conceptual foundation or starting cast from output.',
        null,
        {
            tierName: 'Conceptual Development',
            type: 'structural_gate',
            actionTaken: conceptParsedSuccessfully
                ? 'Proceeding to Tier 0.2 Character Interviews'
                : 'Falling back to legacy defaults'
        }
    );

    if (seriesReturningCast.length > 0) {
        startingCast = mergeReturningCast(startingCast, seriesReturningCast);
        if (!validateSequelLead(startingCast, seriesReturningCast)) {
            ctx.logPipelineValidation(
                'Series Lead Gate (Tier 0.1)',
                false,
                `The lead "${findSequelLead(startingCast)?.name || 'unknown'}" is new to the series. Sequels should be led by a returning character; review the cast.`,
                null,
                { tierName: 'Conceptual Development', type: 'structural_gate', actionTaken: 'Proceeding with the generated cast' }
            );
            ctx.showToast('Series: the new book is led by a character the series has not met before.', 'warning');
        }
    }
    return {
        genre,
        styleDesc,
        toneAtmosphere,
        statusQuo,
        heartOfTheDilemma,
        authorialPersona,
        genreRules,
        strictAntiPatterns,
        narratorCadence,
        startingCast,
        parsedCastCount
    };
}
