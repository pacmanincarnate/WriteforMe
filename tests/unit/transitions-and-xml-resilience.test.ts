import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_STORY_FORM, NARRATIVE_MODES, bankStoryForm } from '@/config';
import { formatWriterTransitionHorizon } from '@/domain/continuity';
import {
    auditBookendSpineIntegrity,
    auditScenePlanCoherence,
    auditSequencePlanCoherence,
    bookendsShape,
    parseSpineEntries,
    sequencePlannerBookendsBlock,
    type SpineEntry,
    type StoryDestination
} from '@/domain/story';
import { buildProseContext } from '@/pipeline/proseContext';
import { inferCharacterPronouns } from '@/pipeline/continuityBannedEntityRepair';
import { auditTier01Entities } from '@/pipeline/initStoryConceptAudit';
import { parseSceneBlueprints } from '@/pipeline/sceneBlueprintParser';
import { checkSceneForSecretLeaks } from '@/pipeline/secretLeak';
import type { PipelineRuntimeContext, PipelineStory } from '@/pipeline/context';
import { PROMPTS, SAFEGUARD_PROMPTS } from '@/prompts';
import { extractAllTags, extractTag } from '@/utils';

vi.mock('@/stores', async (orig) => {
    const actual = (await orig()) as Record<string, unknown>;
    return {
        ...actual,
        getFeatureOptions: () => ({
            ...((actual.DEFAULT_FEATURE_OPTIONS as Record<string, unknown>) || {}),
            secretLeakCheck: 'fix'
        })
    };
});

const DESTINATION: StoryDestination = {
    opening: {
        event: 'While scavenging the silt-choked ruins near the border, Enoch brushes a pulsing obsidian relic unearthed by Mercy Dunn.',
        stakes: 'Clan patrols spot the flare.',
        no_return: 'Anonymity is shattered.'
    },
    midpoint: {
        event: 'Enoch and Mercy are cornered in a collapsing cavern and he shatters the stone wall to save her.',
        stakes: 'Every hunter witnesses his power.',
        no_return: 'Hiding is impossible.'
    },
    closing: {
        event: 'Enoch stands knee-deep in the churned mud of the Bone Flats, his notched hunting knife snapped in half, holding the jagged shard against his glowing sigil.',
        stakes: 'The survival of memory rests on him.',
        no_return: 'He can never return to anonymity.'
    }
};

