import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    WRITING_AGENT_TOOLS,
    callAgenticLoop,
    createAgenticLoopSession,
    executeLocalTool,
    getToolProgressLabel
} from '@/services/llm';

function makeToolStory() {
    return {
        id: 'story-tools-1',
        title: 'Iron Harbor',
        world_primer: 'Harbor bells ring at curfew across all four piers.',
        lore: [
            { topic: 'Curfew Bells', detail: 'Ring at midnight to seal the outer lock.', category: 'Law' },
            { topic: 'Vault Secret', detail: 'The mayor hid the ledger truth in Berth 9.', category: 'Secret' }
        ],
        secret_vault: [
            {
                title: 'Mayor Ledger',
                status: 'dormant',
                truth: 'The mayor hid the ledger truth in Berth 9',
                reveal_anchor: { sequence_number: 5 },
                cover_story: {
                    character_masks: {
                        'Tomas Hale': {
                            apparent_flaw: 'Overworked clerk',
                            history_mask: 'Quietly served ten years at the harbor.'
                        }
                    }
                }
            }
        ],
        cast: [
            {
                id: 'c1',
                name: 'Ilse Varga',
                role: 'Protagonist',
                core_flaw: 'Stubborn pride',
                core_desire: 'Clear her name',
                vocal_cadence: 'CANARY_CADENCE_SHOULD_NEVER_LEAK',
                details: { history: 'Worked the docks since sixteen.' }
            },
            {
                id: 'c2',
                name: 'Tomas Hale',
                role: 'Clerk',
                core_flaw: 'Avoids confrontation',
                core_desire: 'Protect his family',
                vocal_cadence: 'CANARY_CADENCE_TOMAS',
                details: { history: 'The mayor hid the ledger truth in Berth 9.' }
            }
        ],
        relationships: {
            'Tomas Hale->Ilse Varga': {
                current: 'Guarded courtesy',
                trust_level: 4,
                hidden_tension: 'SECRET_PARTNER_TENSION_TO_POV'
            }
        },
        character_states: {
            'Tomas Hale': {
                name: 'Tomas Hale',
                location: 'Customs Shed',
                emotional_state: 'Anxious',
                vocal_cadence: 'CANARY_CADENCE_STATE'
            }
        },
        scenes: {
            '0': [
                { number: '1.1', title: 'First Watch', pov_character: 'Ilse Varga' },
                { number: '1.2', title: 'Second Watch', pov_character: 'Ilse Varga', exit_hook: 'Wait at the gate.' },
                { number: '1.3', title: 'Third Watch', setting: 'Drydock Vault', entrance_conditions: 'Door unlocked' }
            ]
        },
        prose: {
            '0-0': { final: 'Ilse checked the brass lantern on the wet dock.' },
            '0-1': { final: 'Current scene prose.' },
            '0-2': { final: 'FUTURE_SCENE_SECRET_PROSE' }
        }
    };
}

