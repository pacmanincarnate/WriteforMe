import { describe, expect, it } from 'vitest';
import { findingsText, plainFinding, plainFindings, readableDraft } from '@/domain/story';

describe('stepDraft', () => {
    it('shows a plan as one line per part, with a gap between its scenes', () => {
        const raw = `\`\`\`xml
<scenes>
  <scene id="1">
    <title>The tide office</title>
    <goal>Mara wants the &amp; ledger</goal>
    <characters_present></characters_present>
    <beats><beat>She lies</beat><beat>He lets her</beat></beats>
  </scene>
  <scene id="2">
    <title>Low water</title>
    <inciting_incident>The bell rings</inciting_incident>
  </scene>
</scenes>
\`\`\``;
        expect(readableDraft(raw)).toBe(
            [
                'Scene 1',
                'Title: The tide office',
                'Goal: Mara wants the & ledger',
                'Beat: She lies',
                'Beat: He lets her',
                '',
                'Scene 2',
                'Title: Low water',
                'Inciting incident: The bell rings'
            ].join('\n')
        );
    });

    it('calls the parts of a plan what the Outline and Scenes call them, and leaves out ids', () => {
        const act = `<acts><act>
  <number>2</number>
  <title>Flood</title>
  <act_mandate>
    - **DRAMATIC ARC & PACING CURVES:** Slow, then fast
  </act_mandate>
  <knots><knot><threads_involved>T1, T2</threads_involved><collision>The wall costs the bond</collision></knot></knots>
  <setups_and_payoffs><plant><target_id>secret_1</target_id><detail>A key</detail></plant></setups_and_payoffs>
  <act_end_handoff><thread_positions><thread_position><thread_id>The wall</thread_id><state>Cracked</state></thread_position></thread_positions></act_end_handoff>
</act></acts>`;
        expect(readableDraft(act).split('\n')).toEqual([
            'Act 2',
            'Title: Flood',
            'What happens:',
            '- How it builds: Slow, then fast',
            'Where threads collide: The wall costs the bond',
            'Setup: A key',
            'Thread: The wall',
            'Where it ends up: Cracked'
        ]);
        const scene = `<scene>
  <scene_id>1.1</scene_id>
  <scene_type>PROACTIVE</scene_type>
  <setting_id>place_tide</setting_id>
  <fact_requests><request entities="Guild">Who runs it?</request></fact_requests>
  <transition_from_prev><!-- Optional --></transition_from_prev>
  <active_threads><thread id="The wall">Water rises</thread></active_threads>
  <relationship_shift><shift from="Mara" to="Ivo" feeling="Wary" trigger="He counts twice" /></relationship_shift>
  <knowledge_shifts><shift character="Mara" about="sec_1" change="SUSPECTS" trigger="The ink is wet" /></knowledge_shifts>
  <secret_tension>LOW</secret_tension>
  <exit_hook>The bell rings</exit_hook>
</scene>`;
        expect(readableDraft(scene).split('\n')).toEqual([
            'Scene 1.1',
            'Kind: Action',
            'The wall: Water rises',
            'Relationships: Mara and Ivo: Wary. He counts twice',
            'Who learns what: Mara: The ink is wet',
            'Risk to the secrets: Low',
            'How it ends: The bell rings'
        ]);
    });

    it('shows the text of a scene as it is written', () => {
        const raw = '<thinking>plan</thinking><prose_text>\nShe said: no.\n\n“Go,” he said.\n</prose_text>';
        expect(readableDraft(raw)).toBe('She said: no.\n\n“Go,” he said.');
        expect(readableDraft('An answer without tags.')).toBe('An answer without tags.');
    });

    it('says a finding without the name of the agent or the tags it asks for', () => {
        expect(plainFinding('Act Agent: Act 2 is missing <act_end_handoff><point_of_no_return>')).toBe(
            'Act 2 is missing “Point of no return”'
        );
        expect(plainFinding('Story Arc Agent: Missing core thematic argument')).toBe(
            'Missing core thematic argument'
        );
        expect(plainFinding('the ending: too soft')).toBe('The ending: too soft');
        expect(plainFinding('Act Agent: Act 1 mandate too short (114 chars, min 120 required)')).toBe(
            'Act 1 is described too briefly'
        );
    });

    it('says in one line what one act is missing', () => {
        expect(
            plainFindings([
                'Act Agent: Must generate 3 acts (got 2; missing Act 3)',
                'Act Agent: Act 1 is missing required heading [DRAMATIC ARC & PACING CURVES]',
                'Act Agent: Act 1 must include at least 1 concrete thread collision knot(s) (got 0)',
                'Act Agent: Act 1 is missing <act_end_handoff><point_of_no_return>',
                'Act Agent: Act 2 is missing required heading [DRAMATIC ARC & PACING CURVES]'
            ])
        ).toEqual([
            'Act 3 is missing',
            'Act 1 is missing “How it builds”, “Where threads collide”, “Point of no return”',
            'Act 2 is missing “How it builds”'
        ]);
    });

    it('says what the checks write for the model in the words of a writer', () => {
        const said: Record<string, string> = {
            'Scene Agent: Scene 1.1 missing valid scene_type (PROACTIVE/REACTIVE)': 'Scene 1.1 is missing “Kind”',
            'Scene Agent: Scene 1.1 has missing stakes shift': 'Scene 1.1 is missing “Before and after”',
            'Scene Agent: Scene 1.2 <scene_events> is missing or too thin (12 chars, min 60 required)':
                'Scene 1.2 hardly says what happens',
            'Scene Agent: Generated 2 scenes (minimum 4 required)': 'There are 2 scenes, and at least 4 are needed',
            'Act Agent: Act 1 prematurely discloses unrevealed secret "The fire" (scheduled for Act 3). Plant only benign clues before its reveal act.':
                'Act 1 gives away the secret “The fire” too early',
            'Act Agent: Act 1 <act_end_handoff><thread_positions> is missing thread The wall':
                'Act 1 does not say where a thread ends up: The wall',
            'Sequence Agent: Exactly 8 sequences required for this form (got 5)':
                'There are 5 sequences, and 8 are needed',
            'Sequence Agent: Sequence 2 has parent_act 2 (expected Act 1 from <story_form>)':
                'Sequence 2 is in Act 2, and belongs in Act 1',
            "Writing Agent (Audio Drama): Script is missing required 'SpeakerName: ' and 'Narrator: ' line prefixes on at least 50% of lines.":
                'Too few lines start with the name of who speaks'
        };
        for (const [finding, plain] of Object.entries(said)) expect(plainFinding(finding)).toBe(plain);
    });

    it('writes the findings a scene keeps as a list', () => {
        expect(findingsText(['Scene 1.1 is missing <goal>'])).toBe('Scene 1.1 is missing “Goal”');
        expect(findingsText(['too soft', 'too long'])).toBe('- Too soft\n- Too long');
    });
});
