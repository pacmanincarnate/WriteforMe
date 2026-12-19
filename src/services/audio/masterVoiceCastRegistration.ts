/**
 * @module services/audio/masterVoiceCastRegistration
 * Non-destructive Audio Drama cast voice registration: ensures Narrator, existing cast,
 * and unlisted script speakers have valid vocal_cadence, voice_seed, and reference_text,
 * merging inside `setStoryFn` without clobbering user edits.
 */

import { isCastFieldLocked } from '@/domain/cast';
import {
    cleanCharacterNameFromVoiceProfile,
    extractPersonalizedReferenceTextFromInterview,
    getDeterministicVoiceSeed,
    getLiveStoryForAudio,
    getVoiceDescriptionForCharacter,
    hasGenderRegisterContradiction,
    isLegacyBoilerplateVoiceProfile,
    isUsableVocalDescription,
    sanitizeVoiceReferenceText,
    synthesizeVoiceDesignProfile,
    type AudioStoryLike,
    type DramaTurnLike,
    type VoiceCastMember
} from '@/domain/audio';
import { resolveCharacter } from '@/domain/story';
import type { CastMember } from '@/types';
interface CastFillPatch {
    vocal_cadence?: string;
    voice_seed?: number;
    reference_text?: string;
    clearReferenceText?: boolean;
}

/**
 * Inspects parsed Audio Drama script chunks and ensures Narrator + existing cast +
 * any unlisted script speakers have valid `vocal_cadence`, `voice_seed`, and `reference_text`,
 * merging non-destructively inside `setStoryFn`.
 */
