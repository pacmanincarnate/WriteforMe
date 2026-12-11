/**
 * @module views/settings/SettingsPipelineTab
 * Pipeline Settings tab (`settingsTab === 'pipeline'`): MCP bridge, pipeline verification passes,
 * narrative pacing lenses & custom mode library, and AI Slop & Naming Audit.
 */

import React from 'react';
import { DEFAULT_SLOP_CONFIG } from '@/domain/slop';
import { SettingsAutopilotLimits } from './SettingsAutopilotLimits';
import { SettingsFeatureOptions } from './SettingsFeatureOptions';
import { SettingsPipelineCustomModes } from './SettingsPipelineCustomModes';
import { SettingsPipelineMcpBridge } from './SettingsPipelineMcpBridge';
import { SettingsPipelineReviewAgents } from './SettingsPipelineReviewAgents';
import { SettingsPipelineSlopCore } from './SettingsPipelineSlopCore';
import { SettingsPipelineSlopGroups } from './SettingsPipelineSlopGroups';
import type { SlopSeverity } from '@/types';
import type { SettingsPipelineTabProps } from './settingsTypes';

export const SettingsPipelineTab: React.FC<SettingsPipelineTabProps> = ({
    enableMcpBridge,
    setEnableMcpBridge,
    isMcpConnected,
    setMcpRetryTrigger,
    enableReview,
    setEnableReview,
    enableStylePolish,
    setEnableStylePolish,
    enableEditorialHarnessAutopilot,
    setEnableEditorialHarnessAutopilot,
    enableNarrativeLenses,
    setEnableNarrativeLenses,
    customModes,
    editingModeId,
    newModeId,
    setNewModeId,
    newModeContext,
    setNewModeContext,
    newModeIcon,
    newModePrompt,
    setNewModePrompt,
    setIsIconPickerOpen,
    handleStartEditCustomMode,
    handleDeleteCustomMode,
    handleSaveCustomMode,
    handleCancelEditCustomMode,
    slopConfig,
    setSlopConfig,
    bannedPhrases,
    slopSearchQuery,
    setSlopSearchQuery,
    expandedSlopGroups,
    setExpandedSlopGroups,
    expandedSlopCategories,
    setExpandedSlopCategories,
    newBannedPhraseInput,
    setNewBannedPhraseInput,
    newCategoryItemInputs,
    setNewCategoryItemInputs,
    handleSetSlopCategorySeverity,
    handleAddBannedPhrase,
    handleAddSlopCategoryItem,
    handleRemoveSlopCategoryItem,
    handleImportSlopJson,
    handleExportSlopJson,
    handleResetSlopConfig,
    requestConfirm,
    showToast
}) => {
    const setEmDashMode = (mode: 'off' | 'density' | 'strict') => {
        const mappedSev: SlopSeverity = mode === 'off' ? 'off' : mode === 'strict' ? 'hard' : 'flag';
        setSlopConfig((prev) => ({
            ...(prev || DEFAULT_SLOP_CONFIG),
            emDashMode: mode,
            categorySeverities: { ...(prev?.categorySeverities || {}), em_dash: mappedSev }
        }));
    };

    return (
        <div className="bg-surface p-6 md:p-8 rounded-2xl border border-edge space-y-6 shadow-sm animate-fade-in">
            {/* Antigravity MCP Bridge Toggle */}
            <SettingsPipelineMcpBridge
                enableMcpBridge={enableMcpBridge}
                setEnableMcpBridge={setEnableMcpBridge}
                isMcpConnected={isMcpConnected}
                setMcpRetryTrigger={setMcpRetryTrigger}
            />

            {/* Pipeline Review Agents: Off / Flag / Auto-Fix */}
            <SettingsPipelineReviewAgents
                enableReview={enableReview}
                setEnableReview={setEnableReview}
            />

            {/* Style & Sensory Polish Toggle */}
            <div className="flex items-center justify-between p-4 bg-inset border border-edge-strong rounded-xl">
                <div className="space-y-0.5 pr-4">
                    <span className="text-xs font-bold text-ink-900 uppercase tracking-wider font-mono">
                        Style &amp; Sensory Polish Pass
                    </span>
                    <p className="text-xs text-ink-500">
                        When toggled on, runs an additional Phase 4B writing pass to elevate sentence melody and weave
                        sensory anchors. Increases cost/time per scene.
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() => setEnableStylePolish(!enableStylePolish)}
                    className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors ${
                        enableStylePolish ? 'bg-btn' : 'bg-mist-300'
                    }`}
                    aria-label="Toggle Style & Sensory Polish Pass"
                >
                    <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-surface transition-transform shadow-sm ${
                            enableStylePolish ? 'translate-x-6' : 'translate-x-1'
                        }`}
                    />
                </button>
            </div>

            <SettingsFeatureOptions />

            <SettingsAutopilotLimits />

            {/* Autonomous Editorial Harness (Post-Drafting CI/CD) Toggle */}
            <div className="flex items-center justify-between p-4 bg-inset border border-edge-strong rounded-xl">
                <div className="space-y-0.5 pr-4">
                    <span className="text-xs font-bold text-ink-900 uppercase tracking-wider font-mono">
                        Autonomous Editorial Harness (Post-Drafting CI/CD)
                    </span>
                    <p className="text-xs text-ink-500">
                        When toggled on, Continuous Autopilot automatically runs the 5-Phase Autonomous Novel Review
                        &amp; 3-Wave Surgical Revision Harness (Voice DNA, Layer 0 Blind Reader, 11-Tool Investigator,
                        Adversarial Tribunal, &amp; 4-Gate Literary CI/CD) once all sequences and scenes are drafted.
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() => setEnableEditorialHarnessAutopilot(!enableEditorialHarnessAutopilot)}
                    className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors ${
                        enableEditorialHarnessAutopilot ? 'bg-btn' : 'bg-mist-300'
                    }`}
                    aria-label="Toggle Autonomous Editorial Harness on Autopilot"
                >
                    <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-surface transition-transform shadow-sm ${
                            enableEditorialHarnessAutopilot ? 'translate-x-6' : 'translate-x-1'
                        }`}
                    />
                </button>
            </div>

            {/* Custom Narrative Modes Section */}
            <SettingsPipelineCustomModes
                enableNarrativeLenses={enableNarrativeLenses}
                setEnableNarrativeLenses={setEnableNarrativeLenses}
                customModes={customModes}
                editingModeId={editingModeId}
                newModeId={newModeId}
                setNewModeId={setNewModeId}
                newModeContext={newModeContext}
                setNewModeContext={setNewModeContext}
                newModeIcon={newModeIcon}
                newModePrompt={newModePrompt}
                setNewModePrompt={setNewModePrompt}
                setIsIconPickerOpen={setIsIconPickerOpen}
                handleStartEditCustomMode={handleStartEditCustomMode}
                handleDeleteCustomMode={handleDeleteCustomMode}
                handleSaveCustomMode={handleSaveCustomMode}
                handleCancelEditCustomMode={handleCancelEditCustomMode}
                showToast={showToast}
            />

            {/* AI Slop & Naming Audit Manager (2D) */}
            <div className="pt-6 border-t border-edge-strong space-y-4" data-testid="slop-settings-manager">
                {/* Header: name and file actions on one row, the explanation underneath at full width */}
                <SettingsPipelineSlopCore
                    slopConfig={slopConfig}
                    setSlopConfig={setSlopConfig}
                    slopSearchQuery={slopSearchQuery}
                    setSlopSearchQuery={setSlopSearchQuery}
                    handleImportSlopJson={handleImportSlopJson}
                    handleExportSlopJson={handleExportSlopJson}
                    handleResetSlopConfig={handleResetSlopConfig}
                    requestConfirm={requestConfirm}
                    bannedPhrases={bannedPhrases}
                    setEmDashMode={setEmDashMode}
                />

                {/* Grouped Category Accordions */}
                <SettingsPipelineSlopGroups
                    expandedSlopGroups={expandedSlopGroups}
                    setExpandedSlopGroups={setExpandedSlopGroups}
                    expandedSlopCategories={expandedSlopCategories}
                    setExpandedSlopCategories={setExpandedSlopCategories}
                    newBannedPhraseInput={newBannedPhraseInput}
                    setNewBannedPhraseInput={setNewBannedPhraseInput}
                    newCategoryItemInputs={newCategoryItemInputs}
                    setNewCategoryItemInputs={setNewCategoryItemInputs}
                    handleAddBannedPhrase={handleAddBannedPhrase}
                    handleAddSlopCategoryItem={handleAddSlopCategoryItem}
                    handleRemoveSlopCategoryItem={handleRemoveSlopCategoryItem}
                    bannedPhrases={bannedPhrases}
                    slopConfig={slopConfig}
                    slopSearchQuery={slopSearchQuery}
                    handleSetSlopCategorySeverity={handleSetSlopCategorySeverity}
                    setEmDashMode={setEmDashMode}
                />
            </div>
        </div>
    );
};
