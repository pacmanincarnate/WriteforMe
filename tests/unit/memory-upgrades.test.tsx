import { describe, expect, it, vi } from 'vitest';
import {
    analyzeMemoryHealth,
    commitCustodyTransfer,
    commitPinnedFlag,
    commitSlotUpdate,
    createEmptyUnifiedMemory,
    ensureCharacterRefEntity,
    formatBudgetedPhysicalStateLines,
    formatStoryClockLabel,
    hasMissingCloudEmbeddingKey,
    parseTimeOfDay,
    parseWeekday,
    resolveBlueprintEntities,
    resolveOrCreateEntity,
    runDeterministicPull,
    validateTransitionClock
} from '@/domain/memory';
import { compileActiveState } from '@/domain/continuity';
import { dispatchAI, type AiDispatchSettings } from '@/pipeline/aiDispatch';
import { extractPostSceneMemoryDeltas } from '@/pipeline/postSceneExtraction';
import {
    assessQuoteEvidenceInProse,
    checkCustodyQuoteMismatch,
    updateCanonUsageFeedback,
    verifyQuoteEvidenceInProse
} from '@/pipeline/postSceneVerify';
import { assembleSceneMemoryContext } from '@/pipeline/sceneMemoryAssembly';
import type { CallAiFn, PipelineRuntimeContext, PipelineStory } from '@/pipeline/context';
import { extractAutomaticFactCues, runKeywordFallbackSweep } from '@/services/rag/canonSearch';
import type { CanonEntry, EntityCandidateInput, SceneBlueprint, TrackedEntity, UnifiedStoryMemory } from '@/types';

function mustCreate(memory: UnifiedStoryMemory, candidate: EntityCandidateInput, coord: string): TrackedEntity {
    const res = resolveOrCreateEntity(memory, candidate, coord);
    if (!res.entity) throw new Error(`Failed to create entity: ${candidate.canonical_name}`);
    return res.entity;
}

function makeCanon(partial: Partial<CanonEntry> & Pick<CanonEntry, 'id' | 'statement'>): CanonEntry {
    return {
        topic: partial.topic ?? 'Fact',
        entity_ids: partial.entity_ids ?? [],
        category: partial.category ?? 'culture',
        scope: partial.scope ?? 'local',
        authority: partial.authority ?? 'prose_derived',
        salience: partial.salience ?? 0.6,
        created_coord: partial.created_coord ?? '1.1',
        status: partial.status ?? 'active',
        ...partial
    };
}

