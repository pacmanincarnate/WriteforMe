import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import importX from 'eslint-plugin-import-x';
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript';
import boundaries from 'eslint-plugin-boundaries';

export default tseslint.config(
    {
        ignores: ['dist/**', 'dist-singlefile/**', 'node_modules/**', 'scratch/**', 'tests/e2e/**']
    },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    {
        files: ['src/**/*.{ts,tsx,js,jsx}', 'tests/unit/**/*.{ts,tsx,js,jsx}'],
        plugins: {
            'import-x': importX,
            boundaries
        },
        settings: {
            'import-x/resolver-next': [
                createTypeScriptImportResolver({
                    alwaysTryTypes: true,
                    project: './tsconfig.json'
                })
            ],
            'boundaries/files': [
                { pattern: ['src/main.tsx', 'src/App.tsx', 'src/windowApi.ts', 'src/sw.ts'], category: 'entry' }
            ],
            'boundaries/elements': [
                { type: 'ui', pattern: ['src/views/**', 'src/components/**', 'src/hooks/**'] },
                { type: 'stores', pattern: ['src/stores/**'] },
                { type: 'pipeline', pattern: ['src/pipeline/**', 'src/services/bridge/**'] },
                { type: 'services', pattern: ['src/services/**'] },
                { type: 'domain', pattern: ['src/domain/**'] },
                { type: 'foundation', pattern: ['src/prompts/**', 'src/config/**', 'src/utils/**', 'src/types/**', 'src/compat/**'] }
            ]
        },
        rules: {
            // Phase 0 guardrail: warn above 500 lines; upgraded to 'error' per folder as
            // modularization phases land (plan: 500-line-modularization-and-naming.md).
            'max-lines': ['warn', { max: 500, skipBlankLines: false, skipComments: false }],
            'import-x/no-cycle': ['error', { maxDepth: 10 }],
            'boundaries/dependencies': [
                'error',
                {
                    default: 'disallow',
                    policies: [
                        {
                            from: { file: { categories: 'entry' } },
                            allow: [
                                { to: { element: { type: ['ui', 'stores', 'pipeline', 'services', 'domain', 'foundation'] } } },
                                { to: { file: { categories: 'entry' } } }
                            ]
                        },
                        { from: { element: { type: 'ui' } }, allow: [{ to: { element: { type: ['ui', 'stores', 'pipeline', 'services', 'domain', 'foundation'] } } }] },
                        { from: { element: { type: 'stores' } }, allow: [{ to: { element: { type: ['stores', 'services', 'domain', 'foundation'] } } }] },
                        { from: { element: { type: 'pipeline' } }, allow: [{ to: { element: { type: ['pipeline', 'stores', 'services', 'domain', 'foundation'] } } }] },
                        { from: { element: { type: 'services' } }, allow: [{ to: { element: { type: ['services', 'domain', 'foundation'] } } }] },
                        { from: { element: { type: 'domain' } }, allow: [{ to: { element: { type: ['domain', 'foundation'] } } }] },
                        { from: { element: { type: 'foundation' } }, allow: [{ to: { element: { type: 'foundation' } } }] }
                    ]
                }
            ]
        }
    },
    {
        // The domain layer is pure logic: anything it needs from the running app (LLM entry point,
        // live story, encoders) is passed in or registered through an explicit setter, never read
        // off `window`.
        files: ['src/domain/**/*.ts'],
        rules: {
            'no-restricted-globals': [
                'error',
                { name: 'window', message: 'src/domain must not read window; inject the dependency instead.' }
            ]
        }
    },
    {
        files: ['src/prompts/tiers/**/*.ts'],
        rules: {
            'no-useless-escape': 'off'
        }
    },
    {
        // Phase 0 guardrail: files already above the 500-line budget are grandfathered
        // (rule off) until their modularization phase splits them. Shrink this list as
        // phases land; Phase 8 deletes it and flips max-lines to 'error'.
        files: [
            'src/App.tsx',
            'src/components/cards/CharacterCard.tsx',
            'src/components/cards/SceneRow.tsx',
            'src/components/cover/StylizedBlankCover.tsx',
            'src/components/layout/StudioSidebar.tsx',
            'src/hooks/useAudioProduction.ts',
            'src/hooks/useModelCatalog.ts',
            'src/hooks/useReaderController.ts',
            'src/hooks/useStoryImages.ts',
            'src/hooks/useTtsPlayback.ts',
            'src/hooks/useVoiceManagement.ts',
            'src/pipeline/aiDispatch.ts',
            'src/pipeline/arcAndActs.ts',
            'src/pipeline/autopilot.ts',
            'src/pipeline/continuityPipeline.ts',
            'src/pipeline/directiveExecutor.ts',
            'src/pipeline/directivePlanner.ts',
            'src/pipeline/editorialHarness.ts',
            'src/pipeline/escalation.ts',
            'src/pipeline/initStory.ts',
            'src/pipeline/lorePipeline.ts',
            'src/pipeline/proseContext.ts',
            'src/pipeline/prosePipeline.ts',
            'src/pipeline/sceneBlueprints.ts',
            'src/pipeline/storySoFar.ts',
            'src/stores/useSettingsStore.ts',
            'src/stores/useUiStore.ts',
            'src/views/dashboard/DashboardEpistemicPanel.tsx',
            'src/views/dashboard/DashboardFolioSidebar.tsx',
            'src/views/dashboard/DashboardView.tsx',
            'src/views/directive/DirectiveActionCard.tsx',
            'src/views/directive/DirectiveView.tsx',
            'src/views/editorial/EditorialView.tsx',
            'src/views/logs/LogsView.tsx',
            'src/views/pipeline/PipelineAudioMode.tsx',
            'src/views/pipeline/PipelineNovelMode.tsx',
            'src/views/reader/ReaderAudioPlayer.tsx',
            'src/views/reader/ReaderView.tsx',
            'src/views/relationships/RelationshipsView.tsx',
            'src/views/settings/SettingsAudioDramaTab.tsx',
            'src/views/settings/SettingsModelsTab.tsx',
            'src/views/settings/SettingsPipelineTab.tsx',
            'src/views/structure/StructureView.tsx',
            'src/views/writer/PassageSelectionPopover.tsx',
            'src/views/writer/WriterBlueprintPane.tsx',
            'src/views/writer/WriterManuscriptPane.tsx',
            'src/views/writer/WriterView.tsx',
            'tests/unit/bridge-mcp.test.tsx',
            'tests/unit/cast-history-timeline.test.ts',
            'tests/unit/character-canonical-migration.test.ts',
            'tests/unit/character-field-utilization.test.ts',
            'tests/unit/domain-audio.test.ts',
            'tests/unit/domain-continuity.test.ts',
            'tests/unit/domain-series.test.ts',
            'tests/unit/passage-rewrite.test.tsx',
            'tests/unit/pipeline-core-orchestrators.test.ts',
            'tests/unit/pipeline-directive-editorial.test.ts',
            'tests/unit/pipeline-dispatch-context-world.test.ts',
            'tests/unit/pipeline-story-structure.test.ts',
            'tests/unit/prompt-single-injection.test.ts',
            'tests/unit/services-audio.test.ts',
            'tests/unit/services-images-export-retrieval.test.ts',
            'tests/unit/services-llm.test.ts',
            'tests/unit/updates.test.tsx',
            'tests/unit/views-reader-logs.test.tsx',
            'tests/unit/views-settings.test.tsx',
            'tests/unit/views-writer-pipeline.test.tsx',
        ],
        rules: { 'max-lines': 'off' }
    }
);
