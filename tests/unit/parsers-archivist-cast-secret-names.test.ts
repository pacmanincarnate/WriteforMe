import { describe, expect, it } from 'vitest';
import {
    findCastMember,
    formatArchivistBlueprintContext
} from '@/domain/continuity';
import { normalizeSecretVault, splitCharacterNameList } from '@/domain/story';
import { ensureStoryArcOutputCompleteness } from '@/domain/validation';
import {
    parseKnowledgeShiftsBlock,
    parseRelationshipShiftsBlock
} from '@/pipeline/sceneBlueprintBlockHelpers';
import { readXmlAttr } from '@/utils';

describe('Phase 2: XML Parsers, Archivist & Cast/Secret Name Integrity', () => {
    it('reads double-quoted XML attributes containing apostrophes without truncation', () => {
        const attr =
            'character="Darren Peterson" about="prop_emergent_123 (Kadian\'s refusal)" change="DOUBTS" trigger="Greta\'s silence"';
        expect(readXmlAttr(attr, 'about')).toBe("prop_emergent_123 (Kadian's refusal)");
        expect(readXmlAttr(attr, 'trigger')).toBe("Greta's silence");

        const rels = parseRelationshipShiftsBlock(
            `<shift from="Darren Peterson" to="Vanessa" feeling="She's destabilized by his honesty" trigger="Vanessa's smirk fades" />`
        );
        expect(rels).toEqual([
            {
                from: 'Darren Peterson',
                to: 'Vanessa',
                feeling: "She's destabilized by his honesty",
                trigger: "Vanessa's smirk fades"
            }
        ]);

        const deltas = parseKnowledgeShiftsBlock(
            `<shift character="Darren Peterson" about="prop_emergent_123 (Kadian's refusal)" change="DOUBTS" trigger="Her tone on the phone's speaker" />`,
            'Darren Peterson',
            {},
            4
        );
        expect(deltas[0]?.proposition_id).toBe('prop_emergent_123');
        expect(deltas[0]?.trigger_clue).toBe("Her tone on the phone's speaker");
    });

    it('renders rs.feeling in Archivist <scene_blueprint> and never emits undefined', () => {
        const block = formatArchivistBlueprintContext({
            relationship_shifts: [
                {
                    from: 'Greta',
                    to: 'Darren Peterson',
                    feeling: 'Protective candor replaces polite distance',
                    trigger: 'She reads the bottle label aloud'
                }
            ]
        });
        expect(block).toContain(
            '- Relationship Shift: "Greta" -> "Darren Peterson" changed to "Protective candor replaces polite distance" (trigger: She reads the bottle label aloud)'
        );
        expect(block).not.toContain('undefined');
    });

    it('matches full-name queries to unique first-name cast members and strips parentheticals', () => {
        const cast = [
            { id: 'C1', name: 'Darren Peterson' },
            { id: 'C2', name: 'Vanessa' },
            { id: 'C3', name: 'Greta' },
            { id: 'C6', name: 'Melissa Peterson' }
        ];
        expect(findCastMember('Vanessa Zhan', cast)?.id).toBe('C2');
        expect(findCastMember('Melissa Peterson (unknowingly)', cast)?.id).toBe('C6');
        expect(findCastMember("Darren's sister", cast)).toBeUndefined();
    });

    it('canonicalizes surname-variant <char_id> arcs without synthesizing boilerplate duplicates', () => {
        const raw = `<response>
  <global_arc>
    <core_thematic_argument>Truth over silence.</core_thematic_argument>
    <starting_value_state>Closed</starting_value_state>
    <ending_value_state>Open</ending_value_state>
    <inciting_incident>Arrival</inciting_incident>
    <major_surprises_and_twists>Twist</major_surprises_and_twists>
  </global_arc>
  <narrative_threads>
    <thread><id>T1</id><name>Main</name><description>Main plot</description></thread>
    <thread><id>T2</id><name>Sub</name><description>Sub plot</description></thread>
  </narrative_threads>
  <character_arcs>
    <arc>
      <char_id>Vanessa Zhan</char_id>
      <corner_role>THE_CHALLENGER</corner_role>
      <lie_believed>Control is power.</lie_believed>
      <truth_needed>Control is not intimacy.</truth_needed>
      <arc_catalyst>He asks out loud.</arc_catalyst>
      <arc_description>Vanessa loses her armor.</arc_description>
    </arc>
  </character_arcs>
</response>`;
        const report = ensureStoryArcOutputCompleteness(raw, {
            cast: [{ id: 'C2', name: 'Vanessa' }] as never
        });
        expect(report.rawOutput).toContain('<char_id>Vanessa</char_id>');
        expect(report.rawOutput).not.toContain('confronts their comfort zone');
        expect((report.rawOutput.match(/<arc>/g) || []).length).toBe(1);
    });

    it('strips parentheticals before splitting secret character lists and canonicalizes against cast', () => {
        const cast = [
            { id: 'C1', name: 'Darren Peterson' },
            { id: 'C2', name: 'Vanessa' },
            { id: 'C3', name: 'Greta' }
        ];
        expect(
            splitCharacterNameList('Darren Peterson (and, from Sequence 5 onward, Greta Ayala)', cast)
        ).toEqual(['Darren Peterson']);

        const vault = normalizeSecretVault(
            [
                {
                    id: 'sec_2',
                    title: 'The Text',
                    truth: 'She texted.',
                    known_by_characters: 'Vanessa Zhan, Greta Ayala (who has seen the thread)',
                    concealed_from_characters: 'Darren Peterson'
                }
            ],
            { cast }
        );
        expect(vault[0]?.known_by_characters).toEqual(['Vanessa', 'Greta']);
        expect(vault[0]?.concealed_from_characters).toEqual(['Darren Peterson']);
    });
});
