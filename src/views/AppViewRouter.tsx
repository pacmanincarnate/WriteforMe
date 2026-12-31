/**
 * @module views/AppViewRouter
 * Phase 7b: the app's view router — the <main> workspace and every view
 * branch, delegated to the area hosts. Lifted verbatim out of src/App.tsx.
 *
 * Pure props forwarding: the domain composer results and the handful of
 * App-local extras arrive as props; nothing here reads stores or publishes
 * globals. The eight small catalog branches live inside CatalogAreaView —
 * the view branches are mutually exclusive, and WriterView/PipelineView/
 * SettingsView gate on `view` internally, so branch order stays observable.
 */

import { BackToTop } from '@/components';
import { useOpensAtTop, useSceneToShow } from '@/hooks';
import { useRef, type RefObject } from 'react';
import type { UseAudioDomainResult, UseGenerationStatusResult, UseMcpBridgeResult, UseOrchestrationDomainResult, UsePipelineDomainResult, UseReaderDomainResult, UseShellDomainResult, UseStoryDomainResult } from '@/hooks';
import { CatalogAreaView } from './areas/CatalogAreaView';
import { DashboardAreaView } from './areas/DashboardAreaView';
import { DirectiveAreaView } from './areas/DirectiveAreaView';
import { PipelineAreaView } from './areas/PipelineAreaView';
import { ReaderAreaView } from './areas/ReaderAreaView';
import { SettingsAreaView } from './areas/SettingsAreaView';
import { StructureAreaView } from './areas/StructureAreaView';
import { WriterAreaView } from './areas/WriterAreaView';

export interface AppViewRouterProps {
    storyDomain: UseStoryDomainResult;
    pipelineDomain: UsePipelineDomainResult;
    shellDomain: UseShellDomainResult;
    readerDomain: UseReaderDomainResult;
    audioDomain: UseAudioDomainResult;
    orchestrationDomain: UseOrchestrationDomainResult;
    generation: UseGenerationStatusResult;
    mcpBridge: UseMcpBridgeResult;
    /** App-local residue (documented 7a/7b): handlers + refs that live in no composer. */
    coverUploadInputRef: RefObject<HTMLInputElement>;
    clearImportedLore: () => void;
    handleRunHarnessInspectorTool: () => void;
    loreInputRef: RefObject<HTMLInputElement>;
    requestSceneWeaving: (seqIdx?: unknown) => void;
    requestSequenceWeaving: (actNumber?: number) => void;
}

export function AppViewRouter(props: AppViewRouterProps) {
    const {
        storyDomain, pipelineDomain, shellDomain, readerDomain, audioDomain,
        orchestrationDomain, generation, mcpBridge, coverUploadInputRef, clearImportedLore,
        handleRunHarnessInspectorTool, loreInputRef, requestSceneWeaving, requestSequenceWeaving
    } = props;
    const { view, settingsTab, selectedSequence, selectedScene } = shellDomain;
    const mainRef = useRef<HTMLElement>(null);
    const part = view === 'settings' ? settingsTab : view === 'writer' ? `${selectedSequence}-${selectedScene}` : '';
    useOpensAtTop(mainRef, `${view} ${part}`);
    useSceneToShow({ ...shellDomain, story: storyDomain.story, activeStoryId: storyDomain.activeStoryId });

    return (
        <main ref={mainRef} className={`flex-1 overflow-y-auto overflow-x-hidden ${view === 'reader' ? 'p-0 overflow-hidden' : 'p-4 md:p-8'}`}>
            <BackToTop />
            {view === 'reader' && (
                <ReaderAreaView
                    storyDomain={storyDomain}
                    shellDomain={shellDomain}
                    readerDomain={readerDomain}
                    audioDomain={audioDomain}
                    generation={generation}
                />
            )}

            <CatalogAreaView
                storyDomain={storyDomain}
                pipelineDomain={pipelineDomain}
                shellDomain={shellDomain}
                readerDomain={readerDomain}
                audioDomain={audioDomain}
                orchestrationDomain={orchestrationDomain}
                generation={generation}
                clearImportedLore={clearImportedLore}
                handleRunHarnessInspectorTool={handleRunHarnessInspectorTool}
                loreInputRef={loreInputRef}
            />

            {view === 'dashboard' && (
                <DashboardAreaView
                    storyDomain={storyDomain}
                    pipelineDomain={pipelineDomain}
                    shellDomain={shellDomain}
                    readerDomain={readerDomain}
                    audioDomain={audioDomain}
                    orchestrationDomain={orchestrationDomain}
                    generation={generation}
                    coverUploadInputRef={coverUploadInputRef}
                />
            )}

            {view === 'directive' && (
                <DirectiveAreaView
                    storyDomain={storyDomain}
                    pipelineDomain={pipelineDomain}
                    shellDomain={shellDomain}
                    orchestrationDomain={orchestrationDomain}
                    generation={generation}
                />
            )}

            {(view === 'structure' || view === 'board' || view === 'sequence_dashboard' || view === 'chapter_dashboard') && (
                <StructureAreaView
                    storyDomain={storyDomain}
                    shellDomain={shellDomain}
                    readerDomain={readerDomain}
                    audioDomain={audioDomain}
                    orchestrationDomain={orchestrationDomain}
                    generation={generation}
                    requestSceneWeaving={requestSceneWeaving}
                    requestSequenceWeaving={requestSequenceWeaving}
                />
            )}

            <WriterAreaView
                storyDomain={storyDomain}
                pipelineDomain={pipelineDomain}
                shellDomain={shellDomain}
                readerDomain={readerDomain}
                audioDomain={audioDomain}
                orchestrationDomain={orchestrationDomain}
                generation={generation}
            />

            <PipelineAreaView
                storyDomain={storyDomain}
                shellDomain={shellDomain}
                readerDomain={readerDomain}
                audioDomain={audioDomain}
                orchestrationDomain={orchestrationDomain}
                generation={generation}
            />

            <SettingsAreaView
                storyDomain={storyDomain}
                pipelineDomain={pipelineDomain}
                shellDomain={shellDomain}
                audioDomain={audioDomain}
                orchestrationDomain={orchestrationDomain}
                generation={generation}
                mcpBridge={mcpBridge}
            />
        </main>
    );
}