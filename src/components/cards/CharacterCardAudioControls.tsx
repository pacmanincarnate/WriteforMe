/**
 * @module components/cards/CharacterCardAudioControls
 * Breeze 2 voice panel: resolved profile/seed/reference inspection, audition, recalibration, and seed reroll.
 */

import {
    MessageSquare,
    RefreshCw,
    RotateCcw,
    Square,
    Volume2
} from '@/components/icons';
import {
    estimateReferenceTextSeconds,
    extractPersonalizedReferenceTextFromInterview,
    getDeterministicVoiceSeed,
    getVoiceDescriptionForCharacter,
    getVoiceReferenceTextForCharacter,
    resolveSpeakerVoiceIdentity
} from '@/domain/audio';
import { isCastFieldLocked } from '@/domain/cast';
import { EditButton } from '../common/EditButton';
import { InlineChoiceField } from '../common/InlineChoiceField';
import type { CharacterCardProps } from './CharacterCard';

const SEED_CLASS =
    'text-[0.5625rem] font-mono px-1.5 py-0.5 rounded bg-gold-tint border border-gold-edge text-gold-ink font-semibold';

type CharacterCardAudioControlsProps = Pick<
    CharacterCardProps,
    | 'c'
    | 'story'
    | 'onEdit'
    | 'onEditInline'
    | 'onAuditionVoice'
    | 'onRecalibrateVoice'
    | 'onRerollVoiceSeed'
    | 'isAuditioningVoice'
    | 'isAnyAudioPlaying'
    | 'stopAllAudioPlayback'
>;

