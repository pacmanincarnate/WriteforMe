/**
 * @module components/cards/CharacterReader
 * One character at reading size: a large dialog (full screen on a phone) with a tab per long
 * text, so an interview or a sheet is read in a full column instead of a small scroll box.
 */

import { useEffect, useRef, useState } from 'react';
import { cornerRoleLabel } from '@/config';
import { parseMarkdown } from '@/utils';
import { EditButton } from '../common/EditButton';
import { ReaderDialog } from '../common/ReaderDialog';
import type { CharacterCardCharacter } from './CharacterCard';
import { ReaderPortrait, ReaderPortraitZoom } from './CharacterReaderPortrait';
import {
    characterReaderSections,
    defaultReaderSection,
    type ReaderSectionId
} from './characterReaderSections';

export interface CharacterReaderProps {
    character: CharacterCardCharacter;
    /** The tab to open on. Without one, or when the character lacks it, the longest text opens. */
    section?: ReaderSectionId;
    onSectionChange?: (section: ReaderSectionId) => void;
    portraitSrc?: string | null;
    onClose: () => void;
    /** Moves to the previous (-1) or next (1) character. Leave out to hide the arrows. */
    onStep?: (delta: -1 | 1) => void;
    hasPrevious?: boolean;
    hasNext?: boolean;
    onEdit?: (fieldPath: string, label: string, currentValue: string) => void;
}

export function CharacterReader({
    character,
    section,
    portraitSrc,
    onSectionChange,
    onClose,
    onStep,
    hasPrevious = true,
    hasNext = true,
    onEdit
}: CharacterReaderProps) {
    const sections = characterReaderSections(character);
    const [activeId, setActiveId] = useState<ReaderSectionId | undefined>(section);
    const active =
        sections.find((s) => s.id === activeId) ||
        sections.find((s) => s.id === defaultReaderSection(sections));
    const single = active?.parts.length === 1 ? active.parts[0] : null;
    const bodyRef = useRef<HTMLDivElement | null>(null);
    const [zoomed, setZoomed] = useState(false);
    const zoomOpener = useRef<HTMLElement | null>(null);
    const zoom = () => {
        zoomOpener.current = document.activeElement as HTMLElement | null;
        setZoomed(true);
    };
    const pick = (id: ReaderSectionId) => {
        setActiveId(id);
        onSectionChange?.(id);
    };

    useEffect(() => {
        if (bodyRef.current) bodyRef.current.scrollTop = 0;
    }, [active?.id, character]);

    useEffect(() => setZoomed(false), [character.name]);

    // Focus goes back to the portrait that opened the full-size view.
    useEffect(() => {
        if (!zoomed) zoomOpener.current?.focus?.();
    }, [zoomed]);

    const name = character.name || 'character';
    const tags = [character.role, cornerRoleLabel(character.corner_role)].filter(Boolean);

    return (
        <ReaderDialog
            className="character-reader"
            label={character.name || name}
            noun="character"
            title={character.name}
            subtitle={tags.length > 0 ? tags.join(' · ') : undefined}
            // Beside the text on a wide screen; below that a thumbnail here, large on Profile.
            lead={
                portraitSrc && (
                    <ReaderPortrait
                        src={portraitSrc}
                        name={name}
                        className="lg:hidden w-10 h-[3.25rem] rounded-lg"
                        onZoom={zoom}
                    />
                )
            }
            onClose={onClose}
            onStep={onStep}
            hasPrevious={hasPrevious}
            hasNext={hasNext}
            // The full-size portrait closes first, and holds the arrows while it is up.
            onKeyFirst={(key) => {
                if (!zoomed) return false;
                if (key === 'Escape') setZoomed(false);
                return true;
            }}
            overlay={
                zoomed &&
                portraitSrc && (
                    <ReaderPortraitZoom
                        src={portraitSrc}
                        name={name}
                        onClose={() => setZoomed(false)}
                    />
                )
            }
            bar={
                (sections.length > 1 || (single && onEdit)) && (
                    <div
                        role="tablist"
                        className="flex gap-1 px-3 md:px-5 border-b border-edge overflow-x-auto shrink-0 min-h-11"
                    >
                        {sections.map((s) => (
                            <button
                                key={s.id}
                                type="button"
                                role="tab"
                                aria-selected={s.id === active?.id}
                                onClick={() => pick(s.id)}
                                className={`px-3 py-3 text-sm font-semibold whitespace-nowrap border-b-2 -mb-px transition-colors ${
                                    s.id === active?.id
                                        ? 'border-gold text-ink-900'
                                        : 'border-transparent text-ink-500 hover:text-ink-800'
                                }`}
                            >
                                {s.title}
                            </button>
                        ))}
                        {single && onEdit && (
                            <EditButton
                                className="w-10 h-10 ml-auto self-center shrink-0"
                                title={single.label}
                                value={single.text}
                                onSave={() => onEdit(single.field, single.label, single.text)}
                            />
                        )}
                    </div>
                )
            }
        >
            {portraitSrc && (
                <aside className="hidden lg:block w-80 h-full shrink-0 px-6 py-8 pr-0">
                    <ReaderPortrait
                        src={portraitSrc}
                        name={name}
                        className="w-full max-h-full aspect-[3/4] rounded-2xl shadow-sm"
                        onZoom={zoom}
                    />
                </aside>
            )}
            <div
                ref={bodyRef}
                role="tabpanel"
                className="flex-1 min-w-0 overflow-y-auto custom-scrollbar"
            >
                <div className="max-w-[40rem] mx-auto px-5 md:px-8 py-6 md:py-8 space-y-6">
                    {portraitSrc && active?.id === 'profile' && (
                        <ReaderPortrait
                            src={portraitSrc}
                            name={name}
                            className="lg:hidden w-56 mx-auto aspect-[3/4] rounded-2xl shadow-sm"
                            onZoom={zoom}
                        />
                    )}
                    {active?.parts.map((part) => (
                        <section key={part.field}>
                            {!single && (
                                <div className="flex items-center justify-between gap-2 mb-1">
                                    <h3 className="text-sm font-semibold text-ink-500">
                                        {part.label}
                                    </h3>
                                    {onEdit && (
                                        <EditButton
                                            className="w-10 h-10 -mr-2 shrink-0"
                                            title={part.label}
                                            value={part.text}
                                            onSave={() => onEdit(part.field, part.label, part.text)}
                                        />
                                    )}
                                </div>
                            )}
                            <div
                                className="prose max-w-none font-serif [&_p]:leading-[1.7]"
                                dangerouslySetInnerHTML={{
                                    __html: parseMarkdown(part.text)
                                }}
                            />
                        </section>
                    ))}
                </div>
            </div>
        </ReaderDialog>
    );
}
