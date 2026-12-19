import { describe, expect, it, vi } from 'vitest';
import { NARRATIVE_MODES } from '@/config';
import { applyStructuralEdits } from '@/domain/editing';
import { normalizeSceneBlueprint } from '@/domain/story';
import {
    normalizeSceneOutputFormatting,
    validateStructuralOutput
} from '@/domain/validation';
import { parseSceneBlueprints } from '@/pipeline/sceneBlueprintParser';
import { generateScenes } from '@/pipeline/sceneBlueprints';
import type { CallAiFn, PipelineRuntimeContext } from '@/pipeline';

function makeTestCtx(story: Record<string, unknown>, callAI: CallAiFn): PipelineRuntimeContext {
    let liveStory = { ...story };
    return {
        getStory: () => liveStory as never,
        setStory: (updater: unknown) => {
            liveStory = (typeof updater === 'function'
                ? (updater as (prev: Record<string, unknown>) => Record<string, unknown>)(liveStory)
                : updater) as Record<string, unknown>;
            return liveStory as never;
        },
        getSelectedSequence: () => 0,
        getAllNarrativeModes: () => NARRATIVE_MODES,
        getEnableReview: () => true,
        getEnableNarrativeLenses: () => true,
        getSlopConfig: () => ({ enableSlopAudit: false, enableUpstreamNameAudit: false }),
        getApiProvider: () => 'gemini',
        getAutoExtractLore: () => false,
        getFeedbackLedger: () => ({}),
        setFeedbackLedger: vi.fn(),
        retrieveContext: vi.fn(async () => []),
        callAI,
        setLoading: vi.fn(),
        setLoadingStep: vi.fn(),
        setActivePipelineWork: vi.fn(),
        showToast: vi.fn(),
        logPipelineValidation: vi.fn(),
        logPipelineError: vi.fn(),
        saveStory: vi.fn(async () => {}),
        updateMemory: vi.fn()
    } as unknown as PipelineRuntimeContext;
}