describe('XML closing-tag resilience, Bookends seam integrity, and outline coherence gates', () => {
    beforeEach(() => vi.clearAllMocks());

    it('recovers <status_quo> and <sequence_anchor> when local LLMs mutate the closing tag name', () => {
        const conceptXml = `<response>
  <heart_of_the_dilemma>Stay safe or speak truth?</heart_of_the_dilemma>
  <status_quo>
    The Bone Flats hum at dusk. Scavengers trade copper at the Bone Market.
  </status_opoulos>
  <character_briefs>
    <brief><id>C1</id><name>Enoch Morrow</name></brief>
  </character_briefs>
</response>`;
        expect(extractTag(conceptXml, 'status_quo')).toContain('The Bone Flats hum at dusk.');
        expect(extractTag(conceptXml, 'missing_tag')).toBe('');

        const spineXml = `<response>
  <sequence_anchor>
    <number>3</number>
    <opens>Opens three.</opens>
    <closes>Closes three.</closes>
    <stakes>Stakes three.</stakes>
  </seed_anchor>
  <sequence_anchor>
    <number>9</number>
    <opens>Opens nine.</opens>
    <closes>Closes nine.</closes>
    <stakes>Stakes nine.</stakes>
  </sequence_anchor>
</response>`;
        expect(extractAllTags(spineXml, 'sequence_anchor')).toHaveLength(2);
        const parsed = parseSpineEntries(spineXml, [9, 3]);
        expect(parsed.map((e) => e.number)).toEqual([3, 9]);
    });

    it('does not false-positive duplicate_anchor on valid adjacent sequences sharing their seam', () => {
        const shape = bookendsShape(DEFAULT_STORY_FORM);
        const seq3: SpineEntry = {
            number: 3,
            opens: 'The Directorate patrol drone sweeps the sorting station scrap heaps while Cheryl hides.',
            closes: 'Cheryl pries the singed memory-core from the grime-caked interface as the metal warms with a steady pulse.',
            stakes: 'Her cover is strained.'
        };
        const seq4: SpineEntry = {
            number: 4,
            opens: 'Cheryl pries the singed memory-core from the grime-caked interface as the metal warms with a steady pulse.',
            closes: 'The sorting station alarm klaxon wails as the Directorate patrol drone locks its searchlight onto the bay doors.',
            stakes: 'Her safe hiding spot turns into a trap.'
        };
        expect(auditBookendSpineIntegrity([seq4], [seq3], DESTINATION, shape)).toEqual([]);
    });

    it('withholds <closing_scene> from pre-final sequence batches and flags closing_scene copies + Seq 1 preemption', () => {
        const bookends = {
            destination: DESTINATION,
            spine: [{ number: 2, opens: DESTINATION.opening.event, closes: 'They flee into a crevice.', stakes: 'Hunted.' }]
        };
        const earlyBatch = sequencePlannerBookendsBlock({ bookends }, { batchTo: 5 });
        expect(earlyBatch).not.toContain('<closing_scene>');

        const finalBatch = sequencePlannerBookendsBlock({ bookends }, { batchTo: 8 });
        expect(finalBatch).toContain('<closing_scene>');

        const seqIssues = auditSequencePlanCoherence(
            [
                {
                    number: 1,
                    starting_state: DESTINATION.opening.event,
                    sequence_climax: 'The patrol spots them.',
                    ending_hook: 'They run.'
                },
                {
                    number: 5,
                    starting_state: 'Tunnels.',
                    sequence_climax: 'Fight.',
                    ending_hook: DESTINATION.closing.event
                }
            ],
            { bookends },
            DEFAULT_STORY_FORM
        );
        expect(seqIssues).toHaveLength(2);
        expect(seqIssues[0]).toContain('Sequence 1 prematurely stages');
        expect(seqIssues[1]).toContain('Sequence 5 prematurely copies <closing_scene>');

        const sceneIssues = auditScenePlanCoherence(
            [
                {
                    title: 'S2.3',
                    exit_hook: 'Heavy boots thud against the silt-slicked earth outside the fissure and the lead scout bellows Found them.'
                },
                {
                    title: 'S2.4',
                    exit_hook: 'Heavy boots thud against the silt-slicked earth outside the hollow and the lead scout bellows Found them.'
                }
            ],
            { bookends },
            2,
            DEFAULT_STORY_FORM
        );
        expect(sceneIssues).toHaveLength(1);
        expect(sceneIssues[0]).toContain('near-identical exit hooks');
    });

    it('renames Fichtean Curve Act 1 to Baseline & Crises and backfills blank pov_character', () => {
        const fichtean = bankStoryForm('fichtean')!;
        expect(fichtean.acts[0].title).toBe('Baseline & Crises');

        const rawXml = `<response><scenes>
          <scene><title>One</title><pov_character>Enoch Morrow</pov_character><setting>Flats</setting><characters_present>Enoch Morrow, Mercy Dunn</characters_present><goal>Dig</goal></scene>
          <scene><title>Two</title><pov_character></pov_character><setting>Ruins</setting><characters_present>Enoch Morrow, Mercy Dunn</characters_present><goal>Hide</goal></scene>
        </scenes></response>`;
        const parsed = parseSceneBlueprints({
            rawText: rawXml,
            storyToUse: {
                cast: [{ id: 'C1', name: 'Enoch Morrow', corner_role: 'MAIN_CHARACTER' }]
            } as PipelineStory,
            seqIdx: 1,
            currentSeqNum: 2,
            allNarrativeModes: NARRATIVE_MODES
        });
        expect(parsed[1].pov_character).toBe('Enoch Morrow');
    });

    it('frames Transition Horizon as unwritten future scene in buildProseContext and omits it during Seq 1 gate', () => {
        const story = {
            id: 's_trans',
            concept: 'Bone Flats survival.',
            cast: [{ id: 'C1', name: 'Enoch Morrow' }],
            sequences: [
                { number: 1, title: 'S1' },
                { number: 2, title: 'S2', starting_state: 'At the border ruins.' }
            ],
            scenes: {
                '1': [
                    { number: '2.1', title: 'Campfire', setting: 'Camp edge', exit_hook: 'Sun sets.' },
                    {
                        number: '2.2',
                        title: 'The Broken Choice',
                        setting: 'Camp edge by dying embers',
                        transition_jump: 'Immediate continuation',
                        entrance_conditions: 'Enoch and Mercy still crouched beside the dying fire.'
                    }
                ]
            }
        };
        const horizon = formatWriterTransitionHorizon({
            storyToUse: story as never,
            seq: 1,
            s: 0,
            sequenceData: story.sequences[1]
        });
        expect(horizon).toContain('UNWRITTEN FUTURE — DO NOT DRAMATIZE OR ENTER THIS SCENE YET');
        expect(horizon).toContain('still crouched beside the dying fire');

        const gated = formatWriterTransitionHorizon({
            storyToUse: story as never,
            seq: 1,
            s: 0,
            sequenceData: story.sequences[1],
            gateSeq1: true
        });
        expect(gated).toBe('');

        const proseCtx = buildProseContext({
            storyToUse: story as never,
            scene: story.scenes['1'][0] as never,
            sequenceData: story.sequences[1] as never,
            seq: 1,
            s: 0,
            activeCast: [{ name: 'Enoch Morrow' }] as never
        });
        expect(proseCtx).toContain('Transition Horizon — NEXT SCENE');
    });

    it('passes scrubbed public premise/inciting surface facts into secretLeakJudge without adding LLM calls', async () => {
        const prompts: string[] = [];
        const ctx = {
            callAI: vi.fn(async (prompt: string) => {
                prompts.push(prompt);
                return '<leaks></leaks>';
            })
        } as unknown as PipelineRuntimeContext;

        const story: PipelineStory = {
            id: 's_sec',
            concept: 'An outcast discovers an erased lineage.',
            inciting_incident: 'A relic marks Enoch with a glowing sigil across his forearm.',
            cast: [{ id: 'C1', name: 'Enoch Morrow' }],
            secret_vault: [
                {
                    id: 'sec_1',
                    title: 'The Living Archive',
                    truth: 'Enoch is a biological vessel physically manifesting stolen historical memory.',
                    status: 'concealed',
                    reveal_anchor: { act_number: 2, sequence_number: 6 }
                }
            ]
        };
        const prose = 'I stare down at the glowing mark on my forearm as the patrol horn echoes across the bone-choked ruins. '.repeat(4);

        const res = await checkSceneForSecretLeaks(ctx, {
            story,
            sequenceNumber: 2,
            prose,
            scene: { pov_character: 'Enoch Morrow', objective: 'Hide the glowing mark from the patrol.' }
        });

        expect(ctx.callAI).toHaveBeenCalledTimes(1);
        expect(res.leaks).toEqual([]);
        const povSection = extractTag(prompts[0], 'scene_pov');
        expect(povSection).toContain('Already-visible public premise/surface facts');
        expect(povSection).toContain('glowing sigil across his forearm');
        expect(povSection).not.toContain('biological vessel');
        expect(SAFEGUARD_PROMPTS.secretLeakJudge).toContain('Already-visible premise or surface phenomena');
        expect(PROMPTS.writingAgent).toContain('Transition Horizon');
        expect(PROMPTS.continuityBridgeAgent).toContain('Bidirectional Physical, Injury & Companion Parity');
    });

    it('infers character pronouns for banned-name repair and cascades renames across all cast fields including summary', async () => {
        expect(
            inferCharacterPronouns('Silas', 'Silas spends his days scraping rust off the hull.', {
                summary: 'Silas keeps his head down and avoids his crewmates.'
            })
        ).toBe('he');
        expect(
            inferCharacterPronouns('Kael', '', {
                summary: 'Kael guards her ledger fiercely against her rivals.'
            })
        ).toBe('she');

        const prompts: string[] = [];
        const ctx = {
            getSlopConfig: () => ({ nameAuditMode: 'fix' }),
            callAI: vi.fn(async (prompt: string) => {
                prompts.push(prompt);
                return '<replacements><replace old="Silas Vance" new="Arthur Bennett" /></replacements>';
            }),
            showToast: vi.fn(),
            logPipelineValidation: vi.fn()
        } as unknown as PipelineRuntimeContext;

        const res = await auditTier01Entities({
            ctx,
            conceptToUse: 'A dieselpunk salvage crew.',
            authorNoteToUse: '',
            primer: null,
            uploadedLoreChunks: [],
            statusQuo: 'Silas Vance spends his days scraping the outer hull of the Iron Lung.',
            startingCast: [
                {
                    id: 'C1',
                    name: 'Silas Vance',
                    role: 'Protagonist',
                    summary: 'Silas Vance hides his feelings behind his wrench.',
                    why_it_makes_sense: 'Silas Vance survived by staying invisible.',
                    core_flaw: 'Detachment',
                    core_desire: 'Quiet survival'
                }
            ],
            relationships: {}
        });

        expect(prompts[0]).toContain('pronouns: he/him');
        expect(res.startingCast[0].name).toBe('Arthur Bennett');
        expect(res.startingCast[0].summary).toBe('Arthur Bennett hides his feelings behind his wrench.');
        expect(res.startingCast[0].why_it_makes_sense).toBe('Arthur Bennett survived by staying invisible.');
        expect(res.auditedStatusQuo).toContain('Arthur Bennett spends his days');
    });

    it('catches cross-sequence duplication and later-sequence spine anchor copying in auditSequencePlanCoherence', () => {
        const seq6Close =
            'The heavy scarred wrench lies abandoned on the greasy deck plating of the engine room while pumps fall silent.';
        const sharedClimax =
            'The crew retreats into a panicked scramble to contain the spreading sludge leak while Austin watches.';
        const bookends = {
            destination: DESTINATION,
            spine: [
                { number: 4, opens: 'O4', closes: 'Arthur defends Katelyn in the corridor.', stakes: 'S4' },
                { number: 6, opens: 'O6', closes: seq6Close, stakes: 'S6' }
            ]
        };
        const issues = auditSequencePlanCoherence(
            [
                {
                    number: 4,
                    starting_state: 'Corridor confrontation begins.',
                    sequence_climax: sharedClimax,
                    ending_hook: seq6Close
                },
                {
                    number: 5,
                    starting_state: 'Sludge floods the lower deck.',
                    sequence_climax: sharedClimax,
                    ending_hook: seq6Close
                }
            ],
            { bookends },
            DEFAULT_STORY_FORM
        );
        expect(issues.some((i) => i.includes('Sequence 4 prematurely copies Sequence 6'))).toBe(true);
        expect(issues.some((i) => i.includes('Sequence 4 and Sequence 5 share near-identical ending_hook'))).toBe(true);
        expect(issues.some((i) => i.includes('Sequence 4 and Sequence 5 duplicate the same sequence_climax'))).toBe(true);
    });
});