describe('Writing Agent Author\'s-Desk Tools & Two-Stage XML Contract', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        delete (window as unknown as { __callAIOverride?: unknown }).__callAIOverride;
    });

    it('1. enforces zero prose-in-JSON schema lock on WRITING_AGENT_TOOLS (exact 6 short-argument tools)', () => {
        expect(WRITING_AGENT_TOOLS.map((t) => t.name)).toEqual([
            'lookup_world_bible',
            'read_earlier_scene',
            'lookup_character_dossier',
            'search_story_record',
            'check_upcoming_scene',
            'draw_scene_complication'
        ]);
        const forbiddenParamNames = new Set([
            'draft_text',
            'final_prose',
            'prose',
            'character_state_updates',
            'scene_exit_hook'
        ]);
        for (const tool of WRITING_AGENT_TOOLS) {
            const props = (tool.parameters?.properties || {}) as Record<string, unknown>;
            for (const paramName of Object.keys(props)) {
                expect(forbiddenParamNames.has(paramName)).toBe(false);
            }
        }
    });

    it('2. maintains 1:1 parity across registry, progress labels, XML docs, and executeLocalTool', async () => {
        const session = createAgenticLoopSession({ prompt: 'Write scene', systemPrompt: 'System' });
        for (const tool of WRITING_AGENT_TOOLS) {
            const label = getToolProgressLabel(tool.name, { query: 'bell', character_name: 'Ilse' });
            expect(label).not.toBe(`Tool [${tool.name}]`);
            expect(session.toolXmlDocumentation).toContain(tool.name);
        }
        const unknown = await executeLocalTool('nonexistent_tool', {}, {});
        expect(unknown.ok).toBe(false);
    });

    it('3. enforces secret redaction, future-scene blocking, zero vocal_cadence, and cross-POV privacy across all 6 tools', async () => {
        const story = makeToolStory();
        const context = {
            story: story as never,
            currentCoord: '1.2',
            currentScene: story.scenes['0'][1],
            nextScene: story.scenes['0'][2],
            activeCast: story.cast as never,
            povMode: 'close_third' as const,
            povName: 'Ilse Varga'
        };

        const bible = await executeLocalTool('lookup_world_bible', { query: 'mayor ledger curfew' }, context);
        expect(JSON.stringify(bible)).toContain('Curfew Bells');
        expect(JSON.stringify(bible)).not.toContain('Berth 9');

        const earlierOk = await executeLocalTool('read_earlier_scene', { scene_coord: '1.1' }, context);
        expect(earlierOk.ok).toBe(true);
        expect(String(earlierOk.prose_excerpt)).toContain('brass lantern');

        const futureBlocked = await executeLocalTool('read_earlier_scene', { scene_coord: '1.3' }, context);
        expect(futureBlocked.ok).toBe(false);

        const dossier = await executeLocalTool('lookup_character_dossier', { character_name: 'Tomas Hale' }, context);
        const dossierJson = JSON.stringify(dossier);
        expect(dossierJson).not.toContain('vocal_cadence');
        expect(dossierJson).not.toContain('CANARY_CADENCE');
        expect(dossierJson).not.toContain('SECRET_PARTNER_TENSION_TO_POV');
        expect(dossierJson).not.toContain('Berth 9');

        const upcoming = await executeLocalTool('check_upcoming_scene', { aspect: 'both' }, context);
        expect(upcoming.ok).toBe(true);
        expect(String(upcoming.stop_before)).toContain('1.3');

        const comp = await executeLocalTool('draw_scene_complication', { kind: 'status_flip' }, context);
        expect(comp.ok).toBe(true);
        expect(comp.kind).toBe('status_flip');
        expect(String(comp.complication)).not.toMatch(/oblique|yes,\s*but|no,\s*and/i);

        const record = await executeLocalTool('search_story_record', { query: 'mayor', entity: 'Tomas' }, context);
        expect(record.ok).toBe(true);
        expect(JSON.stringify(record)).not.toContain('Berth 9');

        const omniDossier = await executeLocalTool(
            'lookup_character_dossier',
            { character_name: 'Tomas Hale' },
            { ...context, povMode: 'omniscient' }
        );
        expect(JSON.stringify(omniDossier)).toContain('SECRET_PARTNER_TENSION_TO_POV');

        // 3-character Close Third redacts PartnerA -> PartnerB private_tension too
        const threeCastStory = {
            ...makeToolStory(),
            relationships: {
                'Tomas Hale->Maren Voss': {
                    current: 'Polite',
                    trust_level: 3,
                    hidden_tension: 'SECRET_PARTNER_TO_PARTNER_TENSION'
                }
            }
        };
        const partnerDossierClose = await executeLocalTool(
            'lookup_character_dossier',
            { character_name: 'Tomas Hale' },
            { ...context, story: threeCastStory as never, povMode: 'close_third', povName: 'Ilse Varga' }
        );
        expect(JSON.stringify(partnerDossierClose)).not.toContain('SECRET_PARTNER_TO_PARTNER_TENSION');

        const partnerDossierOmni = await executeLocalTool(
            'lookup_character_dossier',
            { character_name: 'Tomas Hale' },
            { ...context, story: threeCastStory as never, povMode: 'omniscient', povName: 'Ilse Varga' }
        );
        expect(JSON.stringify(partnerDossierOmni)).toContain('SECRET_PARTNER_TO_PARTNER_TENSION');
    });

    it('4. supports Two-Stage XML (<draft_prose> -> <author_self_check> -> <publish_draft/> or <edits> + recovery) and 1-shot <prose_text>', async () => {
        const originalFetch = globalThis.fetch;
        const jsonResponse = (body: unknown) =>
            new Response(JSON.stringify(body), {
                status: 200,
                headers: { 'Content-Type': 'application/json' }
            });
        const seenPrompts: string[] = [];
        let turn = 0;
        globalThis.fetch = vi.fn<typeof fetch>(async (_url, init) => {
            const body = JSON.parse(String(init?.body || '{}')) as {
                messages?: Array<{ role?: string; content?: string }>;
                prompt?: string;
            };
            const lastMsg = body.messages?.[body.messages.length - 1]?.content || body.prompt || '';
            seenPrompts.push(lastMsg);
            turn++;
            if (turn === 1) {
                return jsonResponse({
                    choices: [
                        {
                            message: {
                                content:
                                    '<draft_prose>Ilse stepped onto the wet pier and checked her lantern.</draft_prose>'
                            }
                        }
                    ]
                });
            }
            if (turn === 2) {
                return jsonResponse({
                    choices: [
                        {
                            message: {
                                content:
                                    '<edits><edit><search>nonexistent phrase in draft</search><replace>never applied</replace></edit></edits>'
                            }
                        }
                    ]
                });
            }
            if (turn === 3) {
                return jsonResponse({
                    choices: [
                        {
                            message: {
                                content:
                                    '<edits><edit><search>Ilse stepped onto the wet pier and checked her lantern.</search><replace>Ilse stepped onto the wet pier and raised her brass lantern.</replace></edit></edits>'
                            }
                        }
                    ]
                });
            }
            return jsonResponse({ choices: [{ message: { content: '<publish_draft/>' } }] });
        });

        try {
            const res = await callAgenticLoop({
                provider: 'koboldcpp',
                baseUrl: 'http://localhost:5001',
                prompt: 'Write Scene 1.1',
                systemPrompt: 'System',
                context: { story: makeToolStory() as never, targetWordCount: 50 },
                options: { toolDelayMs: 0 }
            });

            expect(res.prose).toBe('Ilse stepped onto the wet pier and raised her brass lantern.');
            expect(seenPrompts[1]).toContain('<author_self_check>');
            expect(seenPrompts[2]).toContain('<edit_feedback>');

            // Publish directly after <author_self_check>
            let pTurn = 0;
            globalThis.fetch = vi.fn<typeof fetch>(async () => {
                pTurn++;
                return jsonResponse({
                    choices: [
                        {
                            message: {
                                content:
                                    pTurn === 1
                                        ? '<draft_prose>Clean first draft on the pier.</draft_prose>'
                                        : '<publish_draft/>'
                            }
                        }
                    ]
                });
            });
            const pubRes = await callAgenticLoop({
                provider: 'koboldcpp',
                baseUrl: 'http://localhost:5001',
                prompt: 'Write Scene 1.1',
                systemPrompt: 'System',
                options: { toolDelayMs: 0 }
            });
            expect(pubRes.prose).toBe('Clean first draft on the pier.');

            // Direct 1-shot <prose_text>
            globalThis.fetch = vi.fn<typeof fetch>(async () =>
                jsonResponse({
                    choices: [{ message: { content: '<prose_text>Direct one-shot scene prose.</prose_text>' } }]
                })
            );
            const oneShot = await callAgenticLoop({
                provider: 'koboldcpp',
                baseUrl: 'http://localhost:5001',
                prompt: 'Write Scene 1.1',
                systemPrompt: 'System',
                options: { toolDelayMs: 0 }
            });
            expect(oneShot.prose).toBe('Direct one-shot scene prose.');
        } finally {
            globalThis.fetch = originalFetch;
        }
    });
});
