/**
 * @module views/settings/SettingsAudioDramaCastRoster
 * Cast voice roster with automated voice profiles and auditioning.
 */

import { EditButton, RefreshCw, RotateCcw, Square, Volume2 } from '@/components';
import { KOKORO_VOICES } from '@/config';
import { isCastFieldLocked } from '@/domain/cast';
import { RAIN_SENTENCE, estimateReferenceTextSeconds, extractPersonalizedReferenceTextFromInterview, getDeterministicVoiceSeed, getVoiceDescriptionForCharacter, getVoiceReferenceTextForCharacter, mapCharacterToElevenLabsVoice, mapCharacterToGeminiVoice, mapCharacterToKokoroVoice, resolveSpeakerVoiceIdentity, sanitizeVoiceReferenceText } from '@/domain/audio';
import type { SettingsAudioDramaTabProps, SettingsCastMember } from './settingsTypes';

function formatBackendBadge(
    backend: string,
    voiceDesc: string,
    speakerName: string
): string {
    if (backend === 'hybrid' || backend === 'drama3_lines' || backend === 'audiocpp') return '';
    if (backend === 'breeze') return 'Breeze 2 Instruct Profile';
    if (backend === 'system') return 'Device System Voice';
    if (backend === 'openrouter') return `ElevenLabs: ${mapCharacterToElevenLabsVoice(voiceDesc, speakerName)}`;
    if (backend === 'gemini') return `Gemini: ${mapCharacterToGeminiVoice(voiceDesc, speakerName)}`;
    const kokoroId = mapCharacterToKokoroVoice(voiceDesc, speakerName);
    const matched = KOKORO_VOICES.find((v) => v.id === kokoroId);
    return `Kokoro: ${matched?.name || 'Heart'}`;
}

function getCharacterInterviewSource(char: SettingsCastMember): string {
    const detailsDeep =
        char.details && typeof char.details === 'object' ? char.details.deep_profile : undefined;
    return String(detailsDeep || '');
}

type SettingsAudioDramaCastRosterProps = Pick<
    SettingsAudioDramaTabProps,
    | 'story'
    | 'audioDramaSettings'
    | 'isAuditioningVoice'
    | 'isAnyAudioPlaying'
    | 'stopAllAudioPlayback'
    | 'testAuditionCharacterVoice'
    | 'handleEditNarratorSeed'
    | 'handleRerollNarratorSeed'
    | 'handleEditNarratorVoiceProfile'
    | 'handleEditNarratorReferenceText'
    | 'handleResetNarratorReferenceText'
    | 'handleEditCharacterSeed'
    | 'handleRerollCharacterSeed'
    | 'handleEditCharacterVoiceProfile'
    | 'handleEditCharacterReferenceText'
    | 'handleResetCharacterReferenceText'
> & {
    currentBackend: string;
    isLocalStudioBackend: boolean;
};

