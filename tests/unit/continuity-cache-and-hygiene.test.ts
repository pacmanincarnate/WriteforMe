import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
    buildScenePlannerContinuityBlock,
    type ContinuityStoryState
} from '@/domain/continuity';
import { migrateStoryToSequences } from '@/domain/lifecycle';
import { PROMPTS } from '@/prompts';

describe('Continuity cache & hygiene improvements (#1, #3, #4, #6)', () => {
    it('#1: Writing Reviewer places getProseContext() before DIRECTIVE_REVIEW_OUTPUT_FORMAT_SCHEMA for shared-prefix caching', () => {
        const src = fs.readFileSync(
            path.resolve(process.cwd(), 'src/pipeline/proseDraftingStep.ts'),
            'utf8'
        );
        const reviewReturnMatch = src.match(
            /return `\$\{getProseContext\(\)\}[\s\S]*?\$\{DIRECTIVE_REVIEW_OUTPUT_FORMAT_SCHEMA\}/
        );
        expect(reviewReturnMatch).not.toBeNull();
    });

    it('#3: Post-scene world prompt restricts emergent_canon to systemic worldbuilding and omits legacy single-call schema', () => {
        const worldPrompt = String(PROMPTS.postSceneWorldTask || '');
        expect(worldPrompt).toContain('emergent_canon');
        expect(worldPrompt).toContain('ZERO DEMAND BIAS');
        expect((PROMPTS as Record<string, unknown>).archivist).toBeUndefined();
    });

    it('#4: buildScenePlannerContinuityBlock scopes story_state to sequence active cast instead of full cast', () => {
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
        expect(block).toContain('<story_state>');
    });

    it('#6: migrateStoryToSequences migrates legacy Opinion ledger entries into epistemic_graph and removes legacy continuity_ledger', () => {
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
        expect(migrated.continuity_ledger).toBeUndefined();
        const mem = migrated.memory as {
            version: number;
            canon_entries: Array<{ topic?: string; statement: string }>;
        };
        expect(mem.version).toBe(1);
        expect(
            mem.canon_entries.some(
                (c) => (c.topic || '').includes('Harbor Pier 4 Gate') || c.statement.includes('east iron gate')
            )
        ).toBe(true);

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
});
