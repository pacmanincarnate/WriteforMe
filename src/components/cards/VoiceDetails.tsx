/**
 * @module components/cards/VoiceDetails
 * What decides how one speaker sounds, and the ways to change it. A voice that is made for the
 * speaker is spoken after a sample it reads first, and has a seed; a ready-made one has only the
 * description it is picked by.
 */

import React from 'react';
import { estimateReferenceTextSeconds, type CastVoice } from '@/domain/audio';
import { EditButton } from '../common/EditButton';

export interface VoiceDetailsProps {
    voice: CastVoice;
    isMadeForSpeaker: boolean;
    onEditDescription: () => void;
    /** Opens the description their profile gives. Null when that is the one they have. */
    onMatchProfile: (() => void) | null;
    onEditSample: () => void;
    onResetSample: () => void;
    onEditSeed: () => void;
    /** Takes another seed and plays the voice it gives. */
    onTryAnother: () => void;
    /** Plays the voice before the last one tried. Null when none was. */
    onGoBack: (() => void) | null;
}

const BUTTON =
    'min-h-11 md:min-h-[2.25rem] rounded-xl text-xs font-bold transition-colors cursor-pointer text-ink-800';
const PENCIL = 'shrink-0 max-md:w-11 max-md:h-11 w-9 h-9 -mr-2.5';

function Part(props: {
    title: string;
    aside?: string;
    about: string;
    onEdit: () => void;
    extra?: React.ReactNode;
    text: string;
}) {
    const { title, aside, about, onEdit, extra, text } = props;
    return (
        <div>
            <div className="flex items-center gap-2">
                <h4 className="flex-1 min-w-0 text-[0.8125rem] font-semibold text-ink-700">
                    {title}
                    {aside && <span className="ml-2 font-normal text-ink-500">{aside}</span>}
                </h4>
                {extra}
                <EditButton title={title} about={about} onSave={onEdit} className={PENCIL} />
            </div>
            <p className="text-sm leading-relaxed text-ink-900 break-words">{text}</p>
        </div>
    );
}

export function VoiceDetails(props: VoiceDetailsProps) {
    const { voice, isMadeForSpeaker } = props;
    const seconds = Math.round(estimateReferenceTextSeconds(voice.sample));
    return (
        <div className="space-y-3">
            <Part
                title="Sounds like"
                about={voice.name}
                text={voice.description}
                onEdit={props.onEditDescription}
                extra={
                    props.onMatchProfile && (
                        <button
                            type="button"
                            onClick={props.onMatchProfile}
                            aria-label={`Match the profile of ${voice.name}`}
                            className={`${BUTTON} px-2 hover:bg-lift`}
                        >
                            Match the profile
                        </button>
                    )
                }
            />
            {isMadeForSpeaker && (
                <>
                    <Part
                        title="Sample"
                        aside={`${seconds} seconds`}
                        about={voice.name}
                        text={voice.sample}
                        onEdit={props.onEditSample}
                        extra={
                            voice.canResetSample && (
                                <button
                                    type="button"
                                    onClick={props.onResetSample}
                                    aria-label={`Reset the sample of ${voice.name}`}
                                    className={`${BUTTON} px-2 hover:bg-lift`}
                                >
                                    Reset
                                </button>
                            )
                        }
                    />
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                        <button
                            type="button"
                            onClick={props.onTryAnother}
                            className={`${BUTTON} px-4 bg-surface hover:bg-lift border border-edge-strong`}
                        >
                            Try another voice
                        </button>
                        {props.onGoBack && (
                            <button
                                type="button"
                                onClick={props.onGoBack}
                                className={`${BUTTON} px-2 hover:bg-lift`}
                            >
                                Previous voice
                            </button>
                        )}
                        <span className="ml-auto flex items-center text-xs text-ink-600 tabular-nums">
                            Seed {voice.seed}
                            <EditButton
                                title="Seed"
                                about={voice.name}
                                onSave={props.onEditSeed}
                                className={PENCIL}
                            />
                        </span>
                    </div>
                </>
            )}
        </div>
    );
}
