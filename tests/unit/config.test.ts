import { describe, expect, it } from 'vitest';
import {
    APP_VERSION,
    BANNED_CHARACTER_NAMES,
    PREMISE_AUTHORS,
    PREMISE_GENRES,
    PREMISE_HOOKS,
    PREMISE_MOODS,
    PREMISE_THEMES,
    DEFAULT_API_TIMEOUT_SEC,
    DEFAULT_AUDIO_DRAMA_SETTINGS,
    DEFAULT_BANNED_PHRASES,
    DEFAULT_GEMINI_IMAGE_MODELS,
    DEFAULT_IMAGE_STYLES,
    DEFAULT_LLM_MODELS,
    DEFAULT_READER_SETTINGS,
    DEFAULT_SAVED_MODELS,
    DEFAULT_SERVICE_URLS,
    ELEVENLABS_VOICES,
    GEMINI_PREBUILT_VOICES,
    IMAGE_STYLE_CATEGORIES,
    KOKORO_VOICES,
    KOKORO_VOICE_GROUPS,
    LOCAL_PORTS,
    NARRATIVE_ACTS,
    NARRATIVE_MODES,
    NARRATIVE_MODE_CATEGORIES,
    NARRATIVE_MODE_ICONS,
    NARRATIVE_SEQUENCES,
    STORAGE_KEYS,
    STRUCTURAL_MODALITIES,
    TTS_PIPELINE_TIERS,
    VIEW_LABELS,
    appendImageStylePrompt,
    formatActiveActAndSequenceXml,
    formatModalityHand,
    groupNarrativeModesForSelect,
    inferNarrativeModeForScene,
    migrateAudioDramaSettings,
    resolveNarrativeActForSequence,
    resolveNarrativeModeId,
    resolveNarrativeSequenceForIndex,
    resolveStoredApiTimeout
} from '@/config';

