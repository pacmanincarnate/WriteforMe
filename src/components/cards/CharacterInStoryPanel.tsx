/**
 * @module components/cards/CharacterInStoryPanel
 * What has become of someone by now, on a tab of the character reader: what happened to them, how
 * they are, where their arc goes and how they see the others. What is edited on another page links
 * there.
 */

import React from 'react';
import { VIEW_LABELS } from '@/config';
import { STATE_LABELS } from '@/config/storyFieldLabels';
import { characterInStory } from '@/domain/cast/characterInStory';
import { castTextAsMarkdown } from '@/domain/cast/castText';
import { parseMarkdown } from '@/utils';
import { EditButton } from '../common/EditButton';
import type { CharacterCardCharacter } from './CharacterCard';
import { characterPart } from './characterReaderSections';
import { READER_HEADING, READER_LINE, READER_PROSE } from './readerText';

export interface CharacterInStoryPanelProps {
    character: CharacterCardCharacter;
    story: Record<string, unknown>;
    onEdit?: (fieldPath: string, label: string, currentValue: string) => void;
    onNavigateView?: (viewId: string) => void;
    /** What they are after by now, where that is not what they came into the story with. */
    wantsNow?: string;
}

function Section(props: { title: string; aside?: React.ReactNode; children: React.ReactNode }) {
    return (
        <section>
            <div className="flex items-center justify-between gap-2 min-h-8 mb-1">
                <h3 className={READER_HEADING}>{props.title}</h3>
                {props.aside}
            </div>
            {props.children}
        </section>
    );
}

export function CharacterInStoryPanel(props: CharacterInStoryPanelProps) {
    const { character, story, onEdit, onNavigateView, wantsNow } = props;
    const { state, stateScene, arc, ties } = characterInStory(character, story);
    const facts = wantsNow ? [...state, { label: STATE_LABELS.immediate_objective, text: wantsNow }] : state;
    const events = characterPart(character, 'story_events');
    const pageLink = (view: 'dashboard' | 'relationships') =>
        onNavigateView && (
            <button
                type="button"
                onClick={() => onNavigateView(view)}
                className="min-h-11 md:min-h-0 text-xs font-bold text-gold-ink hover:underline cursor-pointer"
            >
                {VIEW_LABELS[view]}
            </button>
        );

    return (
        <>
            <Section
                title={events.label}
                aside={
                    onEdit && (
                        <EditButton
                            className="w-10 h-10 -mr-2 -my-1 shrink-0"
                            title={events.label}
                            onSave={() => onEdit(events.field, events.label, events.text)}
                        />
                    )
                }
            >
                {events.text ? (
                    <div
                        className={READER_PROSE}
                        dangerouslySetInnerHTML={{ __html: parseMarkdown(castTextAsMarkdown(events.text)) }}
                    />
                ) : (
                    <p className="text-sm text-ink-500">Nothing yet</p>
                )}
            </Section>
            {facts.length > 0 && (
                <Section title={stateScene ? `After scene ${stateScene}` : 'Now'}>
                    <dl className="grid sm:grid-cols-[auto_minmax(0,1fr)] gap-x-5 sm:gap-y-2">
                        {facts.map((fact) => (
                            <div key={fact.label} className="contents">
                                <dt className="text-sm text-ink-500 sm:pt-1">{fact.label}</dt>
                                <dd className={`${READER_LINE} max-sm:mb-3`}>{fact.text}</dd>
                            </div>
                        ))}
                    </dl>
                </Section>
            )}
            {arc && (
                <Section title="Arc" aside={pageLink('dashboard')}>
                    <p className={READER_LINE}>{arc}</p>
                </Section>
            )}
            {ties.length > 0 && (
                <Section title="How they see the others" aside={pageLink('relationships')}>
                    <ul className="space-y-3">
                        {ties.map((tie) => (
                            <li key={tie.name} className={READER_LINE}>
                                <span className="font-bold">{tie.name}</span>
                                {tie.trust && (
                                    <span className="font-sans text-sm text-ink-500">
                                        {' '}
                                        · trust {tie.trust} of 10
                                    </span>
                                )}
                                <br />
                                {tie.text}
                            </li>
                        ))}
                    </ul>
                </Section>
            )}
        </>
    );
}
