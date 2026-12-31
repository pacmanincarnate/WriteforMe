/**
 * @module views/structure/OutlinePage
 * The Outline: a tab for each act, and the open act with its sequences.
 */

import { EditorialSubNav, type EditorialSubNavProps } from '@/components';
import { actForSequence, formOf, parseActNumber } from '@/domain/story';
import { useOutlineEditing } from '@/hooks';
import { SequenceCard } from './SequenceCard';
import { StructureActSection } from './StructureActSection';
import { StructureHeaderView } from './StructureHeaderView';
import type { StructureActItem, StructureStory, StructureViewProps } from './structureViewTypes';

/** An older story can have sequences without acts: it gets the acts of its form. */
function actsOf(story: StructureStory): StructureActItem[] {
    if (story.acts?.length) return story.acts;
    if (!story.sequences?.length) return [];
    return formOf(story).acts.map(({ number }) => ({ number, title: `Act ${number}` }));
}

export function OutlinePage(props: StructureViewProps) {
    const { view, setView, story, setStory, isInspectorMode, selectedSequence, selectedScene } = props;
    const acts = actsOf(story);
    const editing = useOutlineEditing({ story, setStory, openForm: props.openFormModal, shownActs: acts });
    const hasStructure = acts.length > 0;
    const openAct = Math.min(Math.max(0, props.activeActTab || 0), Math.max(0, acts.length - 1));
    const act = acts[openAct];
    const actNum = parseActNumber(act?.number || openAct + 1, openAct + 1);

    const sequences = story.sequences || [];
    const inAct = sequences
        .map((_, index) => index)
        .filter((index) => {
            const { parent_act, number } = sequences[index];
            const byPlace = actForSequence(index + 1, formOf(story));
            const act = parent_act ?? actForSequence(number || index + 1, formOf(story));
            return parseActNumber(act, byPlace) === actNum;
        });

    return (
        <div className="max-w-7xl mx-auto space-y-6 animate-fade-in pb-24">
            <EditorialSubNav
                activeView={view}
                onSelectView={setView}
                story={story as EditorialSubNavProps['story']}
                isInspectorMode={isInspectorMode}
                selectedSequence={selectedSequence}
                selectedScene={selectedScene}
            />
            <StructureHeaderView
                story={story}
                setView={setView}
                loading={props.loading}
                runningStep={props.runningStep}
                availableSceneAudioMap={props.availableSceneAudioMap}
                generateActsAndSequences={props.generateActsAndSequences}
                handleResetStoryStage={props.handleResetStoryStage}
                requestConfirm={props.requestConfirm}
                requestSequenceWeaving={props.requestSequenceWeaving}
                requestSceneWeaving={props.requestSceneWeaving}
                writeScene={props.writeScene}
                enterReaderMode={props.enterReaderMode}
                hasStructure={hasStructure}
            />

            {hasStructure && (
                <div className="act-timeline-track">
                    {acts.map((item, index) => {
                        const number = parseActNumber(item.number || index + 1, index + 1);
                        const title = (item.title || '').replace(/^Act\s+[0-9IVXLCDM]+[^\w]*/i, '').trim();
                        const label = title ? `Act ${number}: ${title}` : `Act ${number}`;
                        return (
                            <button
                                key={index}
                                onClick={() => props.setActiveActTab(index)}
                                className={`act-node-btn ${openAct === index ? 'active' : ''}`}
                                title={label}
                                aria-label={label}
                                aria-pressed={openAct === index}
                            >
                                <span className="act-node-badge">{number}</span>
                                <span className="act-node-title truncate font-serif">
                                    {title || `Act ${number}`}
                                </span>
                            </button>
                        );
                    })}
                </div>
            )}

            {act && (
                <StructureActSection
                    key={openAct}
                    act={act}
                    idx={openAct}
                    actNum={actNum}
                    sequenceIndices={inAct}
                    isAllExpanded={inAct.every((index) => Boolean(props.expandedSequences[index]))}
                    editing={editing}
                    loading={props.loading}
                    onReweaveAct={
                        acts.length > 1 && inAct.length > 0
                            ? () => void props.requestSequenceWeaving(actNum)
                            : undefined
                    }
                    toggleAllSequencesInAct={props.toggleAllSequencesInAct}
                    openEditModal={props.openEditModal}
                    openFormModal={props.openFormModal}
                    requestConfirm={props.requestConfirm}
                >
                    {inAct.map((index) => (
                        <SequenceCard
                            key={index}
                            {...props}
                            sequence={sequences[index]}
                            seqIdx={index}
                            editing={editing}
                        />
                    ))}
                </StructureActSection>
            )}
        </div>
    );
}
