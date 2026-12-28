/**
 * @module config/storyFormGuidesClassic
 * Author-voice meso-planning guides for the Classic story forms.
 */
import type { FormSequenceGuideSpec } from './storyFormSequenceGuides';
import { CLASSIC_FORM_SEQUENCE_GUIDES_PART2 } from './storyFormGuidesClassicPart2';

export const CLASSIC_FORM_SEQUENCE_GUIDES: Record<string, FormSequenceGuideSpec> = {
    eight_sequence: {
        formRhythm:
            'A steady, modular novel rhythm where each stretch pursues one concrete short-term question, turns on its outcome, and propels the cast into the next stretch.',
        actGuides: [
            {
                actNumber: 1,
                title: 'Setup & The Inciting Shift',
                focus: 'Ground the lived-in world and relationships first, then tighten resistance until commitment is unavoidable.'
            },
            {
                actNumber: 2,
                title: 'Confrontation, The Midpoint Shift & Dark Night',
                focus: 'Test the premise through rising complications, pivot on a perspective-altering midpoint, and compound costs to the lowest point.'
            },
            {
                actNumber: 3,
                title: 'Climax, Synthesis & Transformed Equilibrium',
                focus: 'Converge established threads into a decisive reckoning and land in a lived-in, transformed aftermath.'
            }
        ],
        sequenceGuides: [
            {
                title: 'Status Quo & Inciting Disruption',
                purpose: 'Run a self-contained opening mini-arc—introducing the world, active relationships (including supporting cast), and foreshadowed complications—before an oblique disruption tilts life off-axis.',
                craftMove: 'Give the lead a concrete everyday pursuit with live interpersonal friction, anchor what they stand to lose or crave, and plant the ordinary details that let the catalyst land causally.',
                watchOut: 'Replace static solo-routine montages or two-line rushed setups with active scenes where lived-in interactions and small complications carry real momentum.'
            },
            {
                title: 'Predicament, Resistance & Lock-In',
                purpose: 'Show the protagonist actively trying to contain the disruption until their own fixes narrow every exit.',
                craftMove: 'Escalate sensible half-measures that tangle the lead deeper and force an active, costly commitment at the act break.',
                watchOut: 'Replace passive hesitation or repetitive complaining with intelligent, character-true attempts to restore order.'
            },
            {
                title: 'First Attempt & Early Friction',
                purpose: 'Launch into unfamiliar territory where the lead’s first smart strategy meets prickly allies and deeper rules.',
                craftMove: 'Chain every turn through "therefore / but" consequence so a capable plan solves a symptom while exposing a bigger problem.',
                watchOut: 'Avoid easy wins or instant ally harmony; give partners independent agendas that create real friction.'
            },
            {
                title: 'Escalating Tests & Midpoint Shift',
                purpose: 'Entangle personal bonds with external stakes and pivot on a turn that reframes what came before.',
                craftMove: 'Let a brief stretch of warmth or apparent progress breathe right before a reversal or discovery re-illuminates earlier details.',
                watchOut: 'Avoid a mid-story speech or random shock; hinge the turn on something already seeded in the opening act.'
            },
            {
                title: 'Proactive Push & Counter-Pressure',
                purpose: 'Pit a sharper, proactive lead against an observant opposition that adapts and closes loopholes.',
                craftMove: 'Deliver tactical wins that quietly accumulate moral, practical, or relational debt.',
                watchOut: 'Keep opposing forces smart and grounded in what they actually know rather than cartoonishly omniscient.'
            },
            {
                title: 'Compounding Fallout & Lowest Point',
                purpose: 'Bring external pressure and the lead’s own opening blind spot due at once.',
                craftMove: 'Root the collapse in tragic irony and show devastation through concrete, understated losses and stripped safety nets.',
                watchOut: 'Skip melodramatic despair monologues; let specific absences and broken routines carry the weight.'
            },
            {
                title: 'Regroup, Renewed Resolve & Climax Threshold',
                purpose: 'Turn rock-bottom clarity into an earned rally built from established tools and bonds, then break the neat plan.',
                craftMove: 'Assemble the final push from earlier setups, then spring a threshold complication that forces improvisation.',
                watchOut: 'Avoid overnight flaw cures or last-minute magic fixes; let resolve arrive bruised and hard-won.'
            },
            {
                title: 'Climax & Resonant Resolution',
                purpose: 'Resolve plot and character as one through a costly choice, then settle into an asymmetrical aftermath.',
                craftMove: 'Prove transformation through sacrifice or restraint, honor lingering human residue, and echo the opening world in a changed light.',
                watchOut: 'Skip tidy speeches or neat-bow epilogues; trust a concrete closing image to carry the meaning.'
            }
        ]
    },
    three_act: {
        formRhythm:
            'Classic rising architecture built around two major act-turning hinges and a central midpoint shift, moving cleanly from setup through escalating confrontation to reckoning.',
        actGuides: [
            {
                actNumber: 1,
                title: 'Setup',
                focus: 'Establish who the lead is, disrupt their equilibrium, and lock them onto the main pursuit.'
            },
            {
                actNumber: 2,
                title: 'Confrontation',
                focus: 'Escalate resistance, pivot at the midpoint, and drive the old approach to complete failure.'
            },
            {
                actNumber: 3,
                title: 'Resolution',
                focus: 'Deliver the decisive confrontation and show the real cost of the new normal.'
            }
        ],
        sequenceGuides: [
            {
                title: 'Opening',
                purpose: 'Root the reader in the lead’s normal world, daily competence, and quiet unmet longing.',
                craftMove: 'Dramatize a small everyday friction that reveals both strength and blind spot in motion.',
                watchOut: 'Avoid static backstory summaries; show the life that is about to be tested.'
            },
            {
                title: 'Inciting Incident',
                purpose: 'Deliver a concrete disruption the lead cannot brush aside or leave unanswered.',
                craftMove: 'Aim the catalyst straight at what the lead values or protects most.',
                watchOut: 'Ensure the disruption changes the situation materially rather than merely hinting at trouble.'
            },
            {
                title: 'First Turn',
                purpose: 'Cross the threshold out of the old normal through an active, irreversible decision.',
                craftMove: 'Exhaust the lead’s safer alternatives so stepping forward feels both forced and chosen.',
                watchOut: 'Do not let the lead drift passively into the main conflict; make the commitment theirs.'
            },
            {
                title: 'Rising Trouble',
                purpose: 'Test the lead’s initial strategy against stiffer resistance and tangled secondary threads.',
                craftMove: 'Turn each minor success into a fresh complication that raises the price of continuing.',
                watchOut: 'Avoid episodic side-errands; every obstacle should flow from the first turn.'
            },
            {
                title: 'Midpoint',
                purpose: 'Deliver a major win, loss, or revelation that changes what the story is truly about.',
                craftMove: 'Connect the external plot to the lead’s personal blind spot so the stakes deepen irreversibly.',
                watchOut: 'Make the midpoint shift the lead’s goal or understanding, not just louder action.'
            },
            {
                title: 'Second Turn',
                purpose: 'Shatter the lead’s old playbook in the worst setback of the story.',
                craftMove: 'Have opposing pressure and the lead’s own defensive habit collide to close off the last easy exit.',
                watchOut: 'Ensure the setback grows out of earlier choices rather than an arbitrary ambush.'
            },
            {
                title: 'Climax',
                purpose: 'Force the lead to face the central problem directly using what they have actually learned.',
                craftMove: 'Make the decisive turn hinge on a concrete, costly action rather than luck.',
                watchOut: 'Keep every active thread converging here so no major setup is left dangling.'
            },
            {
                title: 'Aftermath',
                purpose: 'Establish the changed world and let the human cost of the victory or loss register.',
                craftMove: 'Mirror an opening routine or image to let the contrast speak without moralizing.',
                watchOut: 'Keep the close brief, textured, and true to the story’s emotional register.'
            }
        ]
    },
    heros_journey: {
        formRhythm:
            'A mythic, transformational voyage across distinct thresholds: leaving the familiar world, enduring trials and an inner ordeal, and returning with hard-won change.',
        actGuides: [
            {
                actNumber: 1,
                title: 'Departure',
                focus: 'Establish the known world, wrestle with the call, gather aid, and step across the threshold.'
            },
            {
                actNumber: 2,
                title: 'Initiation',
                focus: 'Learn the new world’s rules, approach the core danger, survive the central ordeal, and claim the prize.'
            },
            {
                actNumber: 3,
                title: 'Return',
                focus: 'Face the pursuit homeward, prove the inner transformation, and bring healing or truth back to the community.'
            }
        ],
        sequenceGuides: [
            {
                title: 'The Ordinary World',
                purpose: 'Show who the protagonist is at home, what they are good at, and what quietly limits them.',
                craftMove: 'Contrast a small daily triumph with a subtle lack that prepares the call.',
                watchOut: 'Give the ordinary world real warmth or weight so leaving it actually costs something.'
            },
            {
                title: 'The Call to Adventure',
                purpose: 'Present the disruption, summons, or opportunity that pulls the lead beyond safe borders.',
                craftMove: 'Make the call personal and specific, tying it to the world’s wider pressures.',
                watchOut: 'Keep the call grounded in the story’s native stakes rather than generic destiny rhetoric.'
            },
            {
                title: 'Refusal of the Call',
                purpose: 'Dramatize the real cost, duty, or fear that makes saying yes genuinely hard.',
                craftMove: 'Show the lead trying to protect someone or hold onto a grounded responsibility.',
                watchOut: 'Avoid hollow whining; make the hesitation reasonable and human.'
            },
            {
                title: 'Meeting the Mentor',
                purpose: 'Provide a tool, perspective, warning, or push from someone who knows the road ahead.',
                craftMove: 'Give the mentor their own flaws, limits, or hidden stakes rather than omniscient wisdom.',
                watchOut: 'Ensure the mentor equips the lead without solving the problem for them.'
            },
            {
                title: 'Crossing the Threshold',
                purpose: 'Commit to the unfamiliar arena through an irreversible step past the point of easy return.',
                craftMove: 'Mark the boundary with a concrete gatekeeper, rule, or burned bridge.',
                watchOut: 'Make the crossing active and earned, not an accidental stumble.'
            },
            {
                title: 'Tests, Allies, Enemies',
                purpose: 'Establish the rules, loyalties, and dangers of the new world through sharp early encounters.',
                craftMove: 'Pair practical tests with shifting trust so alliances must be proven under pressure.',
                watchOut: 'Avoid a checklist of disconnected errands; let each test narrow or sharpen the next.'
            },
            {
                title: 'Approaching the Inner Cave',
                purpose: 'Prepare for the heart of the danger as tension tightens and old assurances fall away.',
                craftMove: 'Use quiet reconnaissance, friction among allies, and rising dread to raise the stakes.',
                watchOut: 'Do not rush straight into the ordeal without letting the threshold tension build.'
            },
            {
                title: 'The Ordeal',
                purpose: 'Confront the central life-or-death or identity-defining crisis where old armor fails.',
                craftMove: 'Force a symbolic death of the old habit or assumption before survival is won.',
                watchOut: 'Make survival costly and transformative, leaving real scars or shifted loyalties.'
            },
            {
                title: 'The Reward',
                purpose: 'Claim the object, truth, or bond won from the ordeal while recognizing the danger is not over.',
                craftMove: 'Let a brief breath of relief or celebration highlight how much the lead has already changed.',
                watchOut: 'Keep the prize tied to a fresh complication so momentum carries into the return.'
            },
            {
                title: 'The Road Back',
                purpose: 'Re-engage with the consequences of taking the prize as pursuit or fallout closes in.',
                craftMove: 'Turn the journey home into an active race or moral reckoning rather than an easy walk.',
                watchOut: 'Avoid a sag after the ordeal; raise the personal cost of bringing the truth home.'
            },
            {
                title: 'Atonement',
                purpose: 'Face the final, purest test that proves the lead’s change holds under maximum pressure.',
                craftMove: 'Require a decisive sacrifice or act of integrity that resolves the opening flaw.',
                watchOut: 'Ensure the climax is won by the transformed lead, not rescued by coincidence.'
            },
            {
                title: 'Return with the Elixir',
                purpose: 'Show the protagonist back in the wider world carrying something that genuinely heals or alters it.',
                craftMove: 'Echo an image or dynamic from The Ordinary World to let the transformation land quietly.',
                watchOut: 'Show the lived-in difference rather than summarizing the moral.'
            }
        ]
    },
    story_circle: {
        formRhythm:
            'A tight, character-driven loop of eight turns across four quarters: comfort, disruption, crossing into chaos, paying the price, and returning fundamentally changed.',
        actGuides: [
            {
                actNumber: 1,
                title: 'Order',
                focus: 'Show a settled character in their zone of comfort and spark the specific want that unsettles it.'
            },
            {
                actNumber: 2,
                title: 'Descent',
                focus: 'Cross into unfamiliar rules and adapt through trial, friction, and imperfect bargains.'
            },
            {
                actNumber: 3,
                title: 'Chaos',
                focus: 'Claim what was sought and immediately face the unforeseen bill that comes due.'
            },
            {
                actNumber: 4,
                title: 'Return',
                focus: 'Fight back to familiar ground and prove the cost has permanently remade the character.'
            }
        ],
        sequenceGuides: [
            {
                title: 'Comfort',
                purpose: 'Establish the character’s settled routine, competence, and quiet protective habit.',
                craftMove: 'Show how their current life works well enough that leaving it feels risky.',
                watchOut: 'Avoid making comfort look miserable; give them something real to lose.'
            },
            {
                title: 'Desire',
                purpose: 'Ignite a concrete, urgent want that the comfortable world cannot satisfy.',
                craftMove: 'Tie the external goal directly to an unspoken emotional hunger.',
                watchOut: 'Keep the desire active and actionable rather than vague yearning.'
            },
            {
                title: 'The Unfamiliar',
                purpose: 'Step into a situation whose rules, people, and consequences the lead cannot control.',
                craftMove: 'Let early misreadings of the new rules produce immediate friction.',
                watchOut: 'Ensure the boundary between old order and new territory feels unmistakable.'
            },
            {
                title: 'Adaptation',
                purpose: 'Show the lead learning to operate, improvise, and form uneasy alliances in the new arena.',
                craftMove: 'Reward cleverness while quietly compromising their old moral or personal guardrails.',
                watchOut: 'Avoid smooth montage mastery; keep every lesson hard-won.'
            },
            {
                title: 'The Find',
                purpose: 'Deliver what the lead thought they wanted—and expose what getting it actually costs.',
                craftMove: 'Pair the apparent victory with a sharper truth or deeper trap.',
                watchOut: 'Never let the midpoint feel like a simple win; make it pivot the whole pursuit.'
            },
            {
                title: 'The Price',
                purpose: 'Collect the full debt incurred during Adaptation and The Find.',
                craftMove: 'Strip away borrowed allies or clever workarounds so the lead stands exposed.',
                watchOut: 'Root the fallout in choices the lead actually made, not bad luck.'
            },
            {
                title: 'The Way Back',
                purpose: 'Force the lead back toward their starting world under relentless pressure.',
                craftMove: 'Combine external pursuit with the hard choice of what to carry back and what to leave behind.',
                watchOut: 'Keep agency firmly in the lead’s hands through the final confrontation.'
            },
            {
                title: 'Changed',
                purpose: 'Land back where things began, visibly transformed by the journey.',
                craftMove: 'Stage a quiet parallel to Comfort that reveals the new person without explaining it.',
                watchOut: 'Avoid reverting to old habits; honor the permanent shift.'
            }
        ]
    },
    ...CLASSIC_FORM_SEQUENCE_GUIDES_PART2
};
