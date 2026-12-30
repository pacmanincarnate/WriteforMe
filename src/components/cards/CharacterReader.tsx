/**
 * @module components/cards/CharacterReader
 * One character at reading size: a large dialog (full screen on a phone) with a tab per long
 * text, one for what the story has made of them and one for their voice.
 */

import React, { useEffect, useId, useRef, useState } from 'react';
import { CHARACTER_LABELS } from '@/config/storyFieldLabels';
import { castTextAsMarkdown } from '@/domain/cast/castText';
import { parseMarkdown } from '@/utils';
import { Trash2 } from '../icons';
import { EditButton } from '../common/EditButton';
import { ReaderDialog } from '../common/ReaderDialog';
import { ReaderTitleField } from '../common/ReaderTitleField';
import type { CharacterCardCharacter } from './CharacterCard';
import { CharacterFacts, type CharacterFactsProps } from './CharacterFacts';
import { CharacterInStoryPanel, type CharacterInStoryPanelProps } from './CharacterInStoryPanel';
import { PortraitActions, type PortraitActionsProps } from './CharacterPortraitActions';
import { ReaderPortrait, ReaderPortraitZoom } from './CharacterReaderPortrait';
import {
    READER_SECTION_TITLES,
    characterReaderSections,
    isWhoTheyAre,
    type ReaderPart,
    type ReaderSectionId
} from './characterReaderSections';
import { READER_HEADING, READER_PROSE } from './readerText';

export interface CharacterReaderProps
    extends
        Pick<CharacterInStoryPanelProps, 'onNavigateView' | 'wantsNow'>,
        Pick<CharacterFactsProps, 'onMark' | 'onEditInline'> {
    character: CharacterCardCharacter;
    /** Without it there is no tab on what the story has made of them. */
    story?: Record<string, unknown>;
    /** What stands on the Voice tab. Without it there is none. */
    voice?: React.ReactNode;
    /** The tab to open on; the first one if the character lacks it. */
    section?: ReaderSectionId;
    onSectionChange?: (section: ReaderSectionId) => void;
    portraitSrc?: string | null;
    portraitActions?: Omit<PortraitActionsProps, 'name' | 'hasPortrait'>;
    onClose: () => void;
    /** Moves to the previous (-1) or next (1) character. Leave out to hide the arrows. */
    onStep?: (delta: -1 | 1) => void;
    hasPrevious?: boolean;
    hasNext?: boolean;
    /** Opens the editor on a longer text. Without it the reader is read-only. */
    onEdit?: (fieldPath: string, label: string, currentValue: string) => void;
    /** Takes the character out of the story. */
    onRemove?: () => void;
}

const TABS: ReaderSectionId[] = ['profile', 'story', 'history', 'sheet', 'interview', 'voice'];