export function SettingsAudioDramaCastRoster({
    story,
    audioDramaSettings,
    isAuditioningVoice,
    isAnyAudioPlaying,
    stopAllAudioPlayback,
    testAuditionCharacterVoice,
    handleEditNarratorSeed,
    handleRerollNarratorSeed,
    handleEditNarratorVoiceProfile,
    handleEditNarratorReferenceText,
    handleResetNarratorReferenceText,
    handleEditCharacterSeed,
    handleRerollCharacterSeed,
    handleEditCharacterVoiceProfile,
    handleEditCharacterReferenceText,
    handleResetCharacterReferenceText,
    currentBackend,
    isLocalStudioBackend,
}: SettingsAudioDramaCastRosterProps) {
    const isDeterministic = audioDramaSettings.enableDeterministicSeed !== false;

    // Narrator identity computation
    const narratorDesc = getVoiceDescriptionForCharacter('Narrator', story);
    const narratorSeed = getDeterministicVoiceSeed('Narrator', story);
    const narratorRefText = getVoiceReferenceTextForCharacter('Narrator', story);
    const narratorSigHash = resolveSpeakerVoiceIdentity('Narrator', story, audioDramaSettings)?.sigHash || '';
    const narratorRefSec = Math.round(estimateReferenceTextSeconds(narratorRefText));
    const isNarratorRefCustom = Boolean(
        story?.user_edited?.narrator_reference_text ||
            (story?.narrator_reference_text && sanitizeVoiceReferenceText(story.narrator_reference_text) !== RAIN_SENTENCE)
    );
    const isNarratorRefMatchingProfile = Boolean(
        narratorRefText &&
            narratorDesc &&
            narratorRefText.trim().replace(/[.!?]+$/g, '').toLowerCase() ===
                narratorDesc.trim().replace(/[.!?]+$/g, '').toLowerCase()
    );
    const narratorBadge = formatBackendBadge(currentBackend, narratorDesc, 'Narrator');

    const activeCast: SettingsCastMember[] =
        Array.isArray(story.cast) && story.cast.length > 0
            ? (story.cast as SettingsCastMember[])
            : Array.isArray(story.characters) && story.characters.length > 0
              ? (story.characters as SettingsCastMember[])
              : [];

    return (
            <div className="p-4 sm:p-5 rounded-xl border border-edge-strong bg-surface space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-edge pb-3">
                    <div>
                        <h4 className="text-xs font-bold text-ink-900 uppercase font-mono tracking-wider">
                            Cast Voice Roster &amp; Auditions
                        </h4>
                        <p className="text-xs text-ink-500 mt-0.5">
                            Voices are automatically generated from character traits and mapped directly to the selected
                            audio backend.
                        </p>
                    </div>
                </div>

                <div className="space-y-3">
                    {/* 1. Narrator Entry */}
                    <div className="p-3.5 rounded-xl border border-edge-strong bg-inset/60 flex flex-col gap-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 flex-wrap min-w-0">
                                <span className="text-xs font-bold text-ink-900 font-serif">Narrator</span>
                                <span className="text-[0.5625rem] uppercase font-mono px-1.5 py-0.5 rounded bg-gold-tint text-gold-ink font-semibold">
                                    Dramatic Storyteller
                                </span>
                                {narratorBadge && (
                                    <span className="text-[0.5625rem] uppercase font-mono px-1.5 py-0.5 rounded bg-mist-200 text-ink-600 font-semibold">
                                        {narratorBadge}
                                    </span>
                                )}
                                {isLocalStudioBackend && (
                                    <button
                                        type="button"
                                        onClick={handleEditNarratorSeed}
                                        className={`text-[0.5625rem] font-mono px-1.5 py-0.5 rounded border font-semibold cursor-pointer ${
                                            isDeterministic
                                                ? 'bg-gold-tint border-gold-edge text-gold-ink hover:bg-gold-tint/80'
                                                : 'bg-mist-200 border-edge text-ink-400 line-through'
                                        }`}
                                        title={
                                            isDeterministic
                                                ? `Deterministic seed anchor: #${narratorSeed} (Click to edit seed number)`
                                                : 'Deterministic seed anchoring disabled in settings'
                                        }
                                    >
                                        Seed: #{narratorSeed}
                                    </button>
                                )}
                                {isLocalStudioBackend && narratorSigHash && (
                                    <span
                                        className="text-[0.5625rem] font-mono px-1.5 py-0.5 rounded bg-surface border border-edge text-ink-600 font-semibold"
                                        title={`Active Voice Signature Hash: ${narratorSigHash} (updates whenever profile, seed, or reference transcript changes)`}
                                    >
                                        Sig: {narratorSigHash}
                                    </span>
                                )}
                            </div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                                {isLocalStudioBackend && (
                                    <button
                                        type="button"
                                        onClick={handleRerollNarratorSeed}
                                        className="px-2.5 py-1.5 rounded-xl border border-edge-strong bg-surface hover:bg-wash text-ink-700 hover:text-ink-900 text-xs font-semibold transition-all shadow-2xs active:scale-95 cursor-pointer flex items-center gap-1.5"
                                        title="Re-roll Narrator Seed"
                                    >
                                        <RotateCcw size={12} className="text-gold-ink" /> Re-roll Seed
                                    </button>
                                )}
                                {isLocalStudioBackend && (
                                    <button
                                        type="button"
                                        disabled={isAuditioningVoice && !isAnyAudioPlaying}
                                        onClick={() => testAuditionCharacterVoice('Narrator', { forceRecalibrate: true })}
                                        className="px-2.5 py-1.5 rounded-xl border border-edge-strong bg-surface hover:bg-wash text-ink-700 hover:text-ink-900 text-xs font-semibold transition-all shadow-2xs active:scale-95 cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                                        title="Force Breeze 2 to recalibrate a fresh Master WAV for Narrator and play it"
                                    >
                                        <RefreshCw size={12} className="text-gold-ink" /> Recalibrate
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() =>
                                        isAnyAudioPlaying
                                            ? stopAllAudioPlayback()
                                            : testAuditionCharacterVoice('Narrator')
                                    }
                                    className="px-3 py-1.5 rounded-xl border border-gold-edge bg-gold-tint hover:bg-gold-tint/80 text-gold-ink text-xs font-bold transition-all shadow-2xs active:scale-95 cursor-pointer flex items-center justify-center gap-1.5"
                                    title={isAnyAudioPlaying ? 'Stop playing audio' : 'Audition Narrator Master Voice'}
                                >
                                    {isAnyAudioPlaying ? (
                                        <>
                                            <Square size={12} className="fill-current" /> Stop Audio
                                        </>
                                    ) : (
                                        <>
                                            <Volume2 size={13} /> Audition Narrator
                                        </>
                                    )}
                                </button>
                                <EditButton
                                    className="p-1.5 min-w-7 min-h-7 shrink-0"
                                    title="Edit Narrator Voice Profile (Breeze 2 Instruct Prompt)"
                                    value={narratorDesc}
                                    onSave={handleEditNarratorVoiceProfile}
                                />
                            </div>
                        </div>
                        <p className="text-[0.6875rem] text-ink-600 italic font-serif leading-relaxed">
                            &quot;{narratorDesc}&quot;
                        </p>
                        {isLocalStudioBackend && (
                            <div className="pt-2 border-t border-edge-soft flex items-start justify-between gap-2">
                                <div className="text-[0.625rem] text-ink-500 leading-snug flex-1 min-w-0">
                                    <span className="font-mono font-bold uppercase text-ink-400 mr-1.5">
                                        Ref (~{narratorRefSec}s • {isNarratorRefCustom ? 'Custom' : 'Default'}):
                                    </span>
                                    {isNarratorRefMatchingProfile && (
                                        <span
                                            className="inline-block mr-1.5 text-[0.5625rem] font-mono px-1.5 py-0.5 rounded bg-ember-tint border border-ember-edge text-ember-800 font-semibold"
                                            title="Warning: Reference transcript matches the Voice Profile description, so Breeze 2 speaks the description text aloud as the cloning anchor. Click Reset to restore the ~17s default passage."
                                        >
                                            Matches voice profile
                                        </span>
                                    )}
                                    <span className="font-serif text-ink-700 break-words">{narratorRefText}</span>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                    {(isNarratorRefCustom || narratorRefText !== RAIN_SENTENCE) && (
                                        <button
                                            type="button"
                                            onClick={handleResetNarratorReferenceText}
                                            className="p-1 rounded-md border border-edge bg-surface hover:bg-wash text-ink-500 hover:text-ink-800 cursor-pointer"
                                            title="Reset Narrator reference transcript to default ~17s passage"
                                        >
                                            <RotateCcw size={11} />
                                        </button>
                                    )}
                                    <EditButton
                                        className="p-1 min-w-6 min-h-6 shrink-0"
                                        title="Edit Narrator Voice Reference Transcript (TTS Anchor)"
                                        value={narratorRefText}
                                        onSave={handleEditNarratorReferenceText}
                                    />
                                </div>
                            </div>
                        )}
                    </div>

                    {/* 2. Story Characters */}
                    {activeCast.length > 0 ? (
                        activeCast.map((char, cIdx) => {
                            const charName = char.name || `Character ${cIdx + 1}`;
                            const voiceDesc = getVoiceDescriptionForCharacter(char, story);
                            const charSeed = getDeterministicVoiceSeed(char, story);
                            const charRefText = getVoiceReferenceTextForCharacter(char, story);
                            const charSigHash =
                                resolveSpeakerVoiceIdentity(char, story, audioDramaSettings)?.sigHash || '';
                            const charRefSec = Math.round(estimateReferenceTextSeconds(charRefText));
                            const isCharRefCustom = isCastFieldLocked(story, char, 'reference_text', cIdx);
                            const isCharRefMatchingProfile = Boolean(
                                charRefText &&
                                    voiceDesc &&
                                    charRefText.trim().replace(/[.!?]+$/g, '').toLowerCase() ===
                                        voiceDesc.trim().replace(/[.!?]+$/g, '').toLowerCase()
                            );
                            const charInterviewSrc = getCharacterInterviewSource(char);
                            const charHasInterview = Boolean(
                                extractPersonalizedReferenceTextFromInterview(charInterviewSrc) || charInterviewSrc
                            );
                            const mappedVoiceBadge = formatBackendBadge(currentBackend, voiceDesc, charName);

                            return (
                                <div
                                    key={char.id || cIdx}
                                    className="p-3.5 rounded-xl border border-edge-strong bg-inset/60 flex flex-col gap-2.5"
                                >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex items-center gap-2 flex-wrap min-w-0">
                                            <span className="min-w-0 break-words text-xs font-bold text-ink-900 font-serif">
                                                {charName}
                                            </span>
                                            {char.role && (
                                                <span className="text-[0.5625rem] uppercase font-mono px-1.5 py-0.5 rounded bg-mist-200 text-ink-600 font-semibold">
                                                    {char.role}
                                                </span>
                                            )}
                                            {mappedVoiceBadge && (
                                                <span className="text-[0.5625rem] uppercase font-mono px-1.5 py-0.5 rounded bg-gold-tint text-gold-ink font-semibold">
                                                    {mappedVoiceBadge}
                                                </span>
                                            )}
                                            {isLocalStudioBackend && (
                                                <button
                                                    type="button"
                                                    onClick={() => handleEditCharacterSeed(char)}
                                                    className={`text-[0.5625rem] font-mono px-1.5 py-0.5 rounded border font-semibold cursor-pointer ${
                                                        isDeterministic
                                                            ? 'bg-gold-tint border-gold-edge text-gold-ink hover:bg-gold-tint/80'
                                                            : 'bg-mist-200 border-edge text-ink-400 line-through'
                                                    }`}
                                                    title={
                                                        isDeterministic
                                                            ? `Deterministic seed anchor: #${charSeed} (Click to edit seed number)`
                                                            : 'Deterministic seed anchoring disabled in settings'
                                                    }
                                                >
                                                    Seed: #{charSeed}
                                                </button>
                                            )}
                                            {isLocalStudioBackend && charSigHash && (
                                                <span
                                                    className="text-[0.5625rem] font-mono px-1.5 py-0.5 rounded bg-surface border border-edge text-ink-600 font-semibold"
                                                    title={`Active Voice Signature Hash: ${charSigHash} (updates whenever profile, seed, or reference transcript changes)`}
                                                >
                                                    Sig: {charSigHash}
                                                </span>
                                            )}
                                        </div>
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                            {isLocalStudioBackend && (
                                                <button
                                                    type="button"
                                                    onClick={() => handleRerollCharacterSeed(char)}
                                                    className="px-2.5 py-1.5 rounded-xl border border-edge-strong bg-surface hover:bg-wash text-ink-700 hover:text-ink-900 text-xs font-semibold transition-all shadow-2xs active:scale-95 cursor-pointer flex items-center gap-1.5"
                                                    title={`Re-roll Seed for ${charName}`}
                                                >
                                                    <RotateCcw size={12} className="text-gold-ink" /> Re-roll Seed
                                                </button>
                                            )}
                                            {isLocalStudioBackend && (
                                                <button
                                                    type="button"
                                                    disabled={isAuditioningVoice && !isAnyAudioPlaying}
                                                    onClick={() =>
                                                        testAuditionCharacterVoice(char, { forceRecalibrate: true })
                                                    }
                                                    className="px-2.5 py-1.5 rounded-xl border border-edge-strong bg-surface hover:bg-wash text-ink-700 hover:text-ink-900 text-xs font-semibold transition-all shadow-2xs active:scale-95 cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                                                    title={`Force Breeze 2 to recalibrate a fresh Master WAV for ${charName} and play it`}
                                                >
                                                    <RefreshCw size={12} className="text-gold-ink" /> Recalibrate
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    isAnyAudioPlaying
                                                        ? stopAllAudioPlayback()
                                                        : testAuditionCharacterVoice(char)
                                                }
                                                className="px-3 py-1.5 rounded-xl border border-edge-strong bg-surface hover:bg-wash text-ink-800 text-xs font-bold transition-all shadow-2xs active:scale-95 cursor-pointer flex items-center justify-center gap-1.5"
                                                title={
                                                    isAnyAudioPlaying
                                                        ? 'Stop playing audio'
                                                        : `Audition ${charName}'s Master Voice`
                                                }
                                            >
                                                {isAnyAudioPlaying ? (
                                                    <>
                                                        <Square size={12} className="fill-current text-gold-ink" /> Stop
                                                        Audio
                                                    </>
                                                ) : (
                                                    <>
                                                        <Volume2 size={13} className="text-gold-ink" /> Audition Voice
                                                    </>
                                                )}
                                            </button>
                                            <EditButton
                                                className="p-1.5 min-w-7 min-h-7 shrink-0"
                                                title={`Edit Voice Profile for ${charName} (Breeze 2 Instruct Prompt)`}
                                                value={voiceDesc}
                                                onSave={() => handleEditCharacterVoiceProfile(char)}
                                            />
                                        </div>
                                    </div>
                                    <p className="text-[0.6875rem] text-ink-600 italic font-serif leading-relaxed">
                                        &quot;{voiceDesc}&quot;
                                    </p>
                                    {isLocalStudioBackend && (
                                        <div className="pt-2 border-t border-edge-soft flex items-start justify-between gap-2">
                                            <div className="text-[0.625rem] text-ink-500 leading-snug flex-1 min-w-0">
                                                <span className="font-mono font-bold uppercase text-ink-400 mr-1.5">
                                                    Ref (~{charRefSec}s
                                                    {isCharRefCustom
                                                        ? ' • Custom'
                                                        : charHasInterview
                                                          ? ' • Interview'
                                                          : ' • Default'}
                                                    ):
                                                </span>
                                                {isCharRefMatchingProfile && (
                                                    <span
                                                        className="inline-block mr-1.5 text-[0.5625rem] font-mono px-1.5 py-0.5 rounded bg-ember-tint border border-ember-edge text-ember-800 font-semibold"
                                                        title="Reference transcript is identical to the Voice Profile description, so Breeze 2 speaks the description aloud as the cloning anchor."
                                                    >
                                                        Matches voice profile
                                                    </span>
                                                )}
                                                <span className="font-serif text-ink-700 break-words">{charRefText}</span>
                                            </div>
                                            <div className="flex items-center gap-1 shrink-0">
                                                {isCharRefCustom && (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleResetCharacterReferenceText(char)}
                                                        className="p-1 rounded-md border border-edge bg-surface hover:bg-wash text-ink-500 hover:text-ink-800 cursor-pointer"
                                                        title={
                                                            charHasInterview
                                                                ? `Reset ${charName}'s reference transcript to interview excerpt`
                                                                : `Reset ${charName}'s reference transcript to default ~17s passage`
                                                        }
                                                    >
                                                        <RotateCcw size={11} />
                                                    </button>
                                                )}
                                                <EditButton
                                                    className="p-1 min-w-6 min-h-6 shrink-0"
                                                    title={`Edit Voice Reference Transcript for ${charName} (TTS Anchor)`}
                                                    value={charRefText}
                                                    onSave={() => handleEditCharacterReferenceText(char)}
                                                />
                                            </div>
                                        </div>
                                    )}
                                </div>
                            );
                        })
                    ) : (
                        <div className="text-center py-6 text-xs text-ink-400 italic font-serif bg-inset/30 rounded-xl border border-edge">
                            No characters created in this story yet. Characters added to your cast will automatically
                            populate here with their unique voice profiles.
                        </div>
                    )}
                </div>
            </div>
    );
}
