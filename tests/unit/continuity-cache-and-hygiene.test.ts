import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
    applyWorldUpdates,
    buildScenePlannerContinuityBlock,
    type ContinuityStoryState
} from '@/domain/continuity';
import { migrateStoryToSequences } from '@/domain/lifecycle';
import { PROMPTS } from '@/prompts';

describe('Continuity cache & hygiene improvements (#1, #3, #4, #6)', () => {
    it('#1: Writing Reviewer places getProseContext() before DIRECTIVE_REVIEW_OUTPUT_FORMAT_SCHEMA for shared-prefix caching', () => {
        const src = fs.readFileSync(
            path.resolve(process.cwd(), 'src/pipeline/prosePipeline.ts'),
            'utf8'
        );
        const reviewReturnMatch = src.match(
            /return `\$\{getProseContext\(\)\}\s+\$\{DIRECTIVE_REVIEW_OUTPUT_FORMAT_SCHEMA\}/
        );
        expect(reviewReturnMatch).not.toBeNull();
    });

    it('#3: Archivist lore_updates schema restricts topics to worldbuilding and excludes Character Appearance/Object', () => {
        const pipelineSrc = fs.readFileSync(
            path.resolve(process.cwd(), 'src/pipeline/continuityPipeline.ts'),
            'utf8'
        );
        expect(pipelineSrc).toContain('Worldbuilding Category ONLY');
        expect(pipelineSrc).not.toContain(
            'Category (e.g. History, Lore, Magic, Object, Rule, Character Appearance)'
        );

        const archivistPrompt = String((PROMPTS as Record<string, unknown>).archivist || '');
        expect(archivistPrompt).toContain('Worldbuilding Category ONLY');
        expect(archivistPrompt).not.toContain('character opinions/suspicions');
        expect(archivistPrompt).not.toContain('"category": "Opinion"');
        expect(archivistPrompt).not.toContain('"goals": "their core yearning and motivation"');
    });

    it('#4: buildScenePlannerContinuityBlock scopes continuity_ledger to sequence active cast instead of full cast', () => {
        const story: ContinuityStoryState = {
            cast: [
                { id: 'c1', name: 'Maren Vance', role: 'Protagonist' },
                { id: 'c2', name: 'Julian Vale', role: 'Rival' },
                { id: 'c3', name: 'Offscreen Clara', role: 'Supporting' }
            ],
            sequences: [
                { number: 1, parent_act: 1, title: 'Seq 1', characters: ['Maren Vance'] },
                { number: 2, parent_act: 1, title: 'Seq 2', characters: ['Maren Vance'] }
            ],
            continuity_ledger: [
                {
                    key: 'Maren Lantern',
                    value: 'Maren carries a brass storm lantern.',
                    category: 'Object',
                    entity_id: 'Maren Vance',
                    valid_from_sequence: 1,
                    valid_from_scene: 1,
                    persistence: 'permanent',
                    status: 'active'
                },
                {
                    key: 'Clara Ledger',
                    value: 'Offscreen Clara locked her vault in the northern spire.',
                    category: 'Object',
                    entity_id: 'Offscreen Clara',
                    valid_from_sequence: 1,
                    valid_from_scene: 1,
                    persistence: 'permanent',
                    status: 'active'
                }
            ]
        };

        const block = buildScenePlannerContinuityBlock(story, 1, {
            number: 2,
            parent_act: 1,
            title: 'Seq 2',
            characters: ['Maren Vance']
        });

        expect(block).toContain('Maren carries a brass storm lantern.');
        expect(block).not.toContain('Offscreen Clara locked her vault');
    });

    it('#6: migrateStoryToSequences migrates legacy Opinion ledger entries into epistemic_graph and prunes them from continuity_ledger', () => {
        const legacyStory = {
            id: 'story_opinions',
            title: 'Legacy Opinions',
            cast: [{ id: 'c1', name: 'Maren Vance', role: 'Protagonist' }],
            sequences: [{ number: 1, parent_act: 1, title: 'Seq 1', scenes: [] }],
            continuity_ledger: [
                {
                    key: 'Maren Suspicion of Julian',
                    value: 'Maren suspects Julian forged the harbor manifest.',
                    category: 'Opinion',
                    character: 'Maren Vance',
                    source_scene: 'Scene 1.2',
                    status: 'active'
                },
                {
                    key: 'Harbor Pier 4 Gate',
                    value: 'The east iron gate jams when wet.',
                    category: 'Place',
                    source_scene: 'Scene 1.1',
                    persistence: 'permanent',
                    status: 'active'
                }
            ]
        };

        const migrated = migrateStoryToSequences(legacyStory) as Record<string, unknown>;
        const ledger = migrated.continuity_ledger as Array<Record<string, unknown>>;
        expect(ledger).toHaveLength(1);
        expect(ledger[0].key).toBe('Harbor Pier 4 Gate');
        expect(
            ledger.some((e) => String(e.category || '').toLowerCase() === 'opinion')
        ).toBe(false);

        const graph = migrated.epistemic_graph as {
            propositions?: Record<string, { predicate?: string; claim_text?: string }>;
            holds_belief_edges?: Array<{ proposition_id?: string }>;
        };
        expect(graph).toBeTruthy();
        const opinionProp = Object.values(graph.propositions || {}).find(
            (p) => p.predicate === 'HOLDS_OPINION'
        );
        expect(opinionProp).toBeDefined();
        expect(opinionProp?.claim_text).toContain('forged the harbor manifest');
        expect(
            (graph.holds_belief_edges || []).some(
                (e) => e.proposition_id === 'prop_opinion_maren_suspicion_of_julian'
            )
        ).toBe(true);
    });

    it('#6: applyWorldUpdates drops stray Opinion continuity_facts instead of re-adding them to continuity_ledger', () => {
        const base = {
            cast: [{ id: 'c1', name: 'Maren Vance', role: 'Protagonist' }],
            continuity_ledger: []
        };
        const updated = applyWorldUpdates(
            base,
            {
                continuity_facts: [
                    {
                        category: 'Opinion',
                        key: 'Maren Doubt',
                        detail: 'Maren doubts the captain.',
                        character: 'Maren Vance'
                    },
                    {
                        category: 'Place',
                        key: 'Pier 4',
                        detail: 'Slippery limestone steps.'
                    }
                ]
            },
            [],
            1,
            '1.2'
        );

        const nextLedger = updated.continuity_ledger as Array<Record<string, unknown>>;
        expect(nextLedger).toHaveLength(1);
        expect(nextLedger[0].key).toBe('Pier 4');
    });
});
