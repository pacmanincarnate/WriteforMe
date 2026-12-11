/**
 * @module views/writer/WriterManuscriptPane
 * Manuscript workspace pane: Dramatic Beats drawer, Slop Audit drawer,
 * scene illustrations, inline serif editor, and formatted prose canvas.
 */

import React from 'react';
import { ManuscriptBeatsSection } from './ManuscriptBeatsSection';
import { ManuscriptProseArea } from './ManuscriptProseArea';
import type { WriterManuscriptPaneProps } from './writerTypes';

export const WriterManuscriptPane: React.FC<WriterManuscriptPaneProps> = ({
    isVisible,
    writerBeatKey,
    selectedSequence,
    selectedScene,
    story,
    storyRef,
    setStory,
    isInspectorMode,
    collapsedBeats,
    toggleBeats,
    expandedBeatAnalysis,
    toggleBeatAnalysis,
    loading,
    loadingImages,
    loadedImages,
    isRunningManualSlopClean,
    writerSlopAudit,
    slopAuditDrawerOpen,
    setSlopAuditDrawerOpen,
    slopAuditFilter,
    setSlopAuditFilter,
    slopAllowlistExpanded,
    setSlopAllowlistExpanded,
    isEditingProseInline,
    setIsEditingProseInline,
    inlineProseDraft,
    setInlineProseDraft,
    handleAutoGenerateScene,
    handleAddBeat,
    handleBeatChange,
    handleDeleteBeat,
    generateSceneImage,
    generateBeatImage,
    deleteSceneImage,
    deleteBeatImage,
    handleRunManualSlopClean,
    handleRewritePassage,
    handleAddStoryAllowlistItem,
    handleRemoveStoryAllowlistItem,
    openEditModal,
    openCritiqueModal,
    showToast
}) => {
    return (
        <div className={isVisible ? 'block min-w-0' : 'hidden'}>
            <div className="space-y-4">
                <ManuscriptBeatsSection
                    story={story}
                    writerBeatKey={writerBeatKey}
                    toggleBeats={toggleBeats}
                    collapsedBeats={collapsedBeats}
                    expandedBeatAnalysis={expandedBeatAnalysis}
                    toggleBeatAnalysis={toggleBeatAnalysis}
                    isInspectorMode={isInspectorMode}
                    selectedSequence={selectedSequence}
                    selectedScene={selectedScene}
                    loading={loading}
                    loadingImages={loadingImages}
                    loadedImages={loadedImages}
                    handleBeatChange={handleBeatChange}
                    handleDeleteBeat={handleDeleteBeat}
                    generateBeatImage={generateBeatImage}
                    handleAddBeat={handleAddBeat}
                    setStory={setStory}
                    deleteBeatImage={deleteBeatImage}
                    openEditModal={openEditModal}
                />
                <ManuscriptProseArea
                    story={story}
                    writerBeatKey={writerBeatKey}
                    selectedSequence={selectedSequence}
                    selectedScene={selectedScene}
                    setStory={setStory}
                    storyRef={storyRef}
                    isEditingProseInline={isEditingProseInline}
                    setIsEditingProseInline={setIsEditingProseInline}
                    inlineProseDraft={inlineProseDraft}
                    setInlineProseDraft={setInlineProseDraft}
                    loading={loading}
                    loadingImages={loadingImages}
                    loadedImages={loadedImages}
                    writerSlopAudit={writerSlopAudit}
                    slopAuditFilter={slopAuditFilter}
                    setSlopAuditDrawerOpen={setSlopAuditDrawerOpen}
                    generateSceneImage={generateSceneImage}
                    handleRewritePassage={handleRewritePassage}
                    handleAutoGenerateScene={handleAutoGenerateScene}
                    deleteSceneImage={deleteSceneImage}
                    isRunningManualSlopClean={isRunningManualSlopClean}
                    slopAuditDrawerOpen={slopAuditDrawerOpen}
                    setSlopAuditFilter={setSlopAuditFilter}
                    slopAllowlistExpanded={slopAllowlistExpanded}
                    setSlopAllowlistExpanded={setSlopAllowlistExpanded}
                    handleRunManualSlopClean={handleRunManualSlopClean}
                    handleAddStoryAllowlistItem={handleAddStoryAllowlistItem}
                    handleRemoveStoryAllowlistItem={handleRemoveStoryAllowlistItem}
                    openCritiqueModal={openCritiqueModal}
                    showToast={showToast}
                />
            </div>
        </div>
    );
};