describe('universal unified memory upgrades', () => {
    describe('quote verification, custody checks, and usage feedback', () => {
        const prose =
            'Elena unlocked the cedar cabinet beside the stairwell and slid the brass compass into her coat pocket. "We leave before dawn," she told Tomas.';

        it('classifies exact, ellipsis, paraphrase, empty, and ungrounded quotes', () => {
            expect(assessQuoteEvidenceInProse('', prose)).toBe('empty');
            expect(assessQuoteEvidenceInProse('slid the brass compass into her coat pocket', prose)).toBe('grounded');
            expect(assessQuoteEvidenceInProse('Elena unlocked... her coat pocket', prose)).toBe('grounded');
            expect(assessQuoteEvidenceInProse('Elena opened the cedar cabinet and put the brass compass in her pocket', prose)).toBe('grounded');
            expect(assessQuoteEvidenceInProse('cedar cabinet kept a silver lantern beside the window', prose)).toBe('paraphrase');
            expect(assessQuoteEvidenceInProse('Marcus boarded the midnight train to Vienna in heavy snow', prose)).toBe('ungrounded');
            expect(verifyQuoteEvidenceInProse('cedar cabinet kept a silver lantern beside the window', prose)).toBe(true);
            expect(verifyQuoteEvidenceInProse('Marcus boarded the midnight train to Vienna in heavy snow', prose)).toBe(false);
        });

        it('warns on custody quote mismatch without flagging valid ancestors', () => {
            const memory = createEmptyUnifiedMemory();
            const manor = mustCreate(memory, { canonical_name: 'North Manor', primitive: 'place' }, '0.0');
            const library = mustCreate(memory, { canonical_name: 'Library', primitive: 'place', parent_place_id: manor.id }, '0.0');
            const kitchen = mustCreate(memory, { canonical_name: 'Kitchen', primitive: 'place', parent_place_id: manor.id }, '0.0');
            const key = mustCreate(memory, { canonical_name: 'Vault Key', primitive: 'object' }, '1.1');

            const diagnostics: string[] = [];
            checkCustodyQuoteMismatch(memory, key, library, null, 'She left the vault key inside North Manor.', diagnostics);
            expect(diagnostics).toHaveLength(0);
            checkCustodyQuoteMismatch(memory, key, library, null, 'He dropped the vault key on the Kitchen counter.', diagnostics);
            expect(diagnostics).toHaveLength(1);
            expect(diagnostics[0]).toContain(kitchen.id);
        });

        it('tracks canon injection and reference feedback with gentle salience drift', () => {
            const memory = createEmptyUnifiedMemory();
            const cUsed = makeCanon({
                id: 'c_used',
                topic: 'Charter oath',
                statement: 'Harbor wardens must ring the iron bell whenever fog conceals the breakwater.',
                salience: 0.55
            });
            const cIgnored = makeCanon({
                id: 'c_ignored',
                topic: 'Old recipe',
                statement: 'The baker prefers cardamom pastry dough chilled overnight in porcelain bowls.',
                salience: 0.55,
                times_injected: 5,
                times_referenced: 0
            });
            memory.canon_entries.push(cUsed, cIgnored);

            const refs = updateCanonUsageFeedback(
                memory,
                ['c_used', 'c_ignored'],
                'Through thick fog past the breakwater, the harbor warden struck the iron bell twice.',
                '2.3'
            );
            expect(refs).toBe(1);
            expect(cUsed.times_injected).toBe(1);
            expect(cUsed.times_referenced).toBe(1);
            expect(cUsed.last_used_coord).toBe('2.3');
            expect(cUsed.salience).toBeGreaterThan(0.55);
            expect(cIgnored.times_injected).toBe(6);
            expect(cIgnored.times_referenced || 0).toBe(0);
            expect(cIgnored.salience).toBeLessThan(0.55);
        });
    });

    describe('clock parsing and transition validation', () => {
        it('picks the last explicit time-of-day cue and validates linear transitions', () => {
            expect(parseWeekday('Later that Thursday afternoon')).toBe(4);
            expect(parseTimeOfDay('After midnight, the next morning arrived cold')).toBe('morning');
            expect(formatStoryClockLabel({ story_day: 4, last_coord: '2.1', weekday: 4, time_of_day: 'evening' })).toBe('Day 4 · Thu evening');

            const backSameDay = validateTransitionClock({
                prevClock: { story_day: 2, weekday: 2, time_of_day: 'evening' },
                nextDay: 2,
                transitionText: 'That morning at dawn',
                timelineMode: 'linear'
            });
            expect(backSameDay.ok).toBe(false);
            expect(backSameDay.warning).toContain('evening -> dawn');

            const settingOnly = validateTransitionClock({
                prevClock: { story_day: 2, weekday: 2, time_of_day: 'evening' },
                nextDay: 2,
                transitionText: 'Moments later',
                settingText: 'Morning sunlight still painted the old mural.',
                timelineMode: 'linear'
            });
            expect(settingOnly.ok).toBe(true);

            const flashback = validateTransitionClock({
                prevClock: { story_day: 5, weekday: 5, time_of_day: 'night' },
                nextDay: 2,
                transitionText: 'Thursday morning',
                timelineMode: 'flashback'
            });
            expect(flashback.ok).toBe(true);

            const badWeekday = validateTransitionClock({
                prevClock: { story_day: 1, weekday: 1, time_of_day: 'morning' },
                nextDay: 3,
                transitionText: 'Two days later, Friday morning',
                timelineMode: 'linear'
            });
            expect(badWeekday.ok).toBe(false);
            expect(badWeekday.warning).toContain('Wed');
        });
    });

    describe('deterministic pull, auto-cues, fallback demotion, and unified renderer', () => {
        it('returns capped characterCanon, scoped hazards, and flashback/gap-guarded cross-break handoffs', () => {
            const memory = createEmptyUnifiedMemory();
            const plaza = mustCreate(memory, { canonical_name: 'Market Plaza', primitive: 'place' }, '0.0');
            const dock = mustCreate(memory, { canonical_name: 'East Dock', primitive: 'place' }, '0.0');
            const hero = ensureCharacterRefEntity(memory, { id: 'char_hero', name: 'Amina Sato' }, '0.0');

            for (let i = 1; i <= 5; i++) {
                memory.canon_entries.push(
                    makeCanon({
                        id: `char_c_${i}`,
                        topic: `Habit ${i}`,
                        statement: `Amina fact number ${i} about harbor navigation.`,
                        entity_ids: [hero.id],
                        salience: 0.4 + i * 0.1
                    })
                );
            }
            commitPinnedFlag(memory, { entity_id: plaza.id, statement: 'Collapsed awning blocks the north stall.', flag_kind: 'hazard' }, '1.1');
            commitPinnedFlag(memory, { entity_id: dock.id, statement: 'Broken mooring chain swings near pier 4.', flag_kind: 'hazard' }, '1.1');
            memory.scene_handoffs.push({
                coord: '1.2',
                story_day: 2,
                bullets: ['Amina stowed the ledger.', 'The harbor bell rang twice.', 'Extra third bullet omitted.']
            });

            const sceneBp = {
                setting: 'Market Plaza',
                characters_present: ['Amina Sato']
            } as unknown as SceneBlueprint & Record<string, unknown>;
            const resolved = resolveBlueprintEntities(memory, [{ id: hero.id, name: 'Amina Sato' }], sceneBp);

            const crossBreak = runDeterministicPull(memory, resolved, {
                targetCoord: '2.1',
                effectiveStoryDay: 4,
                isContinuous: false,
                timelineMode: 'linear',
                prevCoord: '1.2'
            });
            expect(crossBreak.characterCanon).toHaveLength(3);
            expect(crossBreak.handoffBullets).toHaveLength(2);
            expect(crossBreak.handoffMeta?.isCrossBreak).toBe(true);
            expect(crossBreak.pinnedFlags.some((f) => f.statement.includes('north stall'))).toBe(true);
            expect(crossBreak.pinnedFlags.some((f) => f.statement.includes('mooring chain'))).toBe(false);

            const tooFar = runDeterministicPull(memory, resolved, {
                targetCoord: '2.1',
                effectiveStoryDay: 15,
                isContinuous: false,
                timelineMode: 'linear',
                prevCoord: '1.2'
            });
            expect(tooFar.handoffBullets).toHaveLength(0);

            const flashback = runDeterministicPull(memory, resolved, {
                targetCoord: '2.1',
                effectiveStoryDay: 3,
                isContinuous: false,
                timelineMode: 'flashback',
                prevCoord: '1.2'
            });
            expect(flashback.handoffBullets).toHaveLength(0);
        });

        it('keeps auto-cues hit-only with zero verify hints or unestablished markers', async () => {
            const memory = createEmptyUnifiedMemory();
            mustCreate(memory, { canonical_name: 'Signal Tower', primitive: 'object' }, '0.0');
            memory.canon_entries.push(
                makeCanon({
                    id: 'c_tower',
                    topic: 'Signal Tower lore',
                    statement: 'The Signal Tower uses rotating amber lenses during winter storms.'
                })
            );
            const scene = {
                number: '1.2',
                objective: 'Inspect the Signal Tower before the deadline.',
                scene_events: 'She remembered the forgotten oath from years ago about an unseen vessel.'
            } as unknown as SceneBlueprint & Record<string, unknown>;
            expect(extractAutomaticFactCues(scene, memory.entities).length).toBeGreaterThanOrEqual(1);

            const story: PipelineStory = { id: 's_auto', memory, cast: [], scenes: { '1': [scene] } };
            const ctx = {
                getEmbeddingService: () => null,
                getVectorStore: () => null
            } as unknown as PipelineRuntimeContext;

            const res = await assembleSceneMemoryContext({
                ctx,
                story,
                scene,
                sequenceData: { number: 1 },
                seqIdx: 0,
                sceneIdx: 1
            });
            expect(res.injectedCanonIds).toContain('c_tower');
            expect(res.relevantLoreContent).toContain('Signal Tower lore');
            expect(res.relevantLoreContent).not.toMatch(/unestablished|verify via/i);
        });

        it('demotes Status Quo Setting canon relative to prose_derived entries in fallback sweep', async () => {
            const entries: CanonEntry[] = [
                makeCanon({
                    id: 'sq_0',
                    topic: 'Status Quo Setting',
                    authority: 'user_canon',
                    salience: 0.9,
                    statement: 'The coastal archive houses maritime maps, brass astrolabes, and storm logs.'
                }),
                makeCanon({
                    id: 'pd_hit',
                    topic: 'Storm logs rule',
                    authority: 'prose_derived',
                    salience: 0.6,
                    times_injected: 2,
                    times_referenced: 2,
                    statement: 'Storm logs from the coastal archive must stay sealed inside copper tubes.'
                })
            ];
            const hits = await runKeywordFallbackSweep({
                storyId: 's_fb',
                beatText: 'coastal archive storm logs copper',
                entries,
                demoteStatusQuo: true,
                maxHits: 2
            });
            expect(hits[0]?.id).toBe('pd_hit');
        });

        it('shares formatBudgetedPhysicalStateLines with compileActiveState and caps verbose handoffs', () => {
            const memory = createEmptyUnifiedMemory();
            const hero = ensureCharacterRefEntity(memory, { id: 'char_h', name: 'Nadia' }, '0.0');
            commitSlotUpdate(memory, { entity_id: hero.id, slot_key: 'injury_severity', value: 'moderate' }, '1.1', 1);
            commitPinnedFlag(memory, { entity_id: hero.id, statement: 'Deliver the treaty before sunset.', flag_kind: 'deadline', due_day: 2 }, '1.1');
            memory.scene_handoffs.push({ coord: '1.1', story_day: 1, bullets: ['A'.repeat(220), 'B'.repeat(220)] });

            const resolved = resolveBlueprintEntities(
                memory,
                [{ id: hero.id, name: 'Nadia' }],
                { characters_present: ['Nadia'] } as unknown as SceneBlueprint & Record<string, unknown>
            );
            const pull = runDeterministicPull(memory, resolved, { targetCoord: '1.2', effectiveStoryDay: 5, isContinuous: true });
            const formatted = formatBudgetedPhysicalStateLines(memory, pull, { maxStateChars: 320 });
            expect(formatted.physicalLines.some((l) => l.includes('injury_severity'))).toBe(true);
            expect(formatted.flagLines.some((l) => l.includes('overdue'))).toBe(true);

            memory.world_clock = { story_day: 5, last_coord: '1.1' };
            const compiled = compileActiveState(
                { memory } as unknown as Parameters<typeof compileActiveState>[0],
                { number: '1.2', characters_present: ['Nadia'] },
                [{ id: 'char_h', name: 'Nadia' }],
                { sequence: 1, scene: 2, proseMode: true }
            );
            expect(compiled).toContain('injury_severity');
            expect(compiled).toContain('overdue');
        });
    });

    describe('health analysis, Archivist multi-turn/temperature, and UI repair strips', () => {
        it('detects all structural health defects (including parenthetical orphan places) and missing keys', () => {
            expect(hasMissingCloudEmbeddingKey('gemini', { apiKey: '' })).toBe(true);
            expect(hasMissingCloudEmbeddingKey('gemini', { apiKey: 'key_set' })).toBe(false);
            expect(hasMissingCloudEmbeddingKey('llamacpp', { apiKey: '' })).toBe(false);

            const memory = createEmptyUnifiedMemory();
            memory.world_clock = { story_day: 6, last_coord: '4.1' };
            const house = mustCreate(memory, { canonical_name: 'Elm Street House (North Wing)', primitive: 'place' }, '0.0');
            const room = mustCreate(memory, { canonical_name: 'Kitchen at Elm Street House', primitive: 'place', parent_place_id: null }, '1.1');
            room.aliases.push('it');
            const lamp = mustCreate(memory, { canonical_name: 'Brass Lamp', primitive: 'object' }, '1.1');
            commitCustodyTransfer(memory, { object_id: lamp.id, to_holder_id: room.id }, '1.1');
            commitSlotUpdate(memory, { entity_id: lamp.id, slot_key: 'custody_state', value: 'carried' }, '1.1', 1);
            memory.entities.obj_dup_lamp = {
                id: 'obj_dup_lamp',
                primitive: 'object',
                subtype: 'prop',
                canonical_name: 'The Brass Lamp',
                aliases: [],
                created_coord: '2.1',
                merged_into_id: null
            };
            commitPinnedFlag(memory, { entity_id: house.id, statement: 'Pay rent', flag_kind: 'deadline', due_day: 3 }, '1.1');
            memory.canon_entries.push(
                makeCanon({ id: 'sq0', topic: 'Status Quo Setting', authority: 'user_canon', statement: 'First paragraph here with enough details to match completely. Second paragraph here with enough details to match completely.' }),
                makeCanon({ id: 'sq1', topic: 'Status Quo Setting', authority: 'user_canon', statement: 'Second paragraph here with enough details to match completely.' })
            );

            const report = analyzeMemoryHealth(memory, { embeddingProvider: 'gemini', hasMissingEmbeddingKey: true });
            const kinds = new Set(report.issues.map((i) => i.kind));
            expect(kinds.has('embeddings_inactive')).toBe(true);
            expect(kinds.has('orphan_place')).toBe(true);
            expect(kinds.has('custody_slot_mismatch')).toBe(true);
            expect(kinds.has('overdue_flag')).toBe(true);
            expect(kinds.has('duplicate_entity')).toBe(true);
            expect(kinds.has('low_signal_alias')).toBe(true);
            expect(kinds.has('status_quo_duplicate')).toBe(true);
            expect(report.issues.find((i) => i.kind === 'orphan_place')?.suggestedParentId).toBe(house.id);
        });

        it('chains multi-turn messages for Archivist Call 2 only on clean Call 1 JSON and non-Gemini providers', async () => {
            const calls: Array<{ logName: string; extra: unknown }> = [];
            const makeCtx = (provider: string, call1Reply: string): PipelineRuntimeContext =>
                ({
                    callAI: vi.fn(async (_p, _s, _j, logName, _r, extra) => {
                        calls.push({ logName, extra });
                        return logName === 'Archivist (1/2)' ? call1Reply : '{"slot_updates":[]}';
                    }) as CallAiFn,
                    getEffectiveModelConfig: () => ({ provider, model: 'test-model' })
                }) as unknown as PipelineRuntimeContext;

            const run = (provider: string, reply: string) =>
                extractPostSceneMemoryDeltas({
                    ctx: makeCtx(provider, reply),
                    storyState: { id: 's1' },
                    memory: createEmptyUnifiedMemory(),
                    scene: { id: '1.1' },
                    proseText: 'A quiet hallway.',
                    activeCast: [],
                    sceneCoord: '1.1',
                    effectiveStoryDay: 1,
                    isContinuous: true,
                    settingId: null
                });

            await run('basalt', '{"scene_summary_bullets":["Beat happened."]}');
            expect(calls[0].extra).toMatchObject({ temperature: 0.15 });
            const c2 = calls[1].extra as { temperature?: number; messages?: Array<{ role: string; content: string }> };
            expect(c2.temperature).toBe(0.15);
            expect(c2.messages).toHaveLength(4);
            expect(c2.messages?.every((m) => !m.content.includes('__ELLIPSIS_CACHE_POINT__'))).toBe(true);

            calls.length = 0;
            await run('gemini', '{"scene_summary_bullets":["Beat happened."]}');
            expect((calls[1].extra as { messages?: unknown }).messages).toBeUndefined();

            calls.length = 0;
            await run('basalt', 'not valid json {{{');
            expect((calls[1].extra as { messages?: unknown }).messages).toBeUndefined();
        });

        it('defaults dispatchAI temperature to 0.15 for Archivist and Canon Gate log names', async () => {
            const seenTemps: Array<number | undefined> = [];
            const origFetch = globalThis.fetch;
            globalThis.fetch = vi.fn(async (_url, init) => {
                const body = JSON.parse(String((init as RequestInit)?.body || '{}')) as { temperature?: number };
                seenTemps.push(body.temperature);
                return new Response(JSON.stringify({ choices: [{ message: { content: '{}' } }] }), {
                    status: 200,
                    headers: { 'content-type': 'application/json' }
                });
            }) as typeof fetch;
            try {
                const settings: AiDispatchSettings = {
                    modelSettings: { apiProvider: 'nanogpt', devProvider: 'nanogpt', nanoGptModel: 'test-model' },
                    thinkingSettings: {},
                    nanoGptKey: 'test-key',
                    apiTimeout: 30
                };
                await dispatchAI({ prompt: 'p', systemPrompt: 's', isJson: false, logName: 'Archivist (1/2)', modelRoleOrSize: 'dev' }, settings);
                await dispatchAI({ prompt: 'p', systemPrompt: 's', isJson: false, logName: 'Archivist Canon Gate', modelRoleOrSize: 'dev' }, settings);
                expect(seenTemps).toEqual([0.15, 0.15]);
            } finally {
                globalThis.fetch = origFetch;
            }
        });
    });
});
