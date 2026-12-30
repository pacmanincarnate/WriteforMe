import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ensureEpistemicGraph, syncWorldUpdateCast, syncWorldUpdateCharacterStates } from '@/domain/continuity';
import { migrateStoryToSequences } from '@/domain/lifecycle';

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const SRC_ROOT = path.join(REPO_ROOT, 'src');

/**
 * Explicitly allowlisted legacy boundary files where retired property names may
 * legitimately appear (load-time consolidation, import parsers, epistemic graph
 * normalizer, and XML tag fallback parsers).
 */
const STATIC_SCAN_ALLOWLIST = new Set<string>([
    'src/domain/cast/castConsolidation.ts',
    'src/domain/lifecycle/migrationCastAndLinks.ts',
    'src/domain/lifecycle/sequenceMigration.ts',
    'src/domain/story/sceneBlueprintNormalizer.ts',
    'src/domain/imports/cards.ts',
    'src/domain/imports/sheets.ts',
    'src/domain/continuity/epistemicGraphUtils.ts',
    'src/pipeline/sceneBlueprintPromptBuilder.ts',
    'src/pipeline/directivePlanning.ts',
    'src/pipeline/directiveScale3SceneEdit.ts',
    'src/pipeline/directiveScale3SceneLayout.ts'
]);

const RETIRED_PROPERTY_ACCESS_PATTERNS: Array<{ label: string; regex: RegExp }> = [
    { label: '.vocal_profile', regex: /\.vocal_profile\b/ },
    { label: '.voice_profile', regex: /\.voice_profile\b/ },
    { label: '.voice_description', regex: /\.voice_description\b/ },
    { label: '.interview_psychology', regex: /\.interview_psychology\b/ },
    { label: '.canonical_interview_voice', regex: /\.canonical_interview_voice\b/ },
    { label: '.narrator_voice_profile', regex: /\.narrator_voice_profile\b/ },
    { label: '.knowledge_graph', regex: /\.knowledge_graph\b/ },
    { label: '.event_log', regex: /\.event_log\b/ },
    { label: '.graph_edges', regex: /\.graph_edges\b/ },
    { label: '.first_order_edges', regex: /\.first_order_edges\b/ },
    { label: '.provenance_log', regex: /\.provenance_log\b/ },
    { label: '.user_edited_cadence', regex: /\.user_edited_cadence\b/ },
    { label: '.user_edited_goals', regex: /\.user_edited_goals\b/ },
    { label: '.user_edited_flaw', regex: /\.user_edited_flaw\b/ },
    { label: '.cast_names', regex: /\.cast_names\b/ },
    { label: 'details.goals', regex: /details\.goals\b/ },
    { label: 'details?.goals', regex: /details\?\.goals\b/ },
    { label: 'super_objective', regex: /\bsuper_objective\b/ },
    { label: 'details.evolution', regex: /details\.evolution\b/ },
    { label: 'details?.evolution', regex: /details\?\.evolution\b/ },
    { label: 'evolution property', regex: /\bevolution\s*[?:]/ },
    { label: 'details.relationships', regex: /details\.relationships\b/ },
    { label: 'details?.relationships', regex: /details\?\.relationships\b/ },
    { label: 'details.extra_notes', regex: /details\.extra_notes\b/ },
    { label: 'details?.extra_notes', regex: /details\?\.extra_notes\b/ },
    { label: '.extra_notes', regex: /\.extra_notes\b/ },
    { label: 'held_items', regex: /\bheld_items\b/ },
    { label: 'relationships_status', regex: /\brelationships_status\b/ }
];

function walkSourceFiles(dir: string): string[] {
    const out: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            out.push(...walkSourceFiles(full));
        } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
            out.push(full);
        }
    }
    return out;
}

