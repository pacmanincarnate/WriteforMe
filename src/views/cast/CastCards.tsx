/**
 * @module views/cast/CastCards
 * Everyone in the story, and the reader that any of them opens in.
 */

import { useRef, useState } from 'react';
import { CharacterCard, CharacterReader, type ReaderSectionId } from '@/components';
import { VIEW_LABELS, tierOf } from '@/config';
import { desiresOf } from '@/domain/cast';
import { deadCharacters, withDeadMark, type DeadMark } from '@/domain/continuity/deadCharacters';
import type { CastCharacterRecord, CastViewProps } from './CastView';
import { CharacterVoice } from './CharacterVoice';

export interface CastCardsProps extends Pick<
    CastViewProps,
    'story' | 'setStory' | 'setView' | 'audio' | 'loadedImages' | 'portraitLoading' | 'openEditModal'
    | 'generateCharacterPortrait' | 'uploadCharacterPortrait' | 'removeCharacterPortrait'
> {
    saveField: (member: CastCharacterRecord, index: number, field: string, value: string) => string | void;
    /** Asks first; calls back once the character is gone. */
    removeCharacter: (index: number, onRemoved: () => void) => void;
}

export function CastCards(props: CastCardsProps) {
    const { story, setStory, audio, loadedImages, portraitLoading, openEditModal, saveField } = props;
    const [reading, setReading] = useState<number | null>(null);
    // The next character opens on the tab last read, so going through the cast stays on, say, Interview.
    const [section, setSection] = useState<ReaderSectionId | undefined>();
    const cast = story.cast || [];
    const list = useRef<HTMLUListElement | null>(null);
    // The card that opened the reader is gone with its character, so the cast takes the focus.
    const afterRemoval = () => {
        setReading(null);
        setTimeout(() => list.current?.focus({ preventScroll: true }));
    };
    const dead = new Set(deadCharacters(story).map(({ name }) => name.toLowerCase()));
    const portraitOf = (member: CastCharacterRecord) => loadedImages.portraits?.[member.id || ''] ?? null;
    const open = reading === null ? null : cast[reading];
    const wants = open && desiresOf(story, open, reading ?? undefined);
    const mark = (index: number, as: DeadMark) =>
        setStory((prev) => ({
            ...prev,
            cast: (prev.cast || []).map((member, i) => (i === index ? withDeadMark(member, as) : member))
        }));

    return (
        <>
            <ul ref={list} tabIndex={-1} aria-label={VIEW_LABELS.cast} className="outline-none grid grid-cols-1 lg:grid-cols-2 gap-5">
                {cast.map((member, index) => (
                    <li key={member.id || index} className="min-w-0">
                        <CharacterCard
                            character={{ ...member, core_desire: desiresOf(story, member, index).lasting }}
                            portraitSrc={portraitOf(member)}
                            isDead={dead.has(String(member.name || '').trim().toLowerCase())}
                            onOpen={() => {
                                setSection(undefined);
                                setReading(index);
                            }}
                        />
                    </li>
                ))}
            </ul>
            {open && wants && reading !== null && (
                <CharacterReader
                    character={{ ...open, core_desire: wants.lasting }}
                    wantsNow={wants.now}
                    story={story}
                    section={section}
                    onSectionChange={setSection}
                    portraitSrc={portraitOf(open)}
                    portraitActions={{
                        isWorking: Boolean(portraitLoading[open.id || '']),
                        onGenerate: () => props.generateCharacterPortrait(open),
                        onUpload: (file) => props.uploadCharacterPortrait(open, file),
                        onRemove: () => props.removeCharacterPortrait(open)
                    }}
                    voice={
                        // The voice of the device reads everyone alike.
                        tierOf(audio.audioDramaSettings.backend) > 0 && (
                            <CharacterVoice
                                key={open.id || reading}
                                character={open}
                                index={reading}
                                story={story}
                                audio={audio}
                            />
                        )
                    }
                    onClose={() => setReading(null)}
                    onStep={cast.length > 1 ? (delta) => setReading(reading + delta) : undefined}
                    hasPrevious={reading > 0}
                    hasNext={reading < cast.length - 1}
                    onNavigateView={props.setView}
                    onMark={(as) => mark(reading, as)}
                    onRemove={() => props.removeCharacter(reading, afterRemoval)}
                    onEdit={(field, label, text) =>
                        openEditModal(`${open.name}: ${label}`, text, (next) =>
                            saveField(open, reading, field, next)
                        )
                    }
                    onEditInline={(field, value) => saveField(open, reading, field, value)}
                />
            )}
        </>
    );
}