export function ensureAudioDramaVoicesRegistered<TStory extends AudioStoryLike>(
    parsedChunks: DramaTurnLike[] | null | undefined,
    currentStory: TStory,
    setStoryFn: ((updater: (prev: TStory) => TStory) => void) | null = null
): TStory {
    if (!currentStory || typeof currentStory !== 'object') return currentStory;
    const liveBase = (getLiveStoryForAudio(currentStory) || currentStory) as TStory;
    let didMutate = false;
    const nextStory = { ...liveBase };
    const existingCast: VoiceCastMember[] = Array.isArray(nextStory.cast)
        ? [...(nextStory.cast as VoiceCastMember[])]
        : [];

    let filledNarratorProfile: string | null = null;
    let filledNarratorSeed: number | null = null;
    const charFillsById = new Map<string, CastFillPatch>();
    const charFillsByName = new Map<string, CastFillPatch>();
    const newlyAddedSpeakers: VoiceCastMember[] = [];

    // 1. Ensure Narrator has a valid profile and seed
    const isUserEditedNarrator = Boolean(nextStory.user_edited?.narrator_vocal_cadence);
    const expectedNarratorProfile = getVoiceDescriptionForCharacter('Narrator', nextStory);
    if (
        !nextStory.narrator_vocal_cadence ||
        (!isUserEditedNarrator && !isUsableVocalDescription(nextStory.narrator_vocal_cadence))
    ) {
        nextStory.narrator_vocal_cadence = expectedNarratorProfile;
        filledNarratorProfile = expectedNarratorProfile;
        didMutate = true;
    }
    if (
        typeof nextStory.narrator_voice_seed !== 'number' ||
        !Number.isFinite(nextStory.narrator_voice_seed)
    ) {
        const narSeed = getDeterministicVoiceSeed('Narrator', nextStory);
        nextStory.narrator_voice_seed = narSeed;
        filledNarratorSeed = narSeed;
        didMutate = true;
    }

    // 2. Ensure existing cast members have a usable vocal_cadence and seed
    for (let i = 0; i < existingCast.length; i++) {
        const c = existingCast[i];
        if (!c || !c.name) continue;
        let charChanged = false;
        const fillPatch: CastFillPatch = {};
        const updatedChar: VoiceCastMember = { ...c };
        const isUserEditedCadence = isCastFieldLocked(nextStory, updatedChar, 'vocal_cadence', i);
        const hasCustomEditedText =
            isUserEditedCadence && Boolean(String(updatedChar.vocal_cadence || '').trim());
        if (
            !hasCustomEditedText &&
            (!isUsableVocalDescription(updatedChar.vocal_cadence) ||
                isLegacyBoilerplateVoiceProfile(updatedChar.vocal_cadence) ||
                hasGenderRegisterContradiction(updatedChar.vocal_cadence))
        ) {
            updatedChar.vocal_cadence = getVoiceDescriptionForCharacter(updatedChar, nextStory);
            fillPatch.vocal_cadence = updatedChar.vocal_cadence;
            charChanged = true;
        } else {
            const cleaned = cleanCharacterNameFromVoiceProfile(updatedChar.vocal_cadence, [
                updatedChar.name
            ]);
            if (cleaned && cleaned !== updatedChar.vocal_cadence) {
                updatedChar.vocal_cadence = cleaned;
                fillPatch.vocal_cadence = cleaned;
                charChanged = true;
            }
        }
        if (typeof updatedChar.voice_seed !== 'number' || !Number.isFinite(updatedChar.voice_seed)) {
            updatedChar.voice_seed = getDeterministicVoiceSeed(updatedChar, nextStory);
            fillPatch.voice_seed = updatedChar.voice_seed;
            charChanged = true;
        }
        const isUserEditedRefText = isCastFieldLocked(nextStory, updatedChar, 'reference_text', i);
        if (!isUserEditedRefText) {
            const interviewSrc = updatedChar.details?.deep_profile || '';
            const derivedRef = extractPersonalizedReferenceTextFromInterview(interviewSrc, {
                characterName: updatedChar.name
            });
            if (derivedRef) {
                if (updatedChar.reference_text !== derivedRef) {
                    updatedChar.reference_text = derivedRef;
                    fillPatch.reference_text = derivedRef;
                    charChanged = true;
                }
            } else if (updatedChar.reference_text) {
                delete updatedChar.reference_text;
                fillPatch.clearReferenceText = true;
                charChanged = true;
            }
        } else if (updatedChar.reference_text) {
            const sanitizedRef = sanitizeVoiceReferenceText(updatedChar.reference_text);
            if (sanitizedRef && sanitizedRef !== updatedChar.reference_text) {
                updatedChar.reference_text = sanitizedRef;
                fillPatch.reference_text = sanitizedRef;
                charChanged = true;
            }
        }
        if (charChanged) {
            existingCast[i] = updatedChar;
            if (c.id) charFillsById.set(c.id, fillPatch);
            charFillsByName.set(String(c.name).trim().toLowerCase(), fillPatch);
            didMutate = true;
        }
    }

    // 3. Discover any unlisted speaking characters in parsedChunks and auto-create voice profiles
    if (Array.isArray(parsedChunks) && parsedChunks.length > 0) {
        const speakerStats = new Map<string, { emotions: string[]; lines: string[] }>();
        parsedChunks.forEach((ch) => {
            const spk = String(ch?.speaker || '').trim();
            if (!spk || spk.toLowerCase() === 'narrator') return;
            let entry = speakerStats.get(spk);
            if (!entry) {
                entry = { emotions: [], lines: [] };
                speakerStats.set(spk, entry);
            }
            if (typeof ch.emotion === 'string' && ch.emotion) entry.emotions.push(ch.emotion);
            if (ch.spokenText || ch.text) {
                entry.lines.push(String(ch.spokenText || ch.text));
            }
        });

        speakerStats.forEach((stats, spkName) => {
            let matched = resolveCharacter(
                spkName,
                existingCast as unknown as CastMember[]
            ) as VoiceCastMember | null;
            if (!matched) {
                matched =
                    existingCast.find(
                        (c) =>
                            c &&
                            c.name &&
                            (c.name.toLowerCase() === spkName.toLowerCase() ||
                                c.name.toLowerCase().startsWith(spkName.toLowerCase() + ' ') ||
                                spkName.toLowerCase().startsWith(c.name.toLowerCase() + ' '))
                    ) || null;
            }
            if (!matched) {
                const syntheticContextObj: VoiceCastMember = {
                    name: spkName,
                    role: 'Supporting Cast (Audio Drama)',
                    sceneEmotions: stats.emotions.join(', '),
                    sceneDialogueSample: stats.lines.slice(0, 3).join(' ')
                };
                const autoProfile = synthesizeVoiceDesignProfile(
                    syntheticContextObj,
                    spkName,
                    nextStory
                );
                const autoSeed = getDeterministicVoiceSeed({ name: spkName }, nextStory);
                const newCastMember: VoiceCastMember = {
                    id: `char_auto_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
                    name: spkName,
                    role: 'Supporting',
                    core_flaw: 'Caught in the unfolding dramatic tension of the scene.',
                    core_desire: 'Seeking resolution within the current conflict.',
                    vocal_cadence: autoProfile,
                    voice_seed: autoSeed,
                    details: {
                        history:
                            'Automatically profiled from scene dialogue for Audio Drama performance.',
                        goals: 'Active participant in the scene.',
                        story_events:
                            stats.emotions.length > 0
                                ? `Vocal delivery notes: ${stats.emotions.slice(0, 4).join(', ')}`
                                : 'Speaking role in Audio Drama.'
                    }
                };
                existingCast.push(newCastMember);
                newlyAddedSpeakers.push(newCastMember);
                didMutate = true;
                console.log(
                    `[Audio Drama Voice Cast] Auto-created 7-dimension voice profile for unlisted speaker "${spkName}" (Seed #${autoSeed}):`,
                    autoProfile
                );
            }
        });
    }

    if (didMutate) {
        nextStory.cast = existingCast as TStory['cast'];
        if (typeof setStoryFn === 'function') {
            setStoryFn((prev) => {
                if (!prev || typeof prev !== 'object') return nextStory;
                const prevEditedNarrator = Boolean(prev.user_edited?.narrator_vocal_cadence);
                const out = { ...prev };
                let prevChanged = false;

                if (
                    filledNarratorProfile &&
                    (!prev.narrator_vocal_cadence ||
                        (!prevEditedNarrator &&
                            !isUsableVocalDescription(prev.narrator_vocal_cadence)))
                ) {
                    out.narrator_vocal_cadence = filledNarratorProfile;
                    prevChanged = true;
                }
                if (
                    filledNarratorSeed !== null &&
                    (typeof prev.narrator_voice_seed !== 'number' ||
                        !Number.isFinite(prev.narrator_voice_seed))
                ) {
                    out.narrator_voice_seed = filledNarratorSeed;
                    prevChanged = true;
                }

                const prevCast: VoiceCastMember[] = Array.isArray(prev.cast)
                    ? [...(prev.cast as VoiceCastMember[])]
                    : [];
                const mergedCast = prevCast.map((pc, pIdx) => {
                    if (!pc || !pc.name) return pc;
                    const fill =
                        (pc.id ? charFillsById.get(pc.id) : undefined) ||
                        charFillsByName.get(String(pc.name).trim().toLowerCase());
                    if (!fill) return pc;
                    const mc = { ...pc };
                    let mcChanged = false;
                    const pEditedCad = isCastFieldLocked(prev, pc, 'vocal_cadence', pIdx);
                    if (
                        fill.vocal_cadence &&
                        (!mc.vocal_cadence ||
                            (!pEditedCad &&
                                (!isUsableVocalDescription(mc.vocal_cadence) ||
                                    isLegacyBoilerplateVoiceProfile(mc.vocal_cadence))))
                    ) {
                        mc.vocal_cadence = fill.vocal_cadence;
                        mcChanged = true;
                    }
                    if (
                        fill.voice_seed !== undefined &&
                        (typeof mc.voice_seed !== 'number' || !Number.isFinite(mc.voice_seed))
                    ) {
                        mc.voice_seed = fill.voice_seed;
                        mcChanged = true;
                    }
                    const pEditedRef = isCastFieldLocked(prev, pc, 'reference_text', pIdx);
                    if (!pEditedRef) {
                        if (fill.reference_text && !mc.reference_text) {
                            mc.reference_text = fill.reference_text;
                            mcChanged = true;
                        } else if (fill.clearReferenceText && mc.reference_text) {
                            delete mc.reference_text;
                            mcChanged = true;
                        }
                    }
                    if (mcChanged) prevChanged = true;
                    return mcChanged ? mc : pc;
                });

                for (const newSpk of newlyAddedSpeakers) {
                    const newName = String(newSpk.name || '');
                    const alreadyInPrev =
                        resolveCharacter(newName, mergedCast as unknown as CastMember[]) ||
                        mergedCast.find(
                            (c) => c && c.name && c.name.toLowerCase() === newName.toLowerCase()
                        );
                    if (!alreadyInPrev) {
                        mergedCast.push(newSpk);
                        prevChanged = true;
                    }
                }

                if (!prevChanged) return prev;
                out.cast = mergedCast as TStory['cast'];
                return out;
            });
        }
    }
    return nextStory;
}