export function CharacterCardAudioControls({
    c,
    story,
    onEdit,
    onEditInline,
    onAuditionVoice,
    onRecalibrateVoice,
    onRerollVoiceSeed,
    isAuditioningVoice = false,
    isAnyAudioPlaying = false,
    stopAllAudioPlayback,
}: CharacterCardAudioControlsProps) {
if (!c) return null;
    const resolvedVoiceProfile = getVoiceDescriptionForCharacter(c, story) || c.vocal_cadence || '';
    const resolvedVoiceSeed = getDeterministicVoiceSeed(c, story) || c.voice_seed || 101010;
    const resolvedReferenceText = getVoiceReferenceTextForCharacter(c, story) || c.reference_text || '';
    const resolvedSigHash = resolveSpeakerVoiceIdentity(c, story)?.sigHash || '';
    const resolvedReferenceSeconds = Math.round(estimateReferenceTextSeconds(resolvedReferenceText));
    const resolvedReferenceWords = (String(resolvedReferenceText || '').match(/\b[\w'’]+\b/g) || []).length;
    const isCustomReferenceText = isCastFieldLocked(story, c, 'reference_text');
    const isRefMatchingProfile = Boolean(
        resolvedReferenceText &&
            resolvedVoiceProfile &&
            resolvedReferenceText.trim().replace(/[.!?]+$/g, '').toLowerCase() ===
                resolvedVoiceProfile.trim().replace(/[.!?]+$/g, '').toLowerCase()
    );
    const interviewSourceForBadge = c.details?.deep_profile || '';
    const hasInterviewSource = Boolean(
        extractPersonalizedReferenceTextFromInterview(interviewSourceForBadge)
    );

    return (
        <>
                <div className="bg-inset p-5 rounded-xl border border-edge-strong">
                    <div className="flex flex-wrap justify-between items-center gap-2 mb-2">
                        <div className="flex items-center gap-2 flex-wrap">
                            <Volume2 size={13} className="text-gold-ink shrink-0" />
                            <span className="text-[0.5625rem] text-ink-500 font-bold uppercase tracking-wider font-mono">
                                Voice Profile (Breeze 2 Instruct)
                            </span>
                            {onEditInline ? (
                                <InlineChoiceField
                                    label={`Voice seed for ${c.name}`}
                                    value={String(resolvedVoiceSeed)}
                                    inputMode="numeric"
                                    onCommit={(next) => onEditInline('voice_seed', next)}
                                    renderResting={(edit) => (
                                        <button type="button" onClick={edit} className={SEED_CLASS}>
                                            Seed: #{resolvedVoiceSeed}
                                        </button>
                                    )}
                                />
                            ) : (
                                <span className={SEED_CLASS}>Seed: #{resolvedVoiceSeed}</span>
                            )}
                            {resolvedSigHash && (
                                <span
                                    className="text-[0.5625rem] font-mono px-1.5 py-0.5 rounded bg-surface border border-edge text-ink-600 font-semibold"
                                    title={`Active Voice Signature Hash: ${resolvedSigHash} (updates whenever profile, seed, or reference transcript changes)`}
                                >
                                    Sig: {resolvedSigHash}
                                </span>
                            )}
                            {c.audio_voice_id && (
                                <span className="text-[0.5625rem] font-mono px-1.5 py-0.5 rounded bg-surface border border-edge text-ink-600 font-semibold">
                                    Voice: {c.audio_voice_id}
                                </span>
                            )}
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                            {onRerollVoiceSeed && (
                                <button
                                    type="button"
                                    onClick={() => onRerollVoiceSeed(c)}
                                    className="px-2 py-1 rounded-lg border border-edge-strong bg-surface hover:bg-wash text-ink-700 hover:text-ink-900 text-[0.625rem] font-semibold transition-all shadow-2xs active:scale-95 cursor-pointer flex items-center gap-1"
                                    title={`Re-roll Voice Seed for ${c.name}`}
                                >
                                    <RotateCcw size={11} className="text-gold-ink" /> Seed
                                </button>
                            )}
                            {(onRecalibrateVoice || onAuditionVoice) && (
                                <button
                                    type="button"
                                    disabled={isAuditioningVoice && !isAnyAudioPlaying}
                                    onClick={() =>
                                        onRecalibrateVoice
                                            ? onRecalibrateVoice(c)
                                            : onAuditionVoice?.(c, { forceRecalibrate: true })
                                    }
                                    className="px-2 py-1 rounded-lg border border-edge-strong bg-surface hover:bg-wash text-ink-700 hover:text-ink-900 text-[0.625rem] font-semibold transition-all shadow-2xs active:scale-95 cursor-pointer disabled:opacity-50 flex items-center gap-1"
                                    title={`Force Breeze 2 to recalibrate a fresh Master WAV for ${c.name} and play it`}
                                >
                                    <RefreshCw size={11} className="text-gold-ink" /> Recalibrate
                                </button>
                            )}
                            {onAuditionVoice && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        isAnyAudioPlaying && stopAllAudioPlayback
                                            ? stopAllAudioPlayback()
                                            : onAuditionVoice(c)
                                    }
                                    className="px-2.5 py-1 rounded-lg border border-gold-edge bg-gold-tint hover:bg-gold-tint/80 text-gold-ink text-[0.625rem] font-bold transition-all shadow-2xs active:scale-95 cursor-pointer flex items-center gap-1"
                                    title={
                                        isAnyAudioPlaying
                                            ? 'Stop playing audio'
                                            : `Audition ${c.name}'s Master Voice`
                                    }
                                >
                                    {isAnyAudioPlaying ? (
                                        <>
                                            <Square size={10} className="fill-current" /> Stop
                                        </>
                                    ) : (
                                        <>
                                            <Volume2 size={11} /> Audition
                                        </>
                                    )}
                                </button>
                            )}
                            {onEdit && (
                                <EditButton
                                    className="p-1.5 min-w-7 min-h-7 shrink-0"
                                    title="Voice Profile (Gender, Age, Pitch, Pace, Emotion, Characteristics, Use Case)"
                                    value={resolvedVoiceProfile}
                                    onSave={() =>
                                        onEdit(
                                            'vocal_cadence',
                                            'Voice Profile (Breeze 2 Instruct Prompt)',
                                            resolvedVoiceProfile
                                        )
                                    }
                                />
                            )}
                        </div>
                    </div>
                    <div className="text-xs text-ink-800 leading-relaxed font-serif italic">
                        &quot;{resolvedVoiceProfile}&quot;
                    </div>
                    <div className="text-[0.625rem] text-ink-400 font-mono mt-1.5">
                        7 Dimensions: Gender • Age • Pitch • Pace • Emotion • Characteristics • Use Case (15–40 words, objective acoustic traits, no character names)
                    </div>
                </div>

                <div className="bg-inset p-5 rounded-xl border border-edge-strong">
                    <div className="flex flex-wrap justify-between items-center gap-2 mb-2">
                        <div className="flex items-center gap-2 flex-wrap">
                            <MessageSquare size={13} className="text-gold-ink shrink-0" />
                            <span className="text-[0.5625rem] text-ink-500 font-bold uppercase tracking-wider font-mono">
                                Voice Reference Transcript (TTS Anchor)
                            </span>
                            <span className="text-[0.5625rem] font-mono px-1.5 py-0.5 rounded bg-mist-200 text-ink-700 font-semibold">
                                ~{resolvedReferenceSeconds}s • {resolvedReferenceWords} words
                            </span>
                            <span
                                className={`text-[0.5625rem] font-mono px-1.5 py-0.5 rounded border font-semibold ${
                                    isCustomReferenceText
                                        ? 'bg-gold-tint border-gold-edge text-gold-ink'
                                        : 'bg-surface border-edge text-ink-500'
                                }`}
                            >
                                {isCustomReferenceText
                                    ? 'Custom'
                                    : hasInterviewSource
                                      ? 'Auto from Interview'
                                      : 'Default Fallback'}
                            </span>
                            {isRefMatchingProfile && (
                                <span
                                    className="text-[0.5625rem] font-mono px-1.5 py-0.5 rounded bg-ember-tint border border-ember-edge text-ember-800 font-semibold"
                                    title="Reference transcript is identical to the Voice Profile description, so Breeze 2 speaks the description aloud as the cloning anchor."
                                >
                                    Matches voice profile
                                </span>
                            )}
                        </div>
                        <div className="flex items-center gap-1.5">
                            {onEdit && isCustomReferenceText && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        onEdit(
                                            'reset_reference_text',
                                            `Reset Voice Reference Text for ${c.name}`,
                                            ''
                                        )
                                    }
                                    className="px-2 py-1 rounded-lg border border-edge-strong bg-surface hover:bg-wash text-ink-700 hover:text-ink-900 text-[0.625rem] font-semibold transition-all shadow-2xs active:scale-95 cursor-pointer flex items-center gap-1"
                                    title={
                                        hasInterviewSource
                                            ? `Reset ${c.name}'s reference text to the auto-extracted interview excerpt`
                                            : `Reset ${c.name}'s reference text to the default ~17s passage`
                                    }
                                >
                                    <RotateCcw size={11} className="text-gold-ink" /> Reset
                                </button>
                            )}
                            {onEdit && (
                                <EditButton
                                    className="p-1.5 min-w-7 min-h-7 shrink-0"
                                    title={`Voice Reference Transcript for ${c.name} (Spoken by Breeze 2 for Master Voice Cloning)`}
                                    value={resolvedReferenceText}
                                    onSave={() =>
                                        onEdit(
                                            'reference_text',
                                            `Voice Reference Transcript for ${c.name}`,
                                            resolvedReferenceText
                                        )
                                    }
                                />
                            )}
                        </div>
                    </div>
                    <div className="text-xs text-ink-800 leading-relaxed font-serif">
                        {resolvedReferenceText}
                    </div>
                    <div className="text-[0.625rem] text-ink-400 font-mono mt-1.5">
                        Spoken by Breeze 2 to calibrate this character&apos;s master voice (~15–20s full sentences from interview, quotation marks stripped).
                    </div>
                </div>
        </>
    );
}
