import { describe, expect, it } from 'vitest';
import { DEFAULT_STORY_FORM, bankStoryForm } from '@/config';
import { parseActsXmlFromResponse } from '@/pipeline/actsXmlParser';
import { actPlannerFormat, actReviewFormat } from '@/pipeline/plannerFormats';

describe('actPlannerFormat, actReviewFormat, and parseActsXmlFromResponse', () => {
    const threads = [
        { id: 'T1', name: 'Harbor Heist' },
        { id: 'T2', name: 'Rival Oath' }
    ];

    it('emits form-neutral, per-act schema without Todorov clichés or top-level thread_statuses_at_end', () => {
        const xml = actPlannerFormat(DEFAULT_STORY_FORM, threads, ['Mara', 'Dov']);
        expect(xml).not.toContain('<thread_statuses_at_end>');
        expect(xml).not.toContain('Todorov');
        expect(xml).not.toContain('devastating reversals');
        expect(xml).toContain('<opposition_and_counterpressure>');
        expect(xml).toContain('<setups_and_payoffs>');
        expect(xml).toContain('<relationship_shifts>');
        expect(xml).toContain('<act_end_handoff>');
        expect(xml).toContain('<point_of_no_return>');
        expect(xml).toContain('<thread_id>T1</thread_id>');
        expect(xml).toContain('<thread_id>T2</thread_id>');

        const plain = actPlannerFormat(bankStoryForm('kishotenketsu')!, threads, ['Mara', 'Dov']);
        expect(plain).toContain('You MUST generate all 4 acts');
        expect(plain).toMatch(/contrasting perspective/i);
        expect(plain).not.toContain('opposing force adapts');

        const rev = actReviewFormat(DEFAULT_STORY_FORM, threads);
        expect(rev).toContain('<issues>');
        expect(rev).toContain('<location>Act');
    });

    it('parses all enriched per-act fields and NEVER backfills missing acts with stock mandates', () => {
        const sample = `<response>
  <acts>
    <act>
      <number>1</number>
      <title>Act I: Low Water</title>
      <act_mandate>- **THEMATIC &amp; STRUCTURAL FUNCTION:** Tests trust under fog.</act_mandate>
      <opposition_and_counterpressure>Dov seals the customs archive off-screen.</opposition_and_counterpressure>
      <world_building_developments>Introduces the Floodgate Guild.</world_building_developments>
      <knots>
        <knot>
          <threads_involved>T1, T2</threads_involved>
          <collision>Stealing the chart exposes Dov's informant.</collision>
          <irreversible_cost>Mara loses harbor immunity.</irreversible_cost>
        </knot>
      </knots>
      <setups_and_payoffs>
        <plant><target_id>sec_1</target_id><detail>Fresh paint scrape on Buoy Seven.</detail></plant>
        <payoff><target_id>T1</target_id><detail>Tide clock springs open.</detail><expectation_vs_reality>Expected coin; found ballast manifest.</expectation_vs_reality></payoff>
      </setups_and_payoffs>
      <relationship_shifts>
        <shift><source_id>Mara</source_id><target_id>Dov</target_id><target_dynamic>Open quarry and hunter</target_dynamic><catalyst>Customs seal broken</catalyst></shift>
      </relationship_shifts>
      <act_end_handoff>
        <point_of_no_return>Mara cuts the harbor chain in full view of the watchtower.</point_of_no_return>
        <thread_positions>
          <thread_position><thread_id>T1</thread_id><state>Manifest secured, alarm raised.</state></thread_position>
          <thread_position><thread_id>T2</thread_id><state>Dov sworn to pursue personally.</state></thread_position>
        </thread_positions>
      </act_end_handoff>
    </act>
  </acts>
</response>`;

        const parsed = parseActsXmlFromResponse(sample, threads);
        expect(parsed.acts).toHaveLength(1);
        const act1 = parsed.acts[0];
        expect(act1.opposition_and_counterpressure).toContain('Dov seals');
        expect(act1.knots[0]).toMatchObject({
            threads_involved: 'T1, T2',
            collision: "Stealing the chart exposes Dov's informant.",
            irreversible_cost: 'Mara loses harbor immunity.'
        });
        expect(act1.setups_and_payoffs).toHaveLength(2);
        expect(act1.relationship_shifts[0]).toMatchObject({
            from: 'Mara',
            to: 'Dov',
            target_dynamic: 'Open quarry and hunter',
            catalyst: 'Customs seal broken'
        });
        expect(act1.act_end_handoff.point_of_no_return).toContain('cuts the harbor chain');
        expect(act1.act_end_handoff.thread_positions).toHaveLength(2);
    });

    it('preserves backwards compatibility with legacy <knot><description/><interaction/></knot> XML', () => {
        const legacy = `<response><acts><act><number>1</number><title>Old</title><act_mandate>Long enough mandate text over fifty characters for legacy act.</act_mandate><knots><knot><description>Old collision</description><interaction>Old cost</interaction></knot></knots></act></acts></response>`;
        const parsed = parseActsXmlFromResponse(legacy, []);
        expect(parsed.acts[0].knots[0].collision).toBe('Old collision');
        expect(parsed.acts[0].knots[0].irreversible_cost).toBe('Old cost');
    });
});
