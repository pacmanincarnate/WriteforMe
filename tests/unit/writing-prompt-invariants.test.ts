import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { NARRATIVE_MODES, sampleSequencePlanningSparks } from '@/config';
import { extractPersonalizedReferenceTextFromInterview } from '@/domain/audio';
import { PROSE_SECTION_TIERS, cacheOrderProblems, takeCachePoint } from '@/domain/prompt/cacheLayout';
import { buildOverusedWordingBlock, detectOverusedSingleWords } from '@/domain/slop';
import { buildInterviewNarrationGuidance } from '@/domain/story';
import { validateStructuralOutput } from '@/domain/validation';
import { buildProseContext } from '@/pipeline/proseContext';
import { PROMPTS } from '@/prompts';
import { requiredTagsOf } from '@/prompts/overrides';

function makeRichStoryFixture(overrides: Record<string, unknown> = {}) {
    return {
        id: 'story-inv-1',
        title: 'The Salt Ledger',
        writing_mode: 'novel',
        style: {
            pov: 'Third Person, Close',
            tense: 'Past Tense',
            genre: 'Literary Mystery',
            mood: 'Salt-bitten and tense',
            writing_guide: 'Direct, concrete prose with quiet subtext.'
        },
        author_note: 'Keep the harbor atmosphere grounded.',
        world_primer: 'Oakhaven is a tidal port governed by customs guilds.',
        story_so_far: 'Ilse inspected the burned freighter at Berth 4.',
        cast: [
            {
                id: 'c1',
                name: 'Ilse Varga',
                role: 'Protagonist',
                core_flaw: 'Withholds trust until it costs her',
                core_desire: 'Clear her father’s manifest',
                vocal_cadence: 'CANARY_BREEZE2_TIMBRE_99_ILSE',
                details: {
                    appearance: 'Weather-worn coat and ink-stained knuckles',
                    deep_profile: 'Ilse checked the latch twice. "I don\'t sign blank ledgers," she said.'
                }
            },
            {
                id: 'c2',
                name: 'Tomas Hale',
                role: 'Harbor Clerk',
                core_flaw: 'Smooths over danger with charm',
                core_desire: 'Keep his brother out of prison',
                vocal_cadence: 'CANARY_BREEZE2_TIMBRE_99_TOMAS',
                details: {
                    deep_profile: 'Tomas leaned on the counter. "Everybody signs eventually," he said.'
                }
            }
        ],
        relationships: {
            'Ilse Varga->Tomas Hale': {
                current: 'Wary alliance',
                trust_level: 4,
                hidden_tension: 'Ilse suspects Tomas forged Tuesday’s manifest.'
            },
            'Tomas Hale->Ilse Varga': {
                current: 'Polite deflection',
                trust_level: 3,
                hidden_tension: 'CANARY_PARTNER_PRIVATE_MOTIVE_88'
            }
        },
        acts: [{ number: 1, title: 'The Crossing', description: 'Setup' }],
        sequences: [{ number: 1, title: 'The Harbor', parent_act: 1, sequence_objective: 'Find the missing seal.' }],
        scenes: {
            '0': [
                {
                    number: '1.1', title: 'Night Ferry', pov_character: 'Ilse Varga',
                    characters_present: ['Ilse Varga', 'Tomas Hale'], setting: 'Berth 4 customs shed',
                    objective: 'Confront Tomas about the missing customs seal.',
                    scene_events: 'Ilse demands the ink-copy ledger.', exit_hook: 'Tomas hands over a torn receipt.',
                    dominant_narrative_mode: 'VERBAL_SPARRING'
                },
                {
                    number: '1.2', title: 'CANARY_NEXT_SCENE_SPOILER_77', pov_character: 'Ilse Varga',
                    characters_present: ['Ilse Varga'], setting: 'Drydock Vault',
                    objective: 'CANARY_NEXT_SCENE_OBJECTIVE_77', scene_events: 'CANARY_NEXT_SCENE_EVENTS_77'
                }
            ]
        },
        prose: {
            '0-0': 'Ilse rubbed her sternum. Rain lashed the glass.',
            '0-1': 'Pain flared behind his sternum as the bell rang.',
            '0-2': 'A cold knot sat under her sternum by dawn.',
            '0-3': 'She pressed a hand to her sternum and waited.'
        },
        ...overrides
    };
}

