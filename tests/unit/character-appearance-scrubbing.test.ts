// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CharacterReader, characterReaderSections } from '@/components';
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

    it('4. the character reader shows the appearance on the profile and edits it there', () => {
        (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
        const onEdit = vi.fn();
        host = document.createElement('div');
        document.body.appendChild(host);
        root = createRoot(host);
        const appearance = 'Salt-bleached braid, crooked left collarbone, oilskin coat.';
        const character = {
            id: 'c_mara',
            name: 'Mara Vance',
            role: 'Protagonist',
            details: { appearance, history: 'Grew up on Pier Four.' }
        };
        act(() => {
            root!.render(createElement(CharacterReader, { character, onEdit, onClose: () => {} }));
        });
        expect(document.querySelector('[role="tabpanel"]')?.textContent).toContain(appearance);
        act(() => document.querySelector<HTMLButtonElement>('[title="Edit Appearance"]')!.click());
        expect(onEdit).toHaveBeenCalledWith('details.appearance', 'Appearance', appearance);

        const fieldsOf = (details: Record<string, string>) =>
            characterReaderSections({ ...character, details }).flatMap((s) => s.parts.map((p) => p.field));
        expect(fieldsOf({ appearance })).toEqual(['details.appearance']);
        expect(fieldsOf({ history: 'Grew up on Pier Four.' })).toEqual(['details.history']);
    });
});
