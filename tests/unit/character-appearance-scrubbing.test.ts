// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CharacterCard, characterReaderSections } from '@/components';
import { formatCanonicalWorldFactsForArchivist } from '@/domain/continuity';
import { buildProseContext, sanitizeActiveCast } from '@/pipeline';
import { makeTestStory } from './helpers/characterUtilizationFixtures';

describe('Task 3: details.appearance Utilization & Scrubbing', () => {
    let host: HTMLDivElement | null = null;
    let root: Root | null = null;

    afterEach(() => {
        if (root) {
            act(() => root!.unmount());
            root = null;
        }
        if (host) {
            host.remove();
            host = null;
        }
    });

    it('1. buildProseContext() emits <appearance> in <active_characters_profiles> when non-empty and omits when blank', () => {
        const story = makeTestStory();
        story.cast![0].details = {
            ...story.cast![0].details,
            appearance: 'Salt-bleached braid, crooked left collarbone, oilskin coat.'
        };
        story.cast![1].details = {
            ...story.cast![1].details,
            appearance: '   '
        };

        const scene = story.scenes?.['0']?.[0] as Record<string, unknown>;
        const seqObj = story.sequences?.[0] as Record<string, unknown>;
        type ProseParams = NonNullable<Parameters<typeof buildProseContext>[0]>;
        const prosePrompt = buildProseContext({
            storyToUse: story as ProseParams['storyToUse'],
            scene: scene as ProseParams['scene'],
            sequenceData: seqObj as ProseParams['sequenceData'],
            s: 0,
            seq: 0,
            activeCast: (story.cast || []) as ProseParams['activeCast']
        });

        const profilesMatch = prosePrompt.match(
            /<scene_cast>[\s\S]*?<\/scene_cast>/
        );
        expect(profilesMatch).not.toBeNull();
        const profilesXml = profilesMatch![0];
        expect(profilesXml).toContain(
            'Appearance: Salt-bleached braid, crooked left collarbone, oilskin coat.'
        );
        const appearanceMatches = profilesXml.match(/Appearance:/g) || [];
        expect(appearanceMatches).toHaveLength(1);
    });

    it('2. sanitizeActiveCast() scrubs unrevealed secret_vault truths from details.appearance', () => {
        const cast = [
            {
                id: 'c_tobias',
                name: 'Tobias Wren',
                details: {
                    appearance:
                        'Wears a brass signet ring; Tobias altered the harbor ballast ledger to sink the rival barge.'
                }
            }
        ];
        const unrevealed = [
            {
                id: 'sec_rigged_auction',
                title: 'Rigged Salvage',
                truth: 'Tobias altered the harbor ballast ledger to sink the rival barge.',
                status: 'active',
                reveal_anchor: { act_number: 3, sequence_number: 7 },
                cover_story: { character_masks: {} }
            }
        ];

        const sanitized = sanitizeActiveCast(
            cast,
            unrevealed as Parameters<typeof sanitizeActiveCast>[1]
        );
        const sanitizedAppearance = String(sanitized[0]?.details?.appearance || '');
        expect(sanitizedAppearance).toContain('Wears a brass signet ring');
        expect(sanitizedAppearance).not.toContain('altered the harbor ballast ledger');
        expect(sanitizedAppearance).not.toContain('sink the rival barge');
    });

    it('3. formatCanonicalWorldFactsForArchivist() prepends [Physical Canon] appearance and deduplicates against continuity_ledger', () => {
        const cast = [
            {
                id: 'c_mara',
                name: 'Mara Vance',
                details: {
                    appearance: 'Salt-bleached braid and oilskin coat.'
                }
            },
            {
                id: 'c_tobias',
                name: 'Tobias Wren',
                details: {
                    appearance: 'Silver pocket watch on a frayed chain.'
                }
            }
        ];

        const block = formatCanonicalWorldFactsForArchivist(
            {
                continuity_ledger: [
                    {
                        category: 'Appearance',
                        key: 'Tobias Wren Appearance',
                        value: 'Silver pocket watch on a frayed chain.',
                        persistence: 'permanent'
                    }
                ]
            },
            cast
        );

        expect(block).toContain(
            '- [Physical Canon] Mara Vance Appearance: Salt-bleached braid and oilskin coat.'
        );
        const tobiasMatches =
            block.match(/Silver pocket watch on a frayed chain\./g) || [];
        expect(tobiasMatches).toHaveLength(1);
    });

    it('4. CharacterCard renders Physical Appearance and wires onEdit("details.appearance", ...); characterReaderSections includes it in profile when non-empty', () => {
        (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
        const onEdit = vi.fn();
        host = document.createElement('div');
        document.body.appendChild(host);
        root = createRoot(host);

        const charWithAppearance = {
            id: 'c_mara',
            name: 'Mara Vance',
            role: 'Protagonist',
            core_desire: 'Keep the family chandlery solvent',
            core_flaw: 'Hoards every receipt',
            details: {
                appearance: 'Salt-bleached braid, crooked left collarbone, oilskin coat.',
                history: 'Grew up on Pier Four.'
            }
        };

        act(() => {
            root!.render(createElement(CharacterCard, { c: charWithAppearance, onEdit }));
        });

        expect(host.textContent).toContain('Physical Appearance');
        expect(host.textContent).toContain(
            'Salt-bleached braid, crooked left collarbone, oilskin coat.'
        );

        const editBtn = host.querySelector('[title="Edit Physical Appearance"]');
        expect(editBtn).not.toBeNull();
        act(() => {
            editBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
        expect(onEdit).toHaveBeenCalledWith(
            'details.appearance',
            'Physical Appearance',
            'Salt-bleached braid, crooked left collarbone, oilskin coat.'
        );

        const sections = characterReaderSections(charWithAppearance);
        const profile = sections.find((s) => s.id === 'profile');
        expect(profile?.parts.some((p) => p.field === 'details.appearance')).toBe(true);

        const emptySections = characterReaderSections({
            ...charWithAppearance,
            details: { history: 'Grew up on Pier Four.' }
        });
        const emptyProfile = emptySections.find((s) => s.id === 'profile');
        expect(emptyProfile?.parts.some((p) => p.field === 'details.appearance')).toBe(false);
    });
});
