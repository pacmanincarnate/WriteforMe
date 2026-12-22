import { describe, expect, it, vi } from 'vitest';
import {
    extractArcCharacterNameCandidates,
    mergeDiscoveredCastAliases,
    type CastMemberWithAliases
} from '@/domain/cast';
import {
    auditBookendEntriesAgainstSecrets,
    formatSecretsDueForRound,
    reconcileSecretVaultWithBookends
} from '@/domain/story';
import { planSpine } from '@/pipeline/bookendPipeline';
import type { PipelineRuntimeContext } from '@/pipeline/context';

describe('PR 3: Bookends/Secret Alignment & Cast Surname Alias Discovery', () => {
    const sampleVault = [
        {
            id: 'sec_1',
            title: 'The Forged Deed',
            truth: 'Harold forged the harbor deed in 1998.',
            status: 'concealed',
            reveal_anchor: { sequence_number: 6 }
        },
        {
            id: 'sec_held',
            title: 'Series Conspiracy',
            truth: 'The Governor funded the syndicate.',
            status: 'concealed',
            series_scope: 'later_book',
            reveal_anchor: { sequence_number: 7 }
        }
    ];

    it('detects premature secret disclosures and +1 reveal shifts in auditBookendEntriesAgainstSecrets', () => {
        const isHeldFn = (sec: Record<string, unknown>) => sec.series_scope === 'later_book';
        const audit = auditBookendEntriesAgainstSecrets(
            [
                {
                    number: 3,
                    opens: 'Harold forged the harbor deed in 1998 and Clara finds it.',
                    closes: 'Clara confronts Harold.',
                    stakes: 'Everything.'
                },
                {
                    number: 4,
                    opens: 'The Governor funded the syndicate.',
                    closes: 'War begins.',
                    stakes: 'The city.'
                }
            ],
            sampleVault,
            ['Harold', 'Clara'],
            { totalSequences: 8, isHeldFn }
        );

        expect(audit.premature).toHaveLength(2);
        expect(audit.premature[0]).toMatchObject({
            title: 'The Forged Deed',
            sequenceNumber: 3,
            plannedSeq: 6,
            held: false
        });
        expect(audit.premature[1]).toMatchObject({
            title: 'Series Conspiracy',
            sequenceNumber: 4,
            held: true
        });
    });

    it('formats <secrets_due_in_this_round> only for unrevealed, non-held secrets in the round', () => {
        const isHeldFn = (sec: Record<string, unknown>) => sec.series_scope === 'later_book';
        const block = formatSecretsDueForRound(sampleVault, [6, 7], {
            totalSequences: 8,
            isHeldFn
        });
        expect(block).toContain('<secrets_due_in_this_round>');
        expect(block).toContain('Sequence 6 MUST land the reveal of "The Forged Deed"');
        expect(block).not.toContain('Series Conspiracy');
        expect(formatSecretsDueForRound(sampleVault, [2, 3], { totalSequences: 8, isHeldFn })).toBe('');
    });

    it('reconciles secret_vault forward (+1 only) when spine anchors land reveal in N+1', () => {
        const isHeldFn = (sec: Record<string, unknown>) => sec.series_scope === 'later_book';
        const reconciled = reconcileSecretVaultWithBookends(
            sampleVault,
            [
                {
                    number: 6,
                    opens: 'Clara searches the archive.',
                    closes: 'She grabs a locked ledger.',
                    stakes: 'Time runs out.'
                },
                {
                    number: 7,
                    opens: 'Clara proves Harold forged the harbor deed in 1998.',
                    closes: 'Harold flees the pier.',
                    stakes: 'Her life.'
                }
            ],
            ['Harold', 'Clara'],
            { totalSequences: 8, isHeldFn }
        );

        expect(reconciled.shifts).toEqual([
            {
                secretIndex: 0,
                title: 'The Forged Deed',
                plannedSeq: 6,
                actualSeq: 7
            }
        ]);
        expect(reconciled.secretVault[0].reveal_anchor.sequence_number).toBe(7);
        expect(reconciled.secretVault[1].reveal_anchor.sequence_number).toBe(7);
    });

    it('retries in planSpine when attempt 1 prematurely reveals a secret and reconciles +1 shifts', async () => {
        const promptsSent: string[] = [];
        let storyState: Record<string, unknown> = {
            id: 'story_bookend_test',
            story_form: 'novel',
            concept: 'Harbor mystery.',
            cast: [{ name: 'Harold' }, { name: 'Clara' }],
            secret_vault: [
                {
                    id: 'sec_1',
                    title: 'The Forged Deed',
                    truth: 'Harold forged the harbor deed in 1998.',
                    status: 'concealed',
                    reveal_anchor: { sequence_number: 6 }
                }
            ],
            bookends: {
                destination: {
                    closing: { event: 'Dawn at the pier.', stakes: 'Justice.', no_return: 'No going back.' },
                    opening: { event: 'Fog rolls in.', stakes: 'Safety.', no_return: 'The letter arrives.' },
                    midpoint: { event: 'The vault opens.', stakes: 'Trust.', no_return: 'Silence breaks.' }
                },
                spine: []
            }
        };

        let roundCall = 0;
        const callAI = vi.fn(async (prompt: string) => {
            promptsSent.push(prompt);
            roundCall++;
            const match = /<anchor_these_sequences>([\s\S]*?)<\/anchor_these_sequences>/.exec(prompt);
            const nums = (match?.[1] || '').split(',').map((s) => Number(s.trim())).filter(Boolean);
            if (roundCall === 1) {
                // Attempt 1 for first round prematurely discloses sec_1 in seq 2!
                return `<response>${nums
                    .map((n) =>
                        n === 2
                            ? `<sequence_anchor><number>2</number><opens>Harold forged the harbor deed in 1998.</opens><closes>C2</closes><stakes>S2</stakes></sequence_anchor>`
                            : `<sequence_anchor><number>${n}</number><opens>O${n}</opens><closes>C${n}</closes><stakes>S${n}</stakes></sequence_anchor>`
                    )
                    .join('')}</response>`;
            }
            return `<response>${nums
                .map((n) =>
                    n === 7
                        ? `<sequence_anchor><number>7</number><opens>Clara proves Harold forged the harbor deed in 1998.</opens><closes>C7</closes><stakes>S7</stakes></sequence_anchor>`
                        : `<sequence_anchor><number>${n}</number><opens>O${n}</opens><closes>C${n}</closes><stakes>S${n}</stakes></sequence_anchor>`
                )
                .join('')}</response>`;
        });

        const ctx = {
            getStory: () => storyState,
            setStory: vi.fn((fn: (prev: Record<string, unknown>) => Record<string, unknown>) => {
                storyState = fn(storyState);
                return storyState;
            }),
            setLoadingStep: vi.fn(),
            showToast: vi.fn(),
            callAI
        } as unknown as PipelineRuntimeContext;

        await planSpine(ctx);

        expect(promptsSent[1]).toContain('<secret_timing_correction>');
        expect(promptsSent[1]).toContain('The Forged Deed');
        const updatedVault = storyState.secret_vault as Array<{ reveal_anchor: { sequence_number: number } }>;
        expect(updatedVault[0].reveal_anchor.sequence_number).toBe(7);
    });

    it('extracts and merges discovered surname aliases while keeping canonical name and filtering invalid candidates', () => {
        const rawXml = `<response>
  <character_arcs>
    <arc><char_id>Vanessa Zhan</char_id></arc>
    <arc><char_id>Vanessa (sister)</char_id></arc>
  </character_arcs>
  <secret_vault>
    <secret><known_by>Marcus Vance, Elena</known_by><hidden_from>Vanessa Zhan</hidden_from></secret>
  </secret_vault>
</response>`;

        const candidates = extractArcCharacterNameCandidates(rawXml);
        expect(candidates).toContain('Vanessa Zhan');
        expect(candidates).toContain('Marcus Vance');

        const cast: CastMemberWithAliases[] = [
            { name: 'Vanessa', aliases: ['Nessa'] },
            { name: 'Marcus' },
            { name: 'Elena' }
        ];

        const merged = mergeDiscoveredCastAliases(cast, candidates);
        expect(merged.added).toEqual([
            { canonicalName: 'Vanessa', alias: 'Vanessa Zhan' },
            { canonicalName: 'Marcus', alias: 'Marcus Vance' }
        ]);
        expect(merged.cast[0].name).toBe('Vanessa');
        expect(merged.cast[0].aliases).toEqual(['Nessa', 'Vanessa Zhan']);
        expect(merged.cast[1].name).toBe('Marcus');
        expect(merged.cast[1].aliases).toEqual(['Marcus Vance']);
        expect(merged.cast[2].aliases).toBeUndefined();
    });
});
