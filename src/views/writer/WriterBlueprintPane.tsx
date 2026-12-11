/**
 * @module views/writer/WriterBlueprintPane
 * Scene Blueprint editor and structured 4-tab view (Narrative, Hearts, Craft, Cast).
 */

import React from 'react';
import { Check, Edit3 } from '@/components';
import type { WriterBlueprintPaneProps } from './writerTypes';
import { BlueprintEditCoreTabs } from './BlueprintEditCoreTabs';
import { BlueprintContinuityEditState } from './BlueprintContinuityEditState';
import { BlueprintContinuityEditPlans } from './BlueprintContinuityEditPlans';
import { BlueprintViewCoreTabs } from './BlueprintViewCoreTabs';
import { BlueprintViewContinuityScene } from './BlueprintViewContinuityScene';
import { BlueprintViewContinuityCast } from './BlueprintViewContinuityCast';

export const WriterBlueprintPane: React.FC<WriterBlueprintPaneProps> = ({
    isVisible,
    selectedSequence,
    selectedScene,
    currentScene,
    activeStates,
    allModalityNames,
    parsedVS,
    blueprintActiveTab,
    setBlueprintActiveTab,
    setIsEditingSceneBlueprint,
    isEditingSceneBlueprint,
    sceneBlueprintDraft,
    setSceneBlueprintDraft,
    enterBlueprintEditMode,
    handleSaveBlueprintDraft,
    updateSceneBlueprint,
    updateCharacterStateForScene,
    openEditModal
}) => {

    return (
        <div className={isVisible ? 'block min-w-0' : 'hidden'}>
            {/* 4-Tab Blueprint Sub-Navigation + Inline Edit */}
            <div className="px-3 sm:px-5 pt-2.5 border-b border-edge bg-mist-50/30 flex flex-wrap items-center justify-between gap-x-2">
                <div className="flex items-center gap-0.5 sm:gap-1 min-w-0">
                    {[
                        { id: 'narrative', label: '1. Narrative' },
                        { id: 'sandbox', label: '2. Hearts' },
                        { id: 'atmosphere', label: '3. Craft' },
                        { id: 'continuity', label: `4. Cast (${activeStates.length})` }
                    ].map((tab) => {
                        const active = blueprintActiveTab === tab.id;
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setBlueprintActiveTab(tab.id)}
                                className={`px-1.5 sm:px-2.5 pt-1.5 pb-2 text-[0.6875rem] sm:text-xs font-bold whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                                    active
                                        ? 'text-gold-ink border-gold'
                                        : 'text-ink-500 hover:text-ink-900 border-transparent'
                                }`}
                            >
                                {tab.label}
                            </button>
                        );
                    })}
                </div>

                <div className="flex items-center gap-1.5 shrink-0 pb-1.5">
                    {isEditingSceneBlueprint ? (
                        <>
                            <button
                                type="button"
                                onClick={handleSaveBlueprintDraft}
                                className="bg-sage-tint hover:bg-sage-tint-strong border border-sage-edge text-sage-900 px-2.5 py-1 rounded-lg text-[0.6875rem] font-bold flex items-center gap-1 cursor-pointer"
                            >
                                <Check size={12} className="w-3 h-3" /> Save
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setIsEditingSceneBlueprint(false);
                                    setSceneBlueprintDraft(null);
                                }}
                                className="bg-surface hover:bg-lift border border-edge-strong text-ink-700 px-2 py-1 rounded-lg text-[0.6875rem] font-bold cursor-pointer"
                            >
                                Cancel
                            </button>
                        </>
                    ) : (
                        <button
                            type="button"
                            onClick={() => enterBlueprintEditMode(blueprintActiveTab)}
                            className="text-[0.6875rem] font-bold text-gold-ink bg-gold-tint hover:bg-gold/25 border border-gold-edge px-2 py-1 rounded-lg flex items-center gap-1 transition-colors cursor-pointer"
                        >
                            <Edit3 size={11} className="w-3 h-3" /> Edit
                        </button>
                    )}
                </div>
            </div>

            {/* Tab Body */}
            <div className="p-4 sm:p-5">
                {isEditingSceneBlueprint && sceneBlueprintDraft ? (
                    <div className="space-y-5 animate-fade-in">
                        <BlueprintEditCoreTabs
                            allModalityNames={allModalityNames}
                            blueprintActiveTab={blueprintActiveTab}
                            sceneBlueprintDraft={sceneBlueprintDraft}
                            setSceneBlueprintDraft={setSceneBlueprintDraft}
                        />
                        {blueprintActiveTab === 'continuity' && (
                            <div className="space-y-5">
                                <BlueprintContinuityEditState
                                    sceneBlueprintDraft={sceneBlueprintDraft}
                                    setSceneBlueprintDraft={setSceneBlueprintDraft}
                                />
                                <BlueprintContinuityEditPlans
                                    sceneBlueprintDraft={sceneBlueprintDraft}
                                    setSceneBlueprintDraft={setSceneBlueprintDraft}
                                />
                            </div>
                        )}
                    </div>
                ) : (
                    /* View Mode (Every Field Always Visible & Directly Editable) */
                    <div className="space-y-4">
                        <BlueprintViewCoreTabs
                            selectedSequence={selectedSequence}
                            selectedScene={selectedScene}
                            currentScene={currentScene}
                            allModalityNames={allModalityNames}
                            parsedVS={parsedVS}
                            blueprintActiveTab={blueprintActiveTab}
                            updateSceneBlueprint={updateSceneBlueprint}
                            openEditModal={openEditModal}
                        />
                        {blueprintActiveTab === 'continuity' && (
                            <div className="space-y-5">
                                <BlueprintViewContinuityScene
                                    selectedSequence={selectedSequence}
                                    selectedScene={selectedScene}
                                    currentScene={currentScene}
                                    enterBlueprintEditMode={enterBlueprintEditMode}
                                    updateSceneBlueprint={updateSceneBlueprint}
                                    openEditModal={openEditModal}
                                />
                                <BlueprintViewContinuityCast
                                    selectedSequence={selectedSequence}
                                    selectedScene={selectedScene}
                                    currentScene={currentScene}
                                    activeStates={activeStates}
                                    enterBlueprintEditMode={enterBlueprintEditMode}
                                    updateSceneBlueprint={updateSceneBlueprint}
                                    updateCharacterStateForScene={updateCharacterStateForScene}
                                    openEditModal={openEditModal}
                                />
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
};
