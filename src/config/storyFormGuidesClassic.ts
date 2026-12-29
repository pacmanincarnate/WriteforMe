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
                title: 'Confrontation, The Midpoint Shift & Core Test',
                focus: 'Test the premise through rising complications, pivot on a perspective-altering midpoint, and compound earlier choices into a defining impasse.'
            },
            {
                actNumber: 3,
                title: 'Climax, Synthesis & Transformed Equilibrium',
                focus: 'Converge established threads into a decisive choice and land in a lived-in, transformed aftermath matched to the story’s tone.'
            }
        ],
        sequenceGuides: [
            {
                title: 'Status Quo & Inciting Disruption',
                purpose: 'Run a self-contained opening mini-arc—introducing the world, active relationships (including supporting cast), and foreshadowed setups—before an oblique disruption tilts life off-axis.',
                craftMove: 'Give the lead a concrete everyday pursuit with live interpersonal dynamics, anchor what they value or crave, and plant the ordinary details that let the catalyst land causally.',
                watchOut: 'Replace static solo-routine montages or two-line rushed setups with active scenes where lived-in interactions and small complications carry real momentum.'
            },
            {
                title: 'Predicament, Resistance & Lock-In',
                purpose: 'Show the protagonist actively trying to handle the disruption on familiar terms until committing across the threshold becomes unavoidable.',
                craftMove: 'Escalate sensible half-measures that complicate the lead’s footing and lead to an active, consequential commitment at the act break.',
                watchOut: 'Replace passive hesitation or repetitive complaining with intelligent, character-true attempts to keep control.'
            },
            {
                title: 'First Attempt & Early Friction',
                purpose: 'Launch into unfamiliar territory where the lead’s first smart strategy wins partial traction while uncovering independent ally agendas and deeper rules.',
                craftMove: 'Chain every turn through "therefore / but" consequence so a capable plan achieves genuine progress while revealing a larger layer to the problem.',
                watchOut: 'Avoid passive filler or instant effortless harmony; give partners distinct motives that create lively, earned friction.'
            },
            {
                title: 'Escalating Tests & Midpoint Shift',
                purpose: 'Entangle personal bonds with external stakes and pivot on a discovery, commitment, or reversal that reframes what came before.',
                craftMove: 'Let a genuine beat of warmth, wonder, or apparent progress breathe right before a perspective-altering turn re-illuminates earlier details.',
                watchOut: 'Avoid a mid-story speech or random shock; hinge the turn on something already seeded in the opening act.'
            },
            {
                title: 'Proactive Push & Counter-Pressure',
                purpose: 'Pit a sharper, proactive lead against observant counter-pressure that adapts to what it can realistically see.',
                craftMove: 'Deliver mixed or consequential wins where genuine tactical progress introduces a real personal, relational, or practical trade-off.',
                watchOut: 'Keep opposing forces smart and grounded in what they actually know rather than cartoonishly omniscient.'
            },
            {
                title: 'Compounding Fallout & Core Impasse',
                purpose: 'Bring external pressure and the lead’s own opening blind spot due at once in the story’s native stakes.',
                craftMove: 'Root the setback or impasse in character truth and convey it through concrete, proportionate specifics rather than melodrama.',
                watchOut: 'Skip melodramatic despair monologues; let specific missed moments, stalled plans, or real losses match the genre’s register.'
            },
            {
                title: 'Regroup, Fresh Clarity & Climax Threshold',
                purpose: 'Turn honest self-recognition into an earned rally built from established tools and bonds, then spring a live threshold wrinkle.',
                craftMove: 'Assemble the final push from earlier setups, then introduce a live complication that asks the lead to improvise.',
                watchOut: 'Avoid overnight flaw cures or last-minute magic fixes; let resolve arrive earned and grounded.'
            },
            {
                title: 'Climax & Resonant Resolution',
                purpose: 'Resolve plot and character as one through a defining choice in the genre’s native currency, then settle into a lived-in aftermath.',
                craftMove: 'Prove transformation through concrete action, honor the story’s authentic emotional register (warm, joyful, wry, or bittersweet), and echo the opening world in a changed light.',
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
                purpose: 'Expose the limits of the lead’s old playbook in the story’s sharpest setback or impasse.',
                craftMove: 'Have opposing pressure and the lead’s own default habit collide in the story’s native stakes so easy shortcuts stop working.',
                watchOut: 'Ensure the setback grows out of earlier choices rather than an arbitrary ambush.'
            },
            {
                title: 'Climax',
                purpose: 'Force the lead to face the central problem directly using what they have actually learned.',
                craftMove: 'Make the decisive turn hinge on a concrete, consequential choice matched to the genre rather than luck.',
                watchOut: 'Keep every active thread converging here so no major setup is left dangling.'
            },
            {
                title: 'Aftermath',
                purpose: 'Establish the changed world and let the human meaning of what was won, risked, or changed register.',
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
                purpose: 'Prepare for the heart of the central challenge as stakes sharpen and old assurances are tested.',
                craftMove: 'Use grounded reconnaissance, candid exchanges among allies, and focused anticipation calibrated to the genre to raise the stakes.',
                watchOut: 'Do not rush straight into the ordeal without letting threshold anticipation build.'
            },
            {
                title: 'The Ordeal',
                purpose: 'Confront the central defining test (life-or-death in adventure/thriller, relational or identity-defining in softer genres) where old habits no longer suffice.',
                craftMove: 'Push the lead past their opening habit so succeeding requires genuine courage, honesty, or ingenuity.',
                watchOut: 'Make coming through transformative and consequential, leaving real change in the lead or their bonds.'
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
            'A tight, character-driven loop of eight turns across four quarters: comfort, desire, stepping into the unfamiliar, earning what was sought and facing its real consequence, and returning genuinely changed.',
        actGuides: [
            {
                actNumber: 1,
                title: 'Order',
                focus: 'Show a settled character in their zone of comfort and spark the specific want that unsettles it.'
            },
            {
                actNumber: 2,
                title: 'Crossing',
                focus: 'Step into unfamiliar rules and adapt through trial, discovery, and imperfect bargains.'
            },
            {
                actNumber: 3,
                title: 'Reckoning',
                focus: 'Claim what was sought and face the unexpected consequence, responsibility, or price that comes with it.'
            },
            {
                actNumber: 4,
                title: 'Return',
                focus: 'Carry what was won back to familiar ground and prove the journey has genuinely changed the character.'
            }
        ],
        sequenceGuides: [
            {
                title: 'Comfort',
                purpose: 'Establish the character’s settled routine, competence, and familiar default habit.',
                craftMove: 'Show how their current life works well enough that leaving it feels like a real risk.',
                watchOut: 'Avoid making comfort look miserable; give them something real to value.'
            },
            {
                title: 'Desire',
                purpose: 'Ignite a concrete, active want that the comfortable world cannot satisfy.',
                craftMove: 'Tie the external goal directly to an authentic human yearning or curiosity.',
                watchOut: 'Keep the desire active and actionable rather than vague yearning.'
            },
            {
                title: 'The Unfamiliar',
                purpose: 'Step into a situation whose rules, people, and consequences the lead cannot simply control.',
                craftMove: 'Let early misreadings or surprises in the new rules produce immediate engagement and friction.',
                watchOut: 'Ensure the boundary between old order and new territory feels unmistakable.'
            },
            {
                title: 'Adaptation',
                purpose: 'Show the lead learning to operate, improvise, and build lively or uneasy alliances in the new arena.',
                craftMove: 'Reward resourcefulness and curiosity while stretching the lead beyond their old habits and assumptions.',
                watchOut: 'Avoid smooth montage mastery; keep every breakthrough earned through live interaction.'
            },
            {
                title: 'The Find',
                purpose: 'Deliver what the lead thought they wanted—and reveal the unexpected consequence, obligation, or deeper truth attached to it.',
                craftMove: 'Pair the genuine breakthrough or acquisition with a sharper truth or wider stake that reframes the journey.',
                watchOut: 'Ensure the midpoint genuinely pivots what comes next rather than ending the momentum.'
            },
            {
                title: 'The Price',
                purpose: 'Ask the real personal, relational, or practical price incurred during Adaptation and The Find, scaled to the story’s genre.',
                craftMove: 'Test the lead without easy fallbacks so they must face the honest consequence of their own choices.',
                watchOut: 'Root the consequence in choices the lead actually made rather than arbitrary misery.'
            },
            {
                title: 'The Way Back',
                purpose: 'Carry what was gained back toward familiar ground under active, consequential stakes.',
                craftMove: 'Combine external momentum with a clear choice of what to bring back and what old habit to leave behind.',
                watchOut: 'Keep agency firmly in the lead’s hands through the final confrontation or commitment.'
            },
            {
                title: 'Changed',
                purpose: 'Land back where things began, visibly transformed by the journey in the book’s native register.',
                craftMove: 'Stage a quiet parallel to Comfort that reveals the new person without explaining it.',
                watchOut: 'Avoid reverting to old habits; honor the permanent shift.'
            }
        ]
    },
    ...CLASSIC_FORM_SEQUENCE_GUIDES_PART2
};
