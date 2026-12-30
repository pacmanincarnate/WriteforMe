/**
 * @module domain/audio/voiceProfileTypes
 * Voice profile, speaker identity, TTS error, and audio export planning contracts.
 */

import type { AudioDramaSettings } from '@/config';
import type { CastMember, Story } from '@/types';

export interface VoiceCastMember extends Partial<CastMember> {
    name?: string;
    gender?: string;
    age?: string | number;
    corner_role?: string;
    archetype?: string;
    voice?: unknown;
    reference_text?: string;
    /** The Kokoro voice they keep (`kokoroVoices.ts`). */
    kokoro_voice?: string;
    way_of_living?: string;
    why_it_makes_sense?: string;
    what_it_costs_them?: string;
    shared_outlook?: string;
    how_they_ended_up?: string;
    details?: {
        history?: string;
        deep_profile?: string;
        [key: string]: unknown;
    };
}

export interface AudioStoryLike extends Partial<Story> {
    narrator_vocal_cadence?: string;
    narrator_voice_seed?: number;
    narrator_reference_text?: string;
    user_edited?: Record<string, boolean | undefined>;
    themes?: string;
}

export interface ResolvedCastMemberResult {
    found: VoiceCastMember | null;
    fromCastList: boolean;
    castList: VoiceCastMember[];
    cleanName: string;
    passedObj: VoiceCastMember | null;
}

export interface SpeakerVoiceIdentity {
    liveStory: AudioStoryLike | null | undefined;
    storyId: string;
    rawSpk: string;
    normalizedSpk: string;
    isNarrator: boolean;
    matchedChar: VoiceCastMember | null;
    masterKey: string;
    promptInstruction: string;
    baseSeed: number;
    guidanceScale: number;
    expectedReferenceText: string;
    sigHash: string;
    uploadKey: string;
    effectiveSettings: AudioDramaSettings | Record<string, unknown>;
}

export interface MasterVoiceRecordLike {
    refPath?: string | null;
    promptInstruction?: string;
    seed?: number;
    referenceText?: string;
    signatureHash?: string;
    [key: string]: unknown;
}

export interface HumanReadableTtsError {
    type: string;
    title: string;
    message: string;
    /** Which voice can step in, or `skip_line` when another voice would not help. */
    suggestedAction: 'switch_to_browser' | 'switch_to_system' | 'skip_line';
    allowSettings: boolean;
}

export interface AudioStorageRecordLike {
    blob?: Blob | null;
    seqIdx?: number | string;
    sceneIdx?: number | string;
    includedSceneIndices?: Array<number | string>;
    /** The text of each scene in a joined recording, as `computeSceneProseHash` gives it. */
    sceneHashes?: Record<string, string>;
    [key: string]: unknown;
}

export interface SequenceAudioPlanItem {
    blob: Blob;
    seqIdx: number;
    sceneIdx?: number;
    isSequenceBlob?: boolean;
    coveredIndices?: number[];
    label: string;
    pauseAfterMs: number | null;
}

export interface SequenceAudioPlanResult {
    seqIdx: number;
    seqNum: number;
    seqTitle: string;
    totalScenes: number;
    items: SequenceAudioPlanItem[];
    coveredSceneIndices: number[];
    coveredSet: Set<number>;
    missingIndices: number[];
    internalMissingIndices: number[];
    trailingMissingIndices: number[];
    status: 'none' | 'incomplete' | 'missing_in_structure' | 'complete';
    usedSequenceRecord: boolean;
}

export interface AudioExportSlot {
    type: 'sequence' | 'scene';
    seqIdx: number;
    sceneIdx?: number;
    seqNum: number;
    label: string;
    hasAudio: boolean;
}

export interface StoryAudioExportPlan {
    status: 'none' | 'incomplete' | 'missing_in_structure' | 'complete';
    items: SequenceAudioPlanItem[];
    seqPlans: SequenceAudioPlanResult[];
    totalOutlinedScenes: number;
    coveredSceneCount: number;
    totalSeqs: number;
    coveredSeqCount: number;
}

export const RAIN_SENTENCE =
    'A steady evening breeze drifted along the quiet avenue as warm amber streetlights flickered awake one by one. Inside the corner bookshop, old floorboards creaked beneath unhurried footsteps while someone turned a crisp page and paused to listen to the distant rumble of passing traffic.';

export const BREEZE_MASTER_GUIDANCE_SCALE = 1.8;

export const META_TOKENS = new Set([
    'sigh',
    'laugh',
    'cough',
    'gasp',
    'yawn',
    'speaker',
    'narrator',
    'breeze',
    'drama'
]);

export const VOICE_REFERENCE_MIN_SECONDS = 15;
export const VOICE_REFERENCE_TARGET_MAX_SECONDS = 20;