describe('character & continuity single-source invariants', () => {
    it('strips every retired key after migrateStoryToSequences + ensureEpistemicGraph + applyWorldUpdates', () => {
        const legacyFullHomeSlice: Record<string, unknown> = {
            id: 'full_home_slice',
            title: 'Full Home',
            concept: 'A coastal lighthouse family guards a buried archive.',
            narrator_voice_profile: 'Warm baritone, measured documentary pacing.',
            knowledge_graph: {
                nodes: [{ id: 'Clara', type: 'character' }],
                edges: [{ from: 'Clara', to: 'Archive', label: 'guards' }]
            },
            event_log: [
                {
                    scene: '1.1',
                    summary: 'Clara locked the sea gate.',
                    timestamp: 1700000000
                }
            ],
            graph_edges: [{ from: 'Clara', to: 'Rowan', relation: 'distrusts' }],
            characters: [
                {
                    id: 'C2',
                    name: 'Rowan Mercer',
                    role: 'Deuteragonist',
                    vocal_profile: 'Dry, clipped harbour cadence',
                    details: {
                        history: 'Former surveyor.',
                        goals: 'Expose the ledger before winter.',
                        vocal_profile: 'Dry, clipped harbour cadence',
                        personality: 'Guarded and methodical'
                    }
                }
            ],
            cast: [
                {
                    id: 'C1',
                    name: 'Clara Vance',
                    role: 'Protagonist',
                    vocal_profile: 'Low, steady, salt-worn alto',
                    voice_profile: 'Low, steady, salt-worn alto',
                    voice_description: 'Measured with crisp consonants',
                    interview_psychology: 'Speaks in careful nautical metaphors.',
                    canonical_interview_voice: 'Speaks in careful nautical metaphors.',
                    deep_profile: 'Secretly fears the sea wall will fail.',
                    super_objective: 'Keep the lighthouse lit at all costs.',
                    is_user_edited: true,
                    user_edited_cadence: true,
                    user_edited_goals: true,
                    user_edited_flaw: true,
                    user_edited_role: true,
                    user_edited_reference_text: true,
                    details: {
                        history: 'Raised at the lighthouse.',
                        goals: 'Protect the archive.',
                        vocal_profile: 'Low, steady, salt-worn alto',
                        personality: 'Stoic, watchful',
                        evolution: 'Growing more trusting.',
                        relationships: 'Strained with Rowan.',
                        extra_notes: 'Legacy extra note.'
                    }
                }
            ],
            character_states: {
                'Clara Vance': {
                    name: 'Clara Vance',
                    role: 'Protagonist',
                    physical_state: 'Alert',
                    emotional_state: 'Guarded',
                    unresolved_tension: 'Missing key',
                    location: 'Lantern room',
                    goals: 'Protect the archive.',
                    vocal_cadence: 'Low, steady, salt-worn alto',
                    held_items: ['brass key'],
                    relationships_status: { 'Rowan Mercer': 'tense' },
                    last_updated_scene: '1.1'
                }
            },
            epistemic_graph: {
                first_order_edges: [
                    {
                        holder: 'Clara Vance',
                        fact_id: 'fact_gate',
                        belief: 'The gate is bolted.',
                        truth_value: 'true'
                    }
                ],
                provenance_log: [{ scene: '1.1', event: 'Clara checked the bolt.' }]
            },
            sequences: [
                {
                    sequence_number: 1,
                    title: 'Low Water',
                    scenes: [
                        {
                            scene_number: 1,
                            number: '1.1',
                            title: 'The Sea Gate',
                            summary: 'Clara inspects the rusted lock.',
                            cast_names: ['Clara Vance', 'Rowan Mercer'],
                            cast_ids: ['C1', 'C2']
                        }
                    ]
                }
            ]
        };

        const migrated = migrateStoryToSequences(legacyFullHomeSlice) as Record<string, unknown>;
        ensureEpistemicGraph(migrated);
        const payload = {
            cast_updates: [
                {
                    name: 'Clara Vance',
                    append_history: 'Found salt corrosion on the inner hinge.',
                    append_story_events: 'Locked the lantern room.'
                }
            ],
            new_characters: [
                {
                    name: 'Mira Holt',
                    role: 'Harbourmaster',
                    core_flaw: 'Overly cautious',
                    core_desire: 'Keep the channel open',
                    description: 'Knows every tide table.'
                }
            ],
            character_state_updates: [
                {
                    name: 'Clara Vance',
                    emotional_state: 'Resolute',
                    location: 'Sea wall'
                }
            ]
        };
        const nextCast = syncWorldUpdateCast(migrated as never, payload, '1.2');
        const updated: Record<string, unknown> = {
            ...migrated,
            cast: nextCast,
            character_states: syncWorldUpdateCharacterStates(migrated as never, payload, nextCast, '1.2')
        };

        // Top-level retired story keys
        expect(updated).not.toHaveProperty('characters');
        expect(updated).not.toHaveProperty('narrator_voice_profile');
        expect(updated).not.toHaveProperty('knowledge_graph');
        expect(updated).not.toHaveProperty('event_log');
        expect(updated).not.toHaveProperty('graph_edges');

        // Cast retired keys
        const cast = (updated.cast || []) as Array<Record<string, unknown>>;
        expect(cast.length).toBeGreaterThanOrEqual(2);
        for (const member of cast) {
            for (const retiredCastKey of [
                'vocal_profile',
                'voice_profile',
                'voice_description',
                'interview_psychology',
                'canonical_interview_voice',
                'deep_profile',
                'super_objective',
                'is_user_edited',
                'user_edited_cadence',
                'user_edited_goals',
                'user_edited_flaw',
                'user_edited_role',
                'user_edited_reference_text'
            ]) {
                expect(member).not.toHaveProperty(retiredCastKey);
            }
            if (member.details && typeof member.details === 'object') {
                const details = member.details as Record<string, unknown>;
                expect(details).not.toHaveProperty('goals');
                expect(details).not.toHaveProperty('vocal_profile');
                expect(details).not.toHaveProperty('personality');
                expect(details).not.toHaveProperty('evolution');
                expect(details).not.toHaveProperty('relationships');
                expect(details).not.toHaveProperty('extra_notes');
            }
        }

        // Character state retired keys
        const charStates = (updated.character_states || {}) as Record<
            string,
            Record<string, unknown>
        >;
        for (const state of Object.values(charStates)) {
            expect(state).not.toHaveProperty('goals');
            expect(state).not.toHaveProperty('vocal_cadence');
            expect(state).not.toHaveProperty('held_items');
            expect(state).not.toHaveProperty('relationships_status');
        }

        // Scene retired keys
        const sequences = (updated.sequences || []) as Array<{
            scenes?: Array<Record<string, unknown>>;
        }>;
        for (const seq of sequences) {
            for (const scene of seq.scenes || []) {
                expect(scene).not.toHaveProperty('cast_names');
            }
        }

        // Epistemic graph retired keys
        const epistemic = (updated.epistemic_graph || {}) as Record<string, unknown>;
        expect(epistemic).not.toHaveProperty('first_order_edges');
        expect(epistemic).not.toHaveProperty('provenance_log');

        // Also assert serialized JSON contains zero occurrences of retired JSON property keys
        const serialized = JSON.stringify(updated);
        for (const retiredKey of [
            'narrator_voice_profile',
            'knowledge_graph',
            'event_log',
            'graph_edges',
            'vocal_profile',
            'voice_profile',
            'voice_description',
            'interview_psychology',
            'canonical_interview_voice',
            'is_user_edited',
            'user_edited_cadence',
            'user_edited_goals',
            'user_edited_flaw',
            'user_edited_role',
            'user_edited_reference_text',
            'cast_names',
            'first_order_edges',
            'provenance_log',
            'super_objective',
            'held_items',
            'relationships_status',
            'extra_notes'
        ]) {
            expect(serialized).not.toContain(`"${retiredKey}":`);
        }
    });

    it('has zero retired property accesses in src/**/*.{ts,tsx} outside allowlisted legacy boundary files', () => {
        const files = walkSourceFiles(SRC_ROOT);
        const violations: string[] = [];

        for (const absPath of files) {
            const relPath = path.relative(REPO_ROOT, absPath).replace(/\\/g, '/');
            if (STATIC_SCAN_ALLOWLIST.has(relPath)) continue;

            const lines = fs.readFileSync(absPath, 'utf8').split(/\r?\n/);
            lines.forEach((line, idx) => {
                for (const { label, regex } of RETIRED_PROPERTY_ACCESS_PATTERNS) {
                    if (regex.test(line)) {
                        violations.push(`${relPath}:${idx + 1} [${label}] ${line.trim()}`);
                    }
                }
            });
        }

        expect(violations).toEqual([]);
    });
});