function collectTopLevelTags(prompt: string): string[] {
    const tags: string[] = [];
    const stack: string[] = [];
    const rx = /<(\/?)([a-z0-9_]+)(?:\s[^<>]*?)?(\/?)>/gi;
    let m: RegExpExecArray | null;
    while ((m = rx.exec(prompt)) !== null) {
        const isClosing = m[1] === '/';
        const tag = m[2];
        const isSelfClosing = m[3] === '/';
        if (isSelfClosing) {
            if (stack.length === 0) tags.push(tag);
            continue;
        }
        if (isClosing) {
            const idx = stack.lastIndexOf(tag);
            if (idx >= 0) stack.splice(idx);
            continue;
        }
        if (stack.length === 0) {
            tags.push(tag);
        }
        stack.push(tag);
    }
    return tags;
}

describe('Writing Agent Prompt Invariants (Anti-Regression Firewall)', () => {
    it('1. maintains bidirectional XML schema sync between buildProseContext, PROMPTS.writingAgent, and PROSE_SECTION_TIERS', () => {
        const story = makeRichStoryFixture({
            serial: { enabled: true, episode_number: 2, episode_title: 'Tide' },
            series: { book_number: 2, series_title: 'Harbor' }
        });
        const prompt = buildProseContext({
            storyToUse: story as never,
            seq: 0,
            s: 0,
            activeCast: story.cast as never,
            loreContext: '### Guild Law\nCustoms seals require two signatures.',
            previousScene: { number: '0.1', title: 'Dock' } as never,
            previousSceneProseText: 'She stepped onto the wet planks.',
            enableNarrativeLenses: true,
            activeModeId: 'VERBAL_SPARRING',
            narrativeModeObj: NARRATIVE_MODES.VERBAL_SPARRING as never,
            recentReviewNotes: 'Keep blocking tight.',
            existingProseText: 'Draft text here.',
            dInst: 'Sharpen the ending.'
        });

        const topTags = collectTopLevelTags(prompt);
        const uniqueTopTags = Array.from(new Set(topTags));

        for (const tag of uniqueTopTags) {
            expect(PROSE_SECTION_TIERS[tag]).toBeDefined();
            expect(PROMPTS.writingAgent).toContain(`<${tag}>`);
        }

        // requiredTagsOf(PROMPTS.writingAgent) must only pin genuine output protocol tags, never input context tags.
        const pinned = requiredTagsOf(PROMPTS.writingAgent);
        expect(pinned).toEqual(['draft_prose', 'edit', 'edits', 'prose_text', 'publish_draft', 'replace', 'search']);
    });

    it('2. enforces single-injection (no duplicate top-level blocks) and suppresses prior_draft_context when requested', () => {
        const story = makeRichStoryFixture();
        const prompt = buildProseContext({
            storyToUse: story as never,
            seq: 0,
            s: 0,
            activeCast: story.cast as never,
            existingProseText: 'EXISTING_DRAFT_CANARY',
            suppressPriorDraftContext: true
        });
        const topTags = collectTopLevelTags(prompt);
        expect(new Set(topTags).size).toBe(topTags.length);
        expect(prompt).not.toContain('EXISTING_DRAFT_CANARY');
        expect(prompt).not.toContain('<prior_draft_context>');
    });

    it('3. guarantees zero vocal_cadence leakage into prose, audio drama, review, or polish prompts', () => {
        for (const mode of ['novel', 'audio_drama'] as const) {
            const story = makeRichStoryFixture({ writing_mode: mode });
            const prompt = buildProseContext({
                storyToUse: story as never,
                seq: 0,
                s: 0,
                activeCast: story.cast as never
            });
            expect(prompt).not.toContain('vocal_cadence');
            expect(prompt).not.toContain('CANARY_BREEZE2_TIMBRE_99');
        }
        for (const key of [
            'writingAgent',
            'audioDramaWritingAgent',
            'writingReview',
            'writingReviewRelaxed',
            'audioDramaWritingReview',
            'styleAndSensoryPolish'
        ] as const) {
            expect(PROMPTS[key]).not.toContain('vocal_cadence');
        }
    });

    it('4. enforces zero-contradiction rules (BASELINE_NEUTRAL omitted, Omniscient allowed, Close Third hides Partner->POV tension, Solo 0% valid)', () => {
        expect(NARRATIVE_MODES.BASELINE_NEUTRAL.prompt).toBe('');
        const story = makeRichStoryFixture();
        const neutralPrompt = buildProseContext({
            storyToUse: story as never,
            seq: 0,
            s: 0,
            activeCast: story.cast as never,
            enableNarrativeLenses: true,
            activeModeId: 'BASELINE_NEUTRAL',
            narrativeModeObj: NARRATIVE_MODES.BASELINE_NEUTRAL as never
        });
        expect(neutralPrompt).not.toContain('<scene_style');

        // Close Third hides Partner->POV private tension
        expect(neutralPrompt).not.toContain('CANARY_PARTNER_PRIVATE_MOTIVE_88');
        expect(neutralPrompt).toContain('Ilse suspects Tomas forged');

        // Omniscient allows Partner->POV tension
        const omniStory = makeRichStoryFixture({
            style: { pov: 'Third Person, Omniscient', tense: 'Past Tense' }
        });
        const omniPrompt = buildProseContext({
            storyToUse: omniStory as never,
            seq: 0,
            s: 0,
            activeCast: omniStory.cast as never
        });
        expect(omniPrompt).toContain('CANARY_PARTNER_PRIVATE_MOTIVE_88');

        // Solo scene with 0% dialogue produces no solo-dialogue warning
        const soloVal = validateStructuralOutput(
            'Writing Agent',
            { prose: 'Ilse walked the pier in silence. '.repeat(25) },
            { characters_present: ['Ilse Varga'], activeCast: [story.cast[0]] } as never
        );
        expect(soloVal.warnings.join(' ')).not.toMatch(/solo scene|0% dialogue|mutter/i);

        // Style Polish honors <author_voice> and has no DYNAMIC_STYLE_WARNINGS in writingAgent
        expect(PROMPTS.styleAndSensoryPolish).toContain('<author_voice>');
        expect(PROMPTS.writingAgent).not.toContain('DYNAMIC_STYLE_WARNINGS');
    });

    it('5. enforces cache order, byte-for-byte cached prefix across revisions, causal ordering, and zero next-scene spoilers', () => {
        const story = makeRichStoryFixture();
        const build = (extra: Record<string, unknown> = {}) =>
            buildProseContext({
                storyToUse: story as never,
                seq: 0,
                s: 0,
                activeCast: story.cast as never,
                ...extra
            });

        const draftPrompt = build();
        expect(cacheOrderProblems(draftPrompt)).toEqual([]);

        const draftSplit = takeCachePoint(draftPrompt);
        const revSplit = takeCachePoint(
            build({
                recentReviewNotes: 'Tighten pacing.',
                existingProseText: 'Prior draft.',
                dInst: 'Keep it crisp.'
            })
        );
        expect(draftSplit.cacheSplitIndex).not.toBeNull();
        expect(revSplit.cacheSplitIndex).toBe(draftSplit.cacheSplitIndex);
        expect(revSplit.prompt.slice(0, draftSplit.cacheSplitIndex!)).toBe(
            draftSplit.prompt.slice(0, draftSplit.cacheSplitIndex!)
        );

        // Causal ordering right before CACHE_POINT
        const prevIdx = draftPrompt.indexOf('<previous_scene_ending>');
        const briefIdx = draftPrompt.indexOf('<scene_brief>');
        const anchorIdx = draftPrompt.indexOf('<writing_anchor>');
        expect(prevIdx).toBeGreaterThan(-1);
        expect(briefIdx).toBeGreaterThan(prevIdx);
        expect(anchorIdx).toBeGreaterThan(briefIdx);

        // Zero next-scene spoilers in Writer drafting prompt
        expect(draftPrompt).not.toContain('CANARY_NEXT_SCENE_SPOILER_77');
        expect(draftPrompt).not.toContain('CANARY_NEXT_SCENE_OBJECTIVE_77');
    });

    it('6. enforces full POV-first interviews, POV/Tense interview guidance, and zero Truby/numeric/percentage jargon', () => {
        const story = makeRichStoryFixture();
        const prompt = buildProseContext({
            storyToUse: story as never,
            seq: 0,
            s: 0,
            activeCast: story.cast as never
        });

        expect(prompt).toContain('<interview name="Ilse Varga" role="pov_character">');
        expect(prompt).toContain('<interview name="Tomas Hale" role="other_present">');
        expect(prompt.indexOf('role="pov_character"')).toBeLessThan(prompt.indexOf('role="other_present"'));
        expect(prompt).not.toMatch(/<(?:ghost_wound|moral_need|psychological_need|self_revelation)>/);
        expect(prompt).not.toMatch(/trust_level|\b\d+\/10\b/);

        const g = buildInterviewNarrationGuidance({ pov: 'First Person', tense: 'Past Tense' });
        expect(extractPersonalizedReferenceTextFromInterview(g.xmlBlock).length).toBeGreaterThan(20);
        expect(sampleSequencePlanningSparks('s1:seq2', 2)).toContain('<optional_story_sparks>');
    });

    it('7. catches recurring single-word crutches like sternum while ignoring cast names and common prose words', () => {
        const scenes = [
            'Ilse rubbed her sternum. Her hand shook.',
            'Pain flared behind her sternum as Tomas spoke.',
            'A cold knot sat under her sternum by dawn.',
            'She pressed a hand to her sternum.'
        ];
        const words = detectOverusedSingleWords(scenes, { ignoreWords: ['Ilse', 'Tomas'] }).map(
            (w) => w.word
        );
        expect(words).toContain('sternum');
        expect(words).not.toContain('ilse');
        expect(words).not.toContain('tomas');
        expect(words).not.toContain('hand');
        expect(buildOverusedWordingBlock({ recentSceneTexts: ['She walked into the room.'] })).toBe('');
    });

    it('8. enforces prompt bloat budgets (writingAgent <= 8500, story_position <= 750, relevant_lore <= 4)', () => {
        expect(PROMPTS.writingAgent.length).toBeLessThanOrEqual(8500);
        for (const legacyTag of [
            '<main_character_heart>',
            '<other_character_heart>',
            '<relational_ground_truth>',
            '<scene_blueprint>',
            '<active_state>',
            '<dialogue_pacing_target>'
        ]) {
            expect(PROMPTS.audioDramaWritingAgent).not.toContain(legacyTag);
        }
        for (const toolName of [
            'lookup_world_bible',
            'read_earlier_scene',
            'lookup_character_dossier',
            'search_story_record',
            'check_upcoming_scene',
            'draw_scene_complication'
        ]) {
            expect(PROMPTS.audioDramaWritingAgent).toContain(toolName);
        }
        const story = makeRichStoryFixture();
        const prompt = buildProseContext({
            storyToUse: story as never,
            seq: 0,
            s: 0,
            activeCast: story.cast as never,
            loreContext: [
                { text: 'Lore 1' },
                { text: 'Lore 2' },
                { text: 'Lore 3' },
                { text: 'Lore 4' },
                { text: 'Lore 5 SHOULD BE CAPPED' }
            ]
        });
        const posMatch = /<story_position>[\s\S]*?<\/story_position>/.exec(prompt);
        expect(posMatch).not.toBeNull();
        expect(posMatch![0].length).toBeLessThanOrEqual(750);
        expect(prompt).toContain('Lore 4');
        expect(prompt).not.toContain('Lore 5 SHOULD BE CAPPED');

        // Single <user_directive> even when revising an existing draft, plus lengthMandateBlock pre-CACHE_POINT
        const dirMarker = 'UNIQUE_USER_DIRECTIVE_MARKER_91';
        const lengthMarker = 'TARGET LENGTH: Write approximately 1,400 words.';
        const revPrompt = buildProseContext({
            storyToUse: story as never,
            seq: 0,
            s: 0,
            activeCast: story.cast as never,
            enableNarrativeLenses: true,
            activeModeId: 'VERBAL_SPARRING',
            narrativeModeObj: NARRATIVE_MODES.VERBAL_SPARRING as never,
            existingProseText: 'Existing draft text.',
            dInst: dirMarker,
            lengthMandateBlock: lengthMarker
        });
        expect(revPrompt.split(dirMarker).length - 1).toBe(1);
        const revSplit = takeCachePoint(revPrompt);
        expect(revSplit.cacheSplitIndex).not.toBeNull();
        const cachedPrefix = revSplit.prompt.slice(0, revSplit.cacheSplitIndex!);
        expect(cachedPrefix).toContain(lengthMarker);
        expect(cachedPrefix).toContain('<writing_anchor>');
        expect(cachedPrefix).toContain('Active Scene Style: VERBAL_SPARRING');
    });

    it('10. splits <scene_cast> by POV, humanizes corner_role, redacts PartnerA->PartnerB tension, and cleans Tier 3 labels', () => {
        const story = makeRichStoryFixture({
            cast: [
                { id: 'c1', name: 'Ilse Varga', role: 'Protagonist', corner_role: 'MAIN_CHARACTER', core_flaw: 'Withholds trust', core_desire: 'Clear her father’s manifest', details: { deep_profile: 'Ilse checked the latch. "No blank ledgers," she said.' } },
                { id: 'c2', name: 'Tomas Hale', role: 'Harbor Clerk', corner_role: 'THE_CHALLENGER', core_flaw: 'Smooths over danger', core_desire: 'Protect his brother', details: { deep_profile: 'Tomas leaned in. "Sign it," he said.' } },
                { id: 'c3', name: 'Maren Voss', role: 'Dock Inspector', corner_role: 'THE_WARNING', core_flaw: 'Never forgives', core_desire: 'Audit Berth 4', details: { deep_profile: 'Maren tapped her pen. "Rules are rules," she said.' } }
            ],
            relationships: {
                'Ilse Varga->Tomas Hale': { current: 'Wary', hidden_tension: 'POV_TO_PARTNER_VISIBLE' },
                'Tomas Hale->Ilse Varga': { current: 'Guarded', hidden_tension: 'PARTNER_TO_POV_HIDDEN' },
                'Tomas Hale->Maren Voss': { current: 'Polite', hidden_tension: 'PARTNER_TO_PARTNER_HIDDEN' }
            },
            secret_vault: [{
                id: 'sec1', status: 'unrevealed', title: 'Ledger Forgery', truth: 'Tomas burned the original copy.',
                reveal_anchor: { act_number: 2, sequence_number: 4 },
                clue_schedule: [{ sequence_number: 1, scene_number: 1, clue_directive: 'Ash smudge on cuff', reason: 'Burned copy' }]
            }],
            story_memory: {
                scenes: {
                    '0-0': { key: '0-0', seqIdx: 0, sceneIdx: 0, sceneNumber: '1.1', title: 'Dockside', synopsis: 'Arrival at Berth 4' },
                    '1-0': { key: '1-0', seqIdx: 1, sceneIdx: 0, sceneNumber: '2.1', title: 'Shed', synopsis: 'Ledger check' }
                }
            }
        });
        const scene = {
            ...(story.scenes as Record<string, Record<string, unknown>[]> )['0'][0],
            number: '2.2', title: 'Crossroads', characters_present: ['Ilse Varga', 'Tomas Hale', 'Maren Voss'], modality_hand: ['SUBTEXTUAL_EVASION']
        };
        const prompt = buildProseContext({
            storyToUse: story as never, seq: 1, s: 1, scene: scene as never, activeCast: story.cast as never,
            recalledScenes: '- Scene 1.1 (Dockside): Ilse arrived at Berth 4.'
        });
        expect(prompt).toContain('<pov_profile>');
        expect(prompt).toContain('<other_cast>');
        expect(prompt).not.toMatch(/\b(?:MAIN_CHARACTER|THE_CHALLENGER|THE_COMFORTER|THE_WARNING)\b/);
        expect(prompt).toContain('POV_TO_PARTNER_VISIBLE');
        expect(prompt).not.toContain('PARTNER_TO_POV_HIDDEN');
        expect(prompt).not.toContain('PARTNER_TO_PARTNER_HIDDEN');
        expect(prompt).not.toContain('[Interpersonal Dynamics:');
        expect(prompt).not.toContain('OBSERVABLE CLUE DIRECTIVE');
        expect(prompt).not.toContain('MANDATORY REVELATION EVENT');

        const idxBlock = /<earlier_scene_index>[\s\S]*?<\/earlier_scene_index>/.exec(prompt)?.[0] || '';
        expect(idxBlock).toContain('Scene 1.1');
        expect(idxBlock).toContain('Scene 2.1');
        expect(idxBlock.match(/Scene 1\.1/g)?.length).toBe(1);

        const omniStory = { ...story, style: { pov: 'Third Person, Omniscient', tense: 'Past Tense' } };
        const omniPrompt = buildProseContext({ storyToUse: omniStory as never, seq: 1, s: 1, scene: scene as never, activeCast: story.cast as never });
        expect(omniPrompt).not.toContain('<pov_profile>');
        expect(omniPrompt).toContain('PARTNER_TO_PARTNER_HIDDEN');
    });

    it('9. ensures zero retired tool or helper identifiers remain anywhere in src/', () => {
        const retiredPattern =
            /\b(?:evaluate_draft|commit_scene_prose|inspect_character_state|query_story_lore|inspect_previous_scene_exit|inspect_current_scene_draft|query_archivist|roll_narrative_oracle|getDynamicBannedPhrases|insertTargetWordCount|calculateTargetWordCount|DYNAMIC_STYLE_WARNINGS|NARRATIVE_MODE_SHARED_GUARDRAILS|targetPacingMode|recentProseCombined|GraphManager|triggerLoreExtraction|runPostAcceptLore|runArchivistForScene|handleWorldUpdates|LoreProposalsPanel|pending_lore|reviewNewLore)\b/;
        const legacyBoundaryFiles = new Set(['legacyMigration.ts', 'storyImport.ts', 'documentExtractorDispatch.ts']);

        const srcDir = path.resolve(process.cwd(), 'src');
        const walk = (dir: string): string[] => {
            const out: string[] = [];
            for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
                const full = path.join(dir, entry.name);
                if (entry.isDirectory()) out.push(...walk(full));
                else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
            }
            return out;
        };

        const hits: string[] = [];
        for (const file of walk(srcDir)) {
            if (legacyBoundaryFiles.has(path.basename(file))) continue;
            const content = fs.readFileSync(file, 'utf8');
            const m = retiredPattern.exec(content);
            if (m) hits.push(`${path.relative(process.cwd(), file)}: ${m[0]}`);
        }
        expect(hits).toEqual([]);

        // relationship_friction_matrix must be absent from cacheLayout.ts and proseContext.ts
        expect(fs.readFileSync(path.join(srcDir, 'domain/prompt/cacheLayout.ts'), 'utf8')).not.toContain(
            'relationship_friction_matrix'
        );
        expect(fs.readFileSync(path.join(srcDir, 'pipeline/proseContext.ts'), 'utf8')).not.toContain(
            'relationship_friction_matrix'
        );
    });
});