export function CharacterReader(props: CharacterReaderProps) {
    const { character, section, portraitSrc, onSectionChange, onClose, onEdit, onEditInline } = props;
    const sections = characterReaderSections(character, { withEmpty: Boolean(onEdit) });
    const [asked, setAsked] = useState<ReaderSectionId | undefined>(section);
    const tabs = TABS.filter(
        (id) =>
            sections.some((one) => one.id === id) ||
            (id === 'story' && props.story) ||
            (id === 'voice' && props.voice)
    );
    const active = tabs.find((id) => id === asked) || tabs[0];
    const parts = sections.find((one) => one.id === active)?.parts || [];
    const single = parts.length === 1 && active !== 'profile' ? parts[0] : null;
    const bodyRef = useRef<HTMLDivElement | null>(null);
    const panelId = useId();
    const tabId = (id: ReaderSectionId) => `${panelId}-${id}`;
    const [zoomed, setZoomed] = useState(false);
    const zoomOpener = useRef<HTMLElement | null>(null);
    const zoom = () => {
        zoomOpener.current = document.activeElement as HTMLElement | null;
        setZoomed(true);
    };
    const pick = (id: ReaderSectionId) => {
        setAsked(id);
        onSectionChange?.(id);
    };

    /** The arrows go through the tabs from a tab, and through the cast from anywhere else. */
    const onTabKey = (event: React.KeyboardEvent) => {
        const at = active ? tabs.indexOf(active) : 0;
        const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: tabs.length - 1 }[event.key];
        if (to === undefined) return;
        event.preventDefault();
        const next = tabs[(to + tabs.length) % tabs.length];
        pick(next);
        document.getElementById(tabId(next))?.focus();
    };

    useEffect(() => {
        if (bodyRef.current) bodyRef.current.scrollTop = 0;
    }, [active, character.id, character.name]);

    useEffect(() => setZoomed(false), [character.name]);

    // Focus goes back to the portrait that opened the full-size view.
    useEffect(() => {
        if (!zoomed) zoomOpener.current?.focus?.();
    }, [zoomed]);

    const name = character.name || 'character';
    const actions = props.portraitActions && (
        <PortraitActions {...props.portraitActions} name={name} hasPortrait={Boolean(portraitSrc)} />
    );
    const pencil = (part: ReaderPart, className: string) =>
        onEdit && (
            <EditButton
                className={className}
                title={part.label}
                value={part.text}
                onSave={() => onEdit(part.field, part.label, part.text)}
            />
        );

    const textOf = (part: ReaderPart) => (
        <section key={part.field}>
            {!single && (
                <div className="flex items-center justify-between gap-2 min-h-8 mb-1">
                    <h3 className={READER_HEADING}>{part.label}</h3>
                    {pencil(part, 'w-10 h-10 -mr-2 -my-1 shrink-0')}
                </div>
            )}
            {part.text ? (
                <div
                    className={READER_PROSE}
                    dangerouslySetInnerHTML={{
                        __html: parseMarkdown(
                            active === 'history' ? castTextAsMarkdown(part.text) : part.text
                        )
                    }}
                />
            ) : (
                <p className="text-sm text-ink-500">Nothing yet</p>
            )}
        </section>
    );

    return (
        <ReaderDialog
            className="character-reader"
            label={name}
            noun="character"
            title={
                onEditInline ? (
                    <ReaderTitleField
                        key={character.id || name}
                        label={CHARACTER_LABELS.name}
                        value={character.name || ''}
                        plain
                        onCommit={(next) => onEditInline('name', next)}
                    />
                ) : (
                    character.name
                )
            }
            // In line with the name, which is a field and has room around it.
            subtitle={character.role && <span className={onEditInline ? 'pl-2' : ''}>{character.role}</span>}
            // Beside the text on a wide screen; below that a thumbnail here. Both open the whole picture.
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
            onStep={props.onStep}
            hasPrevious={props.hasPrevious ?? true}
            hasNext={props.hasNext ?? true}
            // The full-size portrait closes first, and holds the arrows while it is up.
            onKeyFirst={(key) => {
                if (!zoomed) return false;
                if (key === 'Escape') setZoomed(false);
                return true;
            }}
            overlay={
                zoomed &&
                portraitSrc && (
                    <ReaderPortraitZoom src={portraitSrc} name={name} onClose={() => setZoomed(false)} />
                )
            }
            bar={
                (tabs.length > 1 || (single && onEdit)) && (
                    <div className="flex items-center border-b border-edge shrink-0">
                        <div
                            role="tablist"
                            aria-label={name}
                            onKeyDown={onTabKey}
                            data-overflow-ok="the tabs scroll on a phone"
                            className="flex-1 min-w-0 flex gap-1 px-3 md:px-5 overflow-x-auto min-h-11"
                        >
                            {tabs.map((id) => (
                                <button
                                    key={id}
                                    type="button"
                                    role="tab"
                                    id={tabId(id)}
                                    aria-selected={id === active}
                                    aria-controls={panelId}
                                    tabIndex={id === active ? 0 : -1}
                                    onClick={() => pick(id)}
                                    className={`px-3 py-3 text-sm font-semibold whitespace-nowrap border-b-2 transition-colors ${
                                        id === active
                                            ? 'border-gold text-ink-900'
                                            : 'border-transparent text-ink-500 hover:text-ink-800'
                                    }`}
                                >
                                    {READER_SECTION_TITLES[id]}
                                </button>
                            ))}
                        </div>
                        {single && pencil(single, 'w-11 h-11 mr-3 md:mr-5 shrink-0')}
                    </div>
                )
            }
        >
            {portraitSrc && (
                <aside className="hidden lg:flex flex-col gap-3 w-80 h-full shrink-0 px-6 py-8 pr-0">
                    <ReaderPortrait
                        src={portraitSrc}
                        name={name}
                        className="w-full min-h-0 aspect-[3/4] rounded-2xl shadow-sm"
                        onZoom={zoom}
                    />
                    {actions}
                </aside>
            )}
            <div
                ref={bodyRef}
                id={panelId}
                role="tabpanel"
                aria-label={active && READER_SECTION_TITLES[active]}
                // In reach of the keyboard, which scrolls it.
                tabIndex={0}
                className="flex-1 min-w-0 overflow-y-auto custom-scrollbar outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-gold"
            >
                <div className="max-w-[40rem] mx-auto px-5 md:px-8 py-6 md:py-8 space-y-6">
                    {parts.filter(isWhoTheyAre).map(textOf)}
                    {active === 'profile' && (
                        <CharacterFacts
                            character={character}
                            story={props.story}
                            onEditInline={onEditInline}
                            onMark={props.onMark}
                        />
                    )}
                    {parts.filter((part) => !isWhoTheyAre(part)).map(textOf)}
                    {active === 'profile' && actions && (
                        <section className={portraitSrc ? 'lg:hidden' : ''}>
                            <h3 className={`${READER_HEADING} mb-2`}>Portrait</h3>
                            {actions}
                        </section>
                    )}
                    {active === 'profile' && props.onRemove && (
                        <button
                            type="button"
                            onClick={props.onRemove}
                            className="-ml-3 px-3 min-h-11 md:min-h-[2.25rem] rounded-xl text-xs font-bold inline-flex items-center gap-2 text-blush-700 hover:bg-blush-tint cursor-pointer"
                        >
                            <Trash2 size={14} aria-hidden="true" /> Remove from the cast
                        </button>
                    )}
                    {active === 'story' && props.story && (
                        <CharacterInStoryPanel
                            character={character}
                            story={props.story}
                            onEdit={onEdit}
                            onNavigateView={props.onNavigateView}
                            wantsNow={props.wantsNow}
                        />
                    )}
                    {active === 'voice' && props.voice}
                </div>
            </div>
        </ReaderDialog>
    );
}