describe('Scene Surgical Editing, Validation, Dual Parsing & Escalation', () => {
    it('applyStructuralEdits supports insert_before and insert_after on <scene> using <scene_id> or <number>', () => {
        const xml = `<response><scenes>
  <scene><scene_id>2.1</scene_id><title>First</title></scene>
  <scene><scene_id>2.2</scene_id><title>Second</title></scene>
</scenes></response>`;
        const edits = `<edits>
  <structural_edit>
    <action>insert_before</action>
    <target_tag>scene</target_tag>
    <target_identifier_tag>number</target_identifier_tag>
    <target_identifier_value>2.1</target_identifier_value>
    <new_content><scene><scene_id>2.0</scene_id><is_bridge_scene>true</is_bridge_scene><title>Bridge</title></scene></new_content>
  </structural_edit>
</edits>`;
        const report = applyStructuralEdits(xml, edits);
        expect(report.applied).toHaveLength(1);
        expect(report.failed).toHaveLength(0);
        expect(report.text.indexOf('<scene_id>2.0</scene_id>')).toBeLessThan(
            report.text.indexOf('<scene_id>2.1</scene_id>')
        );
    });

    it('normalizeSceneOutputFormatting heals unclosed tags without fabricating missing scenes', () => {
        const raw = `<scene><scene_id>1.1</scene_id><scene_events>Mara opens the gate.`;
        const report = normalizeSceneOutputFormatting(raw);
        expect(report.repaired).toBe(true);
        expect(report.rawOutput).toContain('</scene_events>');
        expect(report.rawOutput).toContain('</scene>');
        expect(report.rawOutput).toContain('<scenes>');
        expect(report.rawOutput).toContain('</response>');
        expect((report.rawOutput.match(/<scene(?:\s|>)/g) || [])).toHaveLength(1);
    });

    it('parseSceneBlueprints dual-parses plain-craft tags, clamps pre-reveal LEARNS shifts, preserves structured commitments, and never auto-dumps Scene N.1 clues', () => {
        const story = {
            cast: [
                { id: 'c1', name: 'Mara Vance', role: 'Protagonist' },
                { id: 'c2', name: 'Dov Kestrel', role: 'Inspector' }
            ],
            secret_vault: [
                {
                    id: 'sec_1',
                    title: 'The Hollow Buoy',
                    truth: 'Dov hid the bullion inside Buoy Seven.',
                    status: 'hidden',
                    reveal_anchor: { act_number: 2, sequence_number: 4 },
                    clue_schedule: [
                        { sequence_number: 1, scene_number: 1, behavioral_directive: 'Fresh paint on Buoy Seven' }
                    ]
                }
            ]
        };

        const xml = `<response><scenes>
  <scene>
    <scene_id>1.1</scene_id>
    <title>Morning Tally</title>
    <scene_style>VERBAL_SPARRING</scene_style>
    <pov_character>Mara Vance</pov_character>
    <characters_present>Mara Vance, Dov Kestrel</characters_present>
    <setting>Pier Four</setting>
    <opening_bridge>Direct continuation from dawn watch</opening_bridge>
    <opening_state>Mara holds the brass ledger beside the winch.</opening_state>
    <staging_and_atmosphere>Cold mist hangs over the creaking pier planks and stacked crates.</staging_and_atmosphere>
    <goal>Verify the night tally</goal>
    <immediate_friction>Dov blocks access to the second drawer.</immediate_friction>
    <physical_activity>Checking cargo tags against the manifest</physical_activity>
    <scene_events>Mara confronts Dov over the missing customs stamp, presses him on the tide log, and notices fresh paint on his sleeve before stepping back.</scene_events>
    <pov_inner_tension>Afraid her crew will take the blame.</pov_inner_tension>
    <counterpart_pressure>Dov insists the tally was settled at midnight.</counterpart_pressure>
    <turning_point>Dov drops the drawer key into his coat pocket.</turning_point>
    <stakes_shift>Routine -> Suspicious</stakes_shift>
    <scene_dynamics>Subtextual Evasion, Environmental Friction, Direct Engagement</scene_dynamics>
    <active_threads><thread id="T1">Customs stamp missing</thread></active_threads>
    <thread_collision>Investigating T1 alerts Dov on T2.</thread_collision>
    <story_commitments>
      <commitment><description>Buoy paint</description><exact_terms>Green oxide smudge</exact_terms><consequence>Explained as routine dock repair</consequence></commitment>
    </story_commitments>
    <relationship_shift><shift from="Mara Vance" to="Dov Kestrel" feeling="Guarded distrust" trigger="Pocketed key" /></relationship_shift>
    <secret_tension>MODERATE</secret_tension>
    <knowledge_shifts><shift character="Mara Vance" about="sec_1" change="LEARNS" trigger="Green paint smudge" /></knowledge_shifts>
    <exit_hook>Mara heads for the outer mooring.</exit_hook>
  </scene>
  <scene>
    <scene_id>1.2</scene_id>
    <title>Quiet Quay</title>
    <pov_character>Mara Vance</pov_character>
    <characters_present>Mara Vance</characters_present>
    <setting>Outer Mooring</setting>
    <scene_events>Mara walks the quiet mooring alone to check the tide gauges without triggering any new clue.</scene_events>
    <stakes_shift>Suspicious -> Resolved</stakes_shift>
    <exit_hook>Fog clears over the bay.</exit_hook>
  </scene>
</scenes></response>`;

        const parsed = parseSceneBlueprints({
            rawText: xml,
            storyToUse: story as never,
            seqIdx: 0,
            currentSeqNum: 1,
            allNarrativeModes: NARRATIVE_MODES
        });

        expect(parsed).toHaveLength(2);
        const s1 = parsed[0];
        expect(s1.dominant_narrative_mode).toBe('VERBAL_SPARRING');
        expect(s1.modality_hand).toHaveLength(2);
        expect(s1.active_thread_ids).toEqual(['T1']);
        expect(s1.thread_weaving_notes).toContain('alerts Dov');
        expect(s1.plot_commitments).toEqual([
            {
                description: 'Buoy paint',
                exact_terms: 'Green oxide smudge',
                consequence: 'Explained as routine dock repair'
            }
        ]);
        expect(s1.relationship_changes).toHaveLength(1);
        // Pre-reveal LEARNS clamped to ELEVATE_SUSPICION / SUSPECTS_TRUE <= 0.55
        const deltas = (s1.target_epistemic_deltas || []) as Array<Record<string, unknown>>;
        expect(deltas[0]).toMatchObject({
            holder: 'Mara Vance',
            proposition_id: 'sec_1',
            operation: 'ELEVATE_SUSPICION',
            to_stance: 'SUSPECTS_TRUE'
        });
        expect(Number(deltas[0]?.to_confidence)).toBeLessThanOrEqual(0.55);

        // No blind auto-dump when knowledge_shifts is empty on Scene 1.2
        expect(parsed[1].target_epistemic_deltas).toEqual([]);

        const doubtParsed = parseSceneBlueprints({
            rawText: xml.replace(
                '<shift character="Mara Vance" about="sec_1" change="LEARNS" trigger="Green paint smudge" />',
                '<shift character="Mara Vance" about="prop_1" change="DOUBTS" trigger="Contradictory log" />'
            ),
            storyToUse: story as never,
            seqIdx: 0,
            currentSeqNum: 1,
            allNarrativeModes: NARRATIVE_MODES
        });
        const doubtDeltas = (doubtParsed[0].target_epistemic_deltas || []) as Array<
            Record<string, unknown>
        >;
        expect(doubtDeltas[0]).toMatchObject({
            holder: 'Mara Vance',
            proposition_id: 'prop_1',
            operation: 'INVALIDATE',
            to_stance: 'DOUBTS',
            to_confidence: 0.25,
            trigger_clue: 'Contradictory log'
        });

        // normalizeSceneBlueprint preserves object commitments without [object Object]
        const renormalized = normalizeSceneBlueprint(s1, 0, 1, story.cast as never);
        expect(renormalized.plot_commitments).toEqual(s1.plot_commitments);
    });

    it('validateStructuralOutput enforces bridge caps, pre-reveal secret scrub, reveal coverage, and 1-cast tolerance', () => {
        const twoBridges = validateStructuralOutput(
            'Scene Agent',
            {
                scenes: [
                    { number: '2.1', scene_type: 'PROACTIVE', is_bridge_scene: true, value_shift: { start_state: 'A', end_state: 'B' }, characters_present: ['Mara'] },
                    { number: '2.2', scene_type: 'REACTIVE', is_bridge_scene: true, value_shift: { start_state: 'B', end_state: 'C' }, characters_present: ['Mara'] },
                    { number: '2.3', scene_type: 'PROACTIVE', value_shift: { start_state: 'C', end_state: 'D' }, characters_present: ['Mara'] }
                ]
            },
            { cast: [{ id: 'c1', name: 'Mara' }], length_floor: 3 }
        );
        expect(twoBridges.valid).toBe(false);
        expect(twoBridges.errors.some((e) => e.includes('At most 1 continuity bridge'))).toBe(true);
        expect(twoBridges.errors.some((e) => e.includes('Consecutive continuity bridge'))).toBe(true);

        // 1-cast story with 3 consecutive solo scenes is allowed
        const oneCast = validateStructuralOutput(
            'Scene Agent',
            {
                scenes: [
                    { number: '1.1', scene_type: 'PROACTIVE', value_shift: { start_state: 'A', end_state: 'B' }, characters_present: ['Mara'] },
                    { number: '1.2', scene_type: 'REACTIVE', value_shift: { start_state: 'B', end_state: 'C' }, characters_present: ['Mara'] },
                    { number: '1.3', scene_type: 'PROACTIVE', value_shift: { start_state: 'C', end_state: 'D' }, characters_present: ['Mara'] }
                ]
            },
            { cast: [{ id: 'c1', name: 'Mara' }], length_floor: 3 }
        );
        expect(oneCast.valid).toBe(true);

        // Pre-reveal secret leak caught deterministically
        const leakCheck = validateStructuralOutput(
            'Scene Agent',
            {
                scenes: [
                    {
                        number: '1.1',
                        scene_type: 'PROACTIVE',
                        scene_events: 'Mara discovers that Dov secretly sank the customs barge in the northern channel.',
                        value_shift: { start_state: 'A', end_state: 'B' },
                        characters_present: ['Mara']
                    }
                ]
            },
            {
                cast: [{ id: 'c1', name: 'Mara' }],
                length_floor: 1,
                sequence_number: 1,
                secret_vault: [
                    {
                        id: 'sec_1',
                        title: 'Sunken Barge',
                        truth: 'Dov secretly sank the customs barge in the northern channel.',
                        status: 'hidden',
                        reveal_anchor: { sequence_number: 3 }
                    }
                ]
            }
        );
        expect(leakCheck.valid).toBe(false);
        expect(leakCheck.errors.some((e) => e.includes('prematurely discloses unrevealed secret'))).toBe(true);
    });

    it('generateScenes runs unified sceneReview + surgical insert_before bridge repair without discarding strong scenes', async () => {
        const makeSceneXml = (id: string, title: string, extra = '') => `<scene>
  <scene_id>${id}</scene_id>
  <title>${title}</title>
  <scene_style>RELATIONAL</scene_style>
  <pov_character>Mara Vance</pov_character>
  <characters_present>Mara Vance, Dov Kestrel</characters_present>
  <setting>Pier Four</setting>
  <opening_bridge>Direct pickup</opening_bridge>
  <opening_state>Mara stands at the quay.</opening_state>
  <staging_and_atmosphere>Mist over wet planks and harbor lanterns.</staging_and_atmosphere>
  <goal>Question Dov about the seal.</goal>
  <scene_events>Mara questions Dov beside the customs winch, presses him on the tide log, and spots a wet rope coil before parting.</scene_events>
  <turning_point>Dov avoids her eyes.</turning_point>
  <stakes_shift>Wary -> Guarded</stakes_shift>
  <exit_hook>Footsteps echo on the pier.</exit_hook>${extra}
</scene>`;

        const initialScenes = `<response><scenes>
${makeSceneXml('1.1', 'Pier Confrontation')}
${makeSceneXml('1.2', 'Ledger Room')}
${makeSceneXml('1.3', 'Gatehouse')}
${makeSceneXml('1.4', 'Night Watch')}
</scenes></response>`;

        let reviewCalls = 0;
        const callAI = vi.fn(async (_prompt: string, _sys: string, _j: boolean, logName: string) => {
            if (String(logName).includes('Scene Agent (Attempt')) {
                return initialScenes;
            }
            if (String(logName).includes('Review')) {
                reviewCalls++;
                if (reviewCalls === 1) {
                    return `<response>
  <status>FAIL</status>
  <critique_analysis>Scene 1.1 jumps across the harbor without bridging the ferry crossing.</critique_analysis>
  <issues>
    <issue>
      <severity>CRITICAL</severity>
      <category>CONTINUITY_BRIDGE</category>
      <location>Before Scene 1.1</location>
      <description>Characters need a brief crossing scene before Pier Four.</description>
      <fix_suggestion>POINT A: Ferry landing. POINT B: Pier Four quay. Insert one lean bridge scene.</fix_suggestion>
    </issue>
  </issues>
  <deviation_reasons><reason>Insert continuity bridge before Scene 1.1.</reason></deviation_reasons>
</response>`;
                }
                return '<response><status>PASS</status><critique_analysis>Bridge inserted cleanly.</critique_analysis></response>';
            }
            if (String(logName).includes('Surgical Editor')) {
                return `<edits>
  <structural_edit>
    <action>insert_before</action>
    <target_tag>scene</target_tag>
    <target_identifier_tag>scene_id</target_identifier_tag>
    <target_identifier_value>1.1</target_identifier_value>
    <new_content>${makeSceneXml('1.0', 'Ferry Crossing', '\n  <is_bridge_scene>true</is_bridge_scene>')}</new_content>
  </structural_edit>
</edits>`;
            }
            return initialScenes;
        });

        const story = {
            id: 'surg-1',
            concept: 'Harbor audit.',
            target_word_count: 60000,
            cast: [
                { id: 'c1', name: 'Mara Vance', role: 'Protagonist' },
                { id: 'c2', name: 'Dov Kestrel', role: 'Inspector' }
            ],
            sequences: [{ number: 1, parent_act: 1, title: 'Arrivals', description: 'Harbor check.' }],
            scenes: {},
            lore: []
        };
        const ctx = makeTestCtx(story, callAI as unknown as CallAiFn);
        const result = (await generateScenes(ctx, 0, story, true, false)) as Record<string, unknown>;
        const savedScenes = ((result.scenes as Record<string, unknown[]>)['0'] || []) as Array<Record<string, unknown>>;

        expect(savedScenes).toHaveLength(5);
        expect(savedScenes[0].title).toBe('Ferry Crossing');
        expect(savedScenes[0].is_bridge_scene).toBe(true);
        expect(savedScenes[1].title).toBe('Pier Confrontation');
        expect(savedScenes[4].title).toBe('Night Watch');
        expect(reviewCalls).toBe(2);
    });
});