describe('Config Banks & Audio Settings Migration', () => {
    it('exports complete voice catalogs and migrates legacy audio drama settings cleanly', () => {
        expect(KOKORO_VOICES.length).toBeGreaterThanOrEqual(29);
        expect(KOKORO_VOICE_GROUPS).toHaveLength(5);
        expect(TTS_PIPELINE_TIERS).toHaveLength(5);
        expect(TTS_PIPELINE_TIERS.map((t) => t.id)).toEqual([
            'system',
            'kokoro',
            'breeze',
            'drama3_lines',
            'hybrid'
        ]);
        expect(ELEVENLABS_VOICES).toHaveLength(21);
        expect(GEMINI_PREBUILT_VOICES).toHaveLength(30);

        const migrated = migrateAudioDramaSettings({
            backend: 'audiocpp',
            audioCppUrl: 'http://127.0.0.1:8081',
            breezeModelId: 'breeze_director',
            dramaCpuExpertLayers: 99,
            mossModelId: 'legacy'
        });
        expect(migrated.pipelineTier).toBe(4);
        expect(migrated.backend).toBe('hybrid');
        expect(migrated.audioCppUrl).toBe('http://127.0.0.1:8080');
        expect(migrated.breezeModelId).toBe('breeze-tts');
        expect(migrated.dramaCpuExpertLayers).toBe(40);
        expect('mossModelId' in migrated).toBe(false);
        expect(DEFAULT_AUDIO_DRAMA_SETTINGS.pipelineTier).toBe(4);
        expect(DEFAULT_AUDIO_DRAMA_SETTINGS.dramaAudioTemperature).toBe(1.0);
        expect(DEFAULT_AUDIO_DRAMA_SETTINGS.dramaAudioTopP).toBe(0.9);
        expect(DEFAULT_AUDIO_DRAMA_SETTINGS.dramaAudioTopK).toBe(30);
        expect(migrated.dramaAudioTemperature).toBe(1.0);

        const migratedLegacyHybrid = migrateAudioDramaSettings({
            pipelineTier: 3,
            backend: 'hybrid'
        });
        expect(migratedLegacyHybrid.pipelineTier).toBe(4);
        expect(migratedLegacyHybrid.backend).toBe('hybrid');

        const migratedDrama3LinesByBackend = migrateAudioDramaSettings({
            backend: 'drama3_lines'
        });
        expect(migratedDrama3LinesByBackend.pipelineTier).toBe(3);
        expect(migratedDrama3LinesByBackend.backend).toBe('drama3_lines');

        const migratedDrama3LinesByTier = migrateAudioDramaSettings({
            pipelineTier: 3
        });
        expect(migratedDrama3LinesByTier.pipelineTier).toBe(3);
        expect(migratedDrama3LinesByTier.backend).toBe('drama3_lines');

        const migratedLegacyDefault = migrateAudioDramaSettings({ dramaAudioTemperature: 0.9 });
        expect(migratedLegacyDefault.dramaAudioTemperature).toBe(1.0);

        const preservedCustomTemp = migrateAudioDramaSettings({ dramaAudioTemperature: 0.85 });
        expect(preservedCustomTemp.dramaAudioTemperature).toBe(0.85);
    });

    it('infers narrative modes and formats structural modality hands', () => {
        const expectedIds = [
            'BASELINE_NEUTRAL',
            'MONTAGE_SUMMARY',
            'QUIET_SLICE_OF_LIFE',
            'KINETIC_ACTION',
            'ATMOSPHERIC_SUSPENSE',
            'GRAND_SCALE',
            'COVER_AND_BLUFF',
            'CRAFT_AND_PROCESS',
            'VERBAL_SPARRING',
            'SOCIAL_INTRIGUE',
            'LIGHTHEARTED',
            'PROCEDURAL_MYSTERY',
            'WORLD_BUILDING',
            'ENVIRONMENTAL_IMMERSION',
            'WONDER_AND_DISCOVERY',
            'UNCERTAINTY',
            'REFLECTION',
            'MORAL_DILEMMA',
            'EMOTIONAL_RUPTURE',
            'ALTERED_STATE',
            'RELATIONAL',
            'BUILDING_ROMANCE',
            'INTIMACY_COORDINATOR'
        ];
        expect(Object.keys(NARRATIVE_MODES)).toHaveLength(23);
        expect(Object.keys(NARRATIVE_MODES)).toEqual(expectedIds);
        for (const retiredId of ['ORGANIC_EXPOSITION', 'REVELATION', 'CATHARTIC_INTIMACY']) {
            expect(NARRATIVE_MODES[retiredId]).toBeUndefined();
        }
        for (const id of expectedIds) {
            const def = NARRATIVE_MODES[id];
            expect(NARRATIVE_MODE_CATEGORIES).toContain(def.category);
            expect(def.context.trim().length).toBeGreaterThan(20);
            if (id === 'BASELINE_NEUTRAL') {
                expect(def.prompt).toBe('');
            } else {
                expect(def.prompt.trim().length).toBeGreaterThan(80);
            }
            expect(NARRATIVE_MODE_ICONS[id]).toBeTruthy();
        }
        for (const boundaryId of [
            'BUILDING_ROMANCE',
            'ATMOSPHERIC_SUSPENSE',
            'VERBAL_SPARRING',
            'WORLD_BUILDING',
            'WONDER_AND_DISCOVERY',
            'UNCERTAINTY',
            'INTIMACY_COORDINATOR'
        ]) {
            expect(NARRATIVE_MODES[boundaryId].boundaryNote).toBeTruthy();
        }

        expect(Object.keys(STRUCTURAL_MODALITIES)).toHaveLength(16);
        expect(STRUCTURAL_MODALITIES.PLAYFUL_ESCALATION.category).toBe('Interpersonal Dynamics');
        expect(STRUCTURAL_MODALITIES.WARM_RAPPORT.category).toBe('Interpersonal Dynamics');
        expect(STRUCTURAL_MODALITIES.SHARED_CRAFT_AND_CURIOSITY.category).toBe('Internal Mechanics');
        expect(STRUCTURAL_MODALITIES.HOPEFUL_MOMENTUM.category).toBe('Internal Mechanics');
        expect(STRUCTURAL_MODALITIES.QUIET_DOMESTICITY.category).toBe('Environmental Mechanics');
        expect(inferNarrativeModeForScene({ goal: 'Interrogate the suspect in verbal sparring' })).toBe('VERBAL_SPARRING');
        expect(inferNarrativeModeForScene({ title: 'Quiet morning' })).toBe('REFLECTION');
        expect(inferNarrativeModeForScene({ title: 'Breakfast at the diner' })).toBe('BASELINE_NEUTRAL');
        expect(inferNarrativeModeForScene({ title: 'Evening shadows at the tea shop', scene_events: 'Sharing a meal during a calm breather of domestic normalcy.' })).toBe('QUIET_SLICE_OF_LIFE');
        expect(inferNarrativeModeForScene({ scene_events: 'Playful banter and absurd comedy while hiding a surprise cake.' })).toBe('LIGHTHEARTED');
        expect(inferNarrativeModeForScene({ scene_events: 'Over the next few weeks, a time skip montage of training.' })).toBe('MONTAGE_SUMMARY');
        expect(inferNarrativeModeForScene({ scene_events: 'Sharing a meal during a calm breather of domestic normalcy.' })).toBe('QUIET_SLICE_OF_LIFE');
        expect(inferNarrativeModeForScene({ goal: 'Maintain a fragile cover and bluff past the checkpoint.' })).toBe('COVER_AND_BLUFF');
        expect(inferNarrativeModeForScene({ scene_events: 'Precise surgical repair of the cracked fuel manifold.' })).toBe('CRAFT_AND_PROCESS');
        expect(inferNarrativeModeForScene({ scene_events: 'Court politics at the royal gala behind polite etiquette.' })).toBe('SOCIAL_INTRIGUE');
        expect(inferNarrativeModeForScene({ scene_events: 'A raw confrontation and bitter breakup after betrayal.' })).toBe('EMOTIONAL_RUPTURE');
        expect(inferNarrativeModeForScene({ scene_events: 'Trapped in a fever dream and panic spiral.' })).toBe('ALTERED_STATE');
        expect(inferNarrativeModeForScene({ scene_events: 'A scientific breakthrough and sense of wonder at first contact.' })).toBe('WONDER_AND_DISCOVERY');
        expect(inferNarrativeModeForScene({ scene_events: 'She decides on her next action at the observatory.' })).toBe('BASELINE_NEUTRAL');
        expect(inferNarrativeModeForScene({ scene_events: 'They chart an alien star map over morning tea.' })).toBe('BASELINE_NEUTRAL');
        expect(inferNarrativeModeForScene({ scene_events: 'Their romance deepens into consensual physical intimacy.' })).toBe('INTIMACY_COORDINATOR');

        expect(resolveNarrativeModeId('CATHARTIC_INTIMACY', NARRATIVE_MODES)).toBe('INTIMACY_COORDINATOR');
        expect(resolveNarrativeModeId('ORGANIC_EXPOSITION', NARRATIVE_MODES)).toBe('BASELINE_NEUTRAL');
        expect(resolveNarrativeModeId('REVELATION', NARRATIVE_MODES)).toBe('EMOTIONAL_RUPTURE');
        expect(resolveNarrativeModeId('KINETIC_ACTION', NARRATIVE_MODES)).toBe('KINETIC_ACTION');

        const grouped = groupNarrativeModesForSelect({
            ...NARRATIVE_MODES,
            CUSTOM_NOIR: { id: 'CUSTOM_NOIR', context: 'Noir', prompt: 'Rain' }
        });
        expect(grouped.hasCategories).toBe(true);
        expect(grouped.grouped).toHaveLength(6);
        expect(grouped.uncategorized).toEqual(['CUSTOM_NOIR']);

        const hand = formatModalityHand(['SUBTEXTUAL_EVASION', 'CUSTOM_MODE']);
        expect(hand).toContain('[Interpersonal Dynamics: Subtextual Evasion]');
        expect(hand).toContain('[Structural Movement: CUSTOM_MODE]');

        const proseHand = formatModalityHand(['SUBTEXTUAL_EVASION', 'CUSTOM_MODE'], { proseMode: true });
        expect(proseHand).toContain('- Subtextual Evasion:');
        expect(proseHand).not.toContain('[Interpersonal Dynamics:');
        expect(proseHand).not.toContain('[Structural Movement:');
    });

    it('maps premise taxonomy, banned defaults, and view labels', () => {
        expect(PREMISE_GENRES).toHaveLength(14);
        expect(PREMISE_THEMES).toHaveLength(9);
        expect(PREMISE_MOODS).toHaveLength(32);
        expect(PREMISE_AUTHORS.length).toBeGreaterThanOrEqual(260);
        expect(PREMISE_HOOKS.length).toBeGreaterThanOrEqual(100);

        expect(DEFAULT_BANNED_PHRASES).toContain('ozone');
        expect(BANNED_CHARACTER_NAMES).toContain('Elara');
        expect(DEFAULT_READER_SETTINGS.fontFamily).toBe('Merriweather');
        expect(VIEW_LABELS.library).toBe('Bookshelf');

    });

    it('matches the root package.json version', async () => {
        const rootPkg = (await import('../../package.json')).default;
        expect(APP_VERSION).toBe(rootPkg.version);
        expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+/);
    });

    it('centralizes default models, local ports/service URLs, and storage keys without deprecated Gemini 2.5 defaults', () => {
        expect(DEFAULT_LLM_MODELS.gemini).toBe('gemini-3.8-flash');
        expect(DEFAULT_LLM_MODELS.openrouter).toBe('deepseek/deepseek-flash-latest');
        expect(DEFAULT_SAVED_MODELS).toContain('deepseek/deepseek-flash-latest');
        expect(DEFAULT_GEMINI_IMAGE_MODELS.some((m) => m.id === 'gemini-2.5-flash-image')).toBe(false);

        expect(DEFAULT_SERVICE_URLS.web).toBe(`http://localhost:${LOCAL_PORTS.web}`);
        expect(DEFAULT_SERVICE_URLS.koboldcpp).toBe(`http://localhost:${LOCAL_PORTS.koboldcpp}`);
        expect(DEFAULT_SERVICE_URLS.codexBridge).toBe(`http://localhost:${LOCAL_PORTS.codexBridge}`);
        expect(DEFAULT_SERVICE_URLS.claudeBridge).toBe(`http://localhost:${LOCAL_PORTS.claudeBridge}`);
        expect(DEFAULT_SERVICE_URLS.audioStudioBridge).toBe(`http://127.0.0.1:${LOCAL_PORTS.audioStudioBridge}`);
        expect(DEFAULT_SERVICE_URLS.audioCpp).toBe(`http://127.0.0.1:${LOCAL_PORTS.audioCpp}`);
        expect(DEFAULT_SERVICE_URLS.comfyui).toBe(`http://127.0.0.1:${LOCAL_PORTS.comfyui}`);
        expect(DEFAULT_SERVICE_URLS.mcpBridge).toBe(`ws://127.0.0.1:${LOCAL_PORTS.mcpBridge}`);

        const keyValues = Object.values(STORAGE_KEYS);
        expect(new Set(keyValues).size).toBe(keyValues.length);

        expect(DEFAULT_API_TIMEOUT_SEC).toBe(300);
        expect(resolveStoredApiTimeout(null, null)).toEqual({ value: 300, didMigrate: false });
        expect(resolveStoredApiTimeout('120', null)).toEqual({ value: 300, didMigrate: true });
        expect(resolveStoredApiTimeout('120', 'true')).toEqual({ value: 120, didMigrate: false });
        expect(resolveStoredApiTimeout('60', null)).toEqual({ value: 60, didMigrate: false });
        expect(resolveStoredApiTimeout('600', null)).toEqual({ value: 600, didMigrate: false });
        expect(resolveStoredApiTimeout('invalid', null)).toEqual({ value: 300, didMigrate: false });
        expect(resolveStoredApiTimeout('2', null)).toEqual({ value: 300, didMigrate: false });
    });

    it('defines 4 Act Functions, 8 Sequence Craft lenses, and dynamic Act 2A/2B routing', () => {
        expect(Object.keys(NARRATIVE_ACTS)).toEqual(['ACT_1', 'ACT_2A', 'ACT_2B', 'ACT_3']);
        expect(Object.keys(NARRATIVE_SEQUENCES)).toEqual([
            'SEQUENCE_1',
            'SEQUENCE_2',
            'SEQUENCE_3',
            'SEQUENCE_4',
            'SEQUENCE_5',
            'SEQUENCE_6',
            'SEQUENCE_7',
            'SEQUENCE_8'
        ]);
        for (const act of Object.values(NARRATIVE_ACTS)) {
            expect(act.context.trim().length).toBeGreaterThan(30);
            expect(act.prompt.trim().length).toBeGreaterThan(100);
        }
        for (const seq of Object.values(NARRATIVE_SEQUENCES)) {
            expect(seq.aiPitfallAddressed.trim().length).toBeGreaterThan(10);
            expect(seq.keyCraftElevation.trim().length).toBeGreaterThan(10);
            expect(seq.context.trim().length).toBeGreaterThan(30);
            expect(seq.prompt.trim().length).toBeGreaterThan(100);
        }
        const eightSeqs = [1, 1, 2, 2, 2, 2, 3, 3].map((parent_act, i) => ({
            number: i + 1,
            parent_act
        }));
        expect(eightSeqs.map((_, i) => resolveNarrativeActForSequence(i, eightSeqs).id)).toEqual([
            'ACT_1',
            'ACT_1',
            'ACT_2A',
            'ACT_2A',
            'ACT_2B',
            'ACT_2B',
            'ACT_3',
            'ACT_3'
        ]);
        expect(eightSeqs.map((_, i) => resolveNarrativeSequenceForIndex(i, eightSeqs).id)).toEqual([
            'SEQUENCE_1',
            'SEQUENCE_2',
            'SEQUENCE_3',
            'SEQUENCE_4',
            'SEQUENCE_5',
            'SEQUENCE_6',
            'SEQUENCE_7',
            'SEQUENCE_8'
        ]);

        const customTenSeqs = [1, 1, 2, 2, 2, 2, 2, 2, 3, 3].map((parent_act, i) => ({
            number: i + 1,
            parent_act
        }));
        expect(customTenSeqs.map((_, i) => resolveNarrativeActForSequence(i, customTenSeqs).id)).toEqual([
            'ACT_1',
            'ACT_1',
            'ACT_2A',
            'ACT_2A',
            'ACT_2A',
            'ACT_2B',
            'ACT_2B',
            'ACT_2B',
            'ACT_3',
            'ACT_3'
        ]);
        expect(resolveNarrativeSequenceForIndex(4, customTenSeqs).id).toBe('SEQUENCE_4');
        expect(resolveNarrativeSequenceForIndex(5, customTenSeqs).id).toBe('SEQUENCE_5');
        expect(resolveNarrativeSequenceForIndex(7, customTenSeqs).id).toBe('SEQUENCE_6');

        const overridden = [{ number: 1, parent_act: 1, narrative_act_id: 'ACT_2B', narrative_sequence_id: 'SEQUENCE_6' }];
        expect(resolveNarrativeActForSequence(0, overridden).id).toBe('ACT_2B');
        expect(resolveNarrativeSequenceForIndex(0, overridden).id).toBe('SEQUENCE_6');

        const layeredXml = formatActiveActAndSequenceXml(NARRATIVE_ACTS.ACT_2A, NARRATIVE_SEQUENCES.SEQUENCE_3, {
            sceneIndex: 1,
            totalScenes: 5
        });
        expect(layeredXml).toContain('<active_act_function>');
        expect(layeredXml).toContain('ACT_2A');
        expect(layeredXml).toContain('<active_sequence_craft>');
        expect(layeredXml).toContain('Scene 2 of 5');
    });

    it('provides the 14 curated image style presets across 4 categories and joins prompts cleanly', () => {
        expect(IMAGE_STYLE_CATEGORIES).toEqual([
            'Painting and fine art',
            'Illustration and printmaking',
            'Animation and retro digital',
            'Photography and cinema'
        ]);
        expect(DEFAULT_IMAGE_STYLES[0]).toEqual({
            id: 'none',
            name: 'None',
            description: ''
        });
        const curated = DEFAULT_IMAGE_STYLES.slice(1);
        expect(curated).toHaveLength(14);
        expect(new Set(DEFAULT_IMAGE_STYLES.map((s) => s.id)).size).toBe(DEFAULT_IMAGE_STYLES.length);
        for (const style of curated) {
            expect(IMAGE_STYLE_CATEGORIES).toContain(style.category);
            expect(style.description.trim().length).toBeGreaterThan(200);
        }

        expect(appendImageStylePrompt('A lone knight in the rain.', 'Executed as an oil painting.')).toBe(
            'A lone knight in the rain. Executed as an oil painting.'
        );
        expect(appendImageStylePrompt('A lone knight in the rain', 'Executed as an oil painting.')).toBe(
            'A lone knight in the rain. Executed as an oil painting.'
        );
        expect(appendImageStylePrompt('A lone knight in the rain', 'high contrast, neon colors')).toBe(
            'A lone knight in the rain, high contrast, neon colors'
        );
        expect(appendImageStylePrompt('A lone knight in the rain.', '')).toBe('A lone knight in the rain.');
    });
});
