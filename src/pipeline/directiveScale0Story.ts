/**
 * @module pipeline/directiveScale0Story
 * Directive Scale 0 story & cast handlers: MODIFY_STORY_METADATA, ADD_CHARACTER,
 * MODIFY_CHARACTER, DELETE_CHARACTER, and MODIFY_RELATIONSHIP.
 */

import {
    cleanCharacterNameFromVoiceProfile,
    extractPersonalizedReferenceTextFromInterview,
    getDeterministicVoiceSeed,
    isValidVoiceDesignProfile,
    synthesizeVoiceDesignProfile,
    type AudioStoryLike,
    type VoiceCastMember
} from '@/domain/audio';
import { splitCharacterRole, withShortRole } from '@/domain/cast';
import type { CastMember } from '@/types';
import { asArray, asOptionalRecord, asRecord, asString, type PipelineStory } from './context';
import { repairBannedEntitiesWithAI } from './continuityPipeline';
import type {
    DirectiveActionHandlerResult,
    DirectiveActionParams
} from './directiveExecutorTypes';

export async function runScale0StoryAction(
    params: DirectiveActionParams
): Promise<DirectiveActionHandlerResult> {
    const {
        ctx,
        action,
        actionNum,
        totalActions,
        details,
        directiveInput,
        slopConfig,
        logMessage
    } = params;
    let story: PipelineStory = params.currentStory;
    let resultMessage = '';

    if (action.action_type === 'MODIFY_STORY_METADATA') {
        const style = { ...asRecord(story.style) };
        if (details.title !== undefined) story.title = details.title;
        if (details.concept !== undefined) story.concept = details.concept;
        if (details.heart_of_the_dilemma !== undefined) {
            story.heart_of_the_dilemma = details.heart_of_the_dilemma;
        }
        if (details.status_quo !== undefined) story.status_quo = details.status_quo;
        if (details.inciting_incident !== undefined) {
            story.inciting_incident = details.inciting_incident;
        }
        if (details.themes !== undefined) story.themes = details.themes;
        if (details.core_thematic_argument !== undefined) {
            story.core_thematic_argument = details.core_thematic_argument;
        }
        if (details.starting_value_state !== undefined) {
            story.starting_value_state = details.starting_value_state;
        }
        if (details.ending_value_state !== undefined) {
            story.ending_value_state = details.ending_value_state;
        }
        if (details.major_surprises_and_twists !== undefined) {
            story.major_surprises_and_twists =
                details.major_surprises_and_twists;
        }
        if (details.author_note !== undefined) {
            story.author_note = details.author_note;
        }
        if (details.genre !== undefined) style.genre = details.genre;
        if (details.mood !== undefined) style.mood = details.mood;
        if (details.writing_guide !== undefined) {
            style.writing_guide = details.writing_guide;
        }
        if (details.synthesized_authorial_persona !== undefined) {
            story.synthesized_authorial_persona =
                details.synthesized_authorial_persona;
            style.synthesized_authorial_persona =
                details.synthesized_authorial_persona;
        }
        if (details.genre_pacing_and_dialogue_rules !== undefined) {
            story.genre_pacing_and_dialogue_rules =
                details.genre_pacing_and_dialogue_rules;
            style.genre_pacing_and_dialogue_rules =
                details.genre_pacing_and_dialogue_rules;
        }
        if (details.strict_anti_patterns !== undefined) {
            story.strict_anti_patterns = details.strict_anti_patterns;
            style.strict_anti_patterns = details.strict_anti_patterns;
        }
        story.style = style;

        ctx.setStory(story);
        logMessage(
            `[Action ${actionNum}/${totalActions}] Success: Surgically modified story metadata.`,
            'success'
        );
    } else if (action.action_type === 'ADD_CHARACTER') {
        let charNameToAdd = asString(details.name) || 'Unnamed Character';
        const auditedDetails: Record<string, unknown> = { ...details };
        if (
            slopConfig?.enableSlopAudit !== false &&
            slopConfig?.enableUpstreamNameAudit !== false &&
            typeof ctx.auditEntityNamesAndPlaces === 'function' &&
            charNameToAdd !== 'Unnamed Character'
        ) {
            try {
                const directiveConceptStory: PipelineStory = {
                    ...story,
                    concept: `${asString(story.concept)}\n${directiveInput}`
                };
                const dirAudit = ctx.auditEntityNamesAndPlaces({
                    characters: [
                        {
                            name: charNameToAdd,
                            role: asString(details.role) || 'Minor Character'
                        }
                    ],
                    existingCast: asArray<CastMember>(story.cast),
                    slopConfig,
                    story: directiveConceptStory
                });
                if (!dirAudit.valid && dirAudit.violations.length > 0) {
                    const { renameMap } = await repairBannedEntitiesWithAI(ctx, {
                        violations: dirAudit.violations,
                        existingNames: asArray<Record<string, unknown>>(
                            story.cast
                        )
                            .map((c) => asString(c.name))
                            .concat([charNameToAdd]),
                        storyContext: asString(story.concept),
                        story: directiveConceptStory
                    });
                    if (renameMap[charNameToAdd]) {
                        charNameToAdd = renameMap[charNameToAdd];
                        Object.keys(auditedDetails).forEach((dk) => {
                            if (
                                typeof auditedDetails[dk] === 'string' &&
                                typeof ctx.applyCascadingNameReplacements === 'function'
                            ) {
                                auditedDetails[dk] = ctx.applyCascadingNameReplacements(
                                    auditedDetails[dk] as string,
                                    renameMap
                                );
                            }
                        });
                        auditedDetails.name = charNameToAdd;
                        logMessage(
                            `[Action ${actionNum}/${totalActions}] Upstream Name Audit renamed ${asString(details.name)} → ${charNameToAdd}.`,
                            'info'
                        );
                    }
                }
            } catch (dirAuditErr) {
                console.warn('[Directive ADD_CHARACTER] Name audit warning:', dirAuditErr);
            }
        }

        const rawAddedCadence = cleanCharacterNameFromVoiceProfile(
            asString(auditedDetails.vocal_cadence),
            [charNameToAdd]
        );
        const newChar: Record<string, unknown> = {
            id: `C_dyn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: charNameToAdd,
            ...splitCharacterRole(
                asString(auditedDetails.role) || 'Minor Character',
                auditedDetails.corner_role
            ),
            ...(auditedDetails.corner_role
                ? { corner_role: auditedDetails.corner_role }
                : {}),
            core_flaw: asString(auditedDetails.core_flaw) || 'Unspecified flaw',
            core_desire: asString(auditedDetails.core_desire) || 'Unspecified desire',
            initial_core_desire: asString(auditedDetails.core_desire) || 'Unspecified desire',
            created_coord: '0.0',
            vocal_cadence: isValidVoiceDesignProfile(rawAddedCadence)
                ? rawAddedCadence
                : synthesizeVoiceDesignProfile(
                      auditedDetails as VoiceCastMember,
                      charNameToAdd,
                      story as AudioStoryLike
                  ),
            ...(auditedDetails.deep_profile
                ? { details: { deep_profile: auditedDetails.deep_profile } }
                : {})
        };
        [
            'why_it_makes_sense',
            'what_it_costs_them',
            'way_of_living',
            'why_it_is_appealing',
            'shared_outlook',
            'the_hidden_trap',
            'how_they_ended_up',
            'human_sympathy',
            'the_wake_up_call'
        ].forEach((field) => {
            if (auditedDetails[field]) newChar[field] = auditedDetails[field];
        });
        newChar.voice_seed = getDeterministicVoiceSeed(
            newChar as VoiceCastMember,
            story as AudioStoryLike
        );
        const newCharDetails = asOptionalRecord(newChar.details);
        if (newCharDetails?.deep_profile && !newChar.reference_text) {
            const extractedRef = extractPersonalizedReferenceTextFromInterview(
                asString(newCharDetails.deep_profile)
            );
            if (extractedRef) newChar.reference_text = extractedRef;
        }
        story.cast = [
            ...asArray<Record<string, unknown>>(story.cast),
            newChar
        ];
        ctx.setStory(story);
        logMessage(
            `[Action ${actionNum}/${totalActions}] Success: Added new character ${asString(newChar.name)}.`,
            'success'
        );
    } else if (action.action_type === 'MODIFY_CHARACTER') {
        const castList = [...asArray<Record<string, unknown>>(story.cast)];
        let charIdx = castList.findIndex(
            (c) => c.id === action.target_character_id
        );
        if (charIdx === -1 && details.name) {
            const targetLower = asString(details.name).toLowerCase();
            charIdx = castList.findIndex(
                (c) => asString(c.name).toLowerCase() === targetLower
            );
        }

        if (charIdx > -1) {
            const charRec: Record<string, unknown> = {
                ...castList[charIdx],
                details: { ...asRecord(castList[charIdx].details) }
            };
            const charDetails = asRecord(charRec.details);
            if (details.name) charRec.name = details.name;
            if (details.role) Object.assign(charRec, withShortRole({ ...charRec, role: details.role }));
            if (details.corner_role) charRec.corner_role = details.corner_role;
            [
                'why_it_makes_sense',
                'what_it_costs_them',
                'way_of_living',
                'why_it_is_appealing',
                'shared_outlook',
                'the_hidden_trap',
                'how_they_ended_up',
                'human_sympathy',
                'the_wake_up_call'
            ].forEach((field) => {
                if (details[field] !== undefined) charRec[field] = details[field];
            });
            if (details.core_flaw !== undefined) {
                charRec.core_flaw = details.core_flaw;
            }
            if (details.core_desire !== undefined) {
                charRec.core_desire = details.core_desire;
                if (!story.prose || Object.keys(asRecord(story.prose)).length === 0) {
                    charRec.initial_core_desire = details.core_desire;
                }
            }
            if (details.deep_profile !== undefined) {
                charDetails.deep_profile = details.deep_profile;
                charRec.details = charDetails;
            }
            if (details.aliases !== undefined) {
                charRec.aliases = Array.isArray(details.aliases)
                    ? details.aliases
                    : String(details.aliases)
                          .split(/[,;\n]+/)
                          .map((s) => s.trim())
                          .filter(Boolean);
            }
            const charName = asString(charRec.name);
            if (details.vocal_cadence) {
                const cleanedModCadence = cleanCharacterNameFromVoiceProfile(
                    asString(details.vocal_cadence),
                    [charName]
                );
                charRec.vocal_cadence = isValidVoiceDesignProfile(cleanedModCadence)
                    ? cleanedModCadence
                    : synthesizeVoiceDesignProfile(
                          {
                              ...charRec,
                              vocal_cadence: cleanedModCadence
                          } as VoiceCastMember,
                          charName,
                          story as AudioStoryLike
                      );
            }
            if (!charRec.voice_seed) {
                charRec.voice_seed = getDeterministicVoiceSeed(
                    charRec as VoiceCastMember,
                    story as AudioStoryLike
                );
            }
            const userEditedMap = asRecord(story.user_edited);
            if (
                details.deep_profile !== undefined &&
                !charRec.user_edited_reference_text &&
                !userEditedMap[`cast.${charName}.reference_text`]
            ) {
                const extractedModRef = extractPersonalizedReferenceTextFromInterview(
                    asString(details.deep_profile)
                );
                if (extractedModRef) charRec.reference_text = extractedModRef;
            }

            castList[charIdx] = charRec;
            story = { ...story, cast: castList };
            ctx.setStory(story);
            logMessage(
                `[Action ${actionNum}/${totalActions}] Success: Surgically modified character ${charName}.`,
                'success'
            );
        } else {
            throw new Error(
                `Character ${action.target_character_id || asString(details.name)} not found.`
            );
        }
    } else if (action.action_type === 'DELETE_CHARACTER') {
        const castList = [...asArray<Record<string, unknown>>(story.cast)];
        let charIdx = castList.findIndex(
            (c) => c.id === action.target_character_id
        );
        if (charIdx === -1 && details.name) {
            const targetLower = asString(details.name).toLowerCase();
            charIdx = castList.findIndex(
                (c) => asString(c.name).toLowerCase() === targetLower
            );
        }

        if (charIdx > -1) {
            const deletedName = asString(castList[charIdx].name);
            castList.splice(charIdx, 1);
            story = { ...story, cast: castList };
            ctx.setStory(story);
            logMessage(
                `[Action ${actionNum}/${totalActions}] Success: Deleted character ${deletedName}.`,
                'success'
            );
        } else {
            throw new Error(
                `Character ${action.target_character_id || asString(details.name)} not found to delete.`
            );
        }
    } else if (action.action_type === 'MODIFY_RELATIONSHIP') {
        const names = details.relationship_key
            ? asString(details.relationship_key).split('->')
            : [asString(details.from_name), asString(details.to_name)];
        if (names.length !== 2) throw new Error('relationship_key must use NameA->NameB.');
        const castArr = asArray<CastMember>(story.cast);
        const resolveName = (name: string): string => {
            const character = castArr.find(
                (c) => asString(c.name).toLowerCase() === name.trim().toLowerCase()
            );
            if (!character) {
                throw new Error(
                    `Unknown relationship character: ${name || '(missing name)'}.`
                );
            }
            return character.name;
        };
        const from = resolveName(names[0]);
        const to = resolveName(names[1]);
        const relationships = { ...asRecord(story.relationships) };
        const targetKeyLower = `${from}->${to}`.toLowerCase();
        const key =
            Object.keys(relationships).find(
                (k) =>
                    k
                        .split('->')
                        .map((nm) => nm.trim().toLowerCase())
                        .join('->') === targetKeyLower
            ) || `${from}->${to}`;
        const entry: Record<string, unknown> = {
            current: '',
            hidden_tension: '',
            trust_level: 5,
            ...asRecord(relationships[key])
        };
        ['current', 'hidden_tension'].forEach((field) => {
            if (details[field] !== undefined) entry[field] = details[field];
        });
        const hasNoProse = !story.prose || Object.keys(asRecord(story.prose)).length === 0;
        if (hasNoProse) {
            if (details.current !== undefined) entry.initial_feeling = details.current;
            if (details.hidden_tension !== undefined) entry.initial_hidden_tension = details.hidden_tension;
        }
        if (details.trust_level !== undefined && details.trust_level !== '') {
            const trust = Number(details.trust_level);
            if (!Number.isFinite(trust) || trust < 1 || trust > 10) {
                throw new Error('trust_level must be between 1 and 10.');
            }
            entry.trust_level = trust;
            if (hasNoProse) entry.initial_trust_level = trust;
        }
        entry.history = [
            ...asArray(entry.history),
            {
                chapter: 'Directive',
                change: asString(details.current) || `Updated relationship ${from}->${to}.`
            }
        ];
        relationships[key] = entry;
        story = { ...story, relationships };
        resultMessage = `Updated relationship ${from}->${to}.`;
        ctx.setStory(story);
        logMessage(
            `[Action ${actionNum}/${totalActions}] Success: ${resultMessage}`,
            'success'
        );
    } else {
        return { handled: false, story };
    }

    return { handled: true, story, resultMessage };
}
