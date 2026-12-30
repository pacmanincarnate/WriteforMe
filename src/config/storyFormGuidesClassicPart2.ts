/**
 * @module config/storyFormGuidesClassicPart2
 * Author-voice meso-planning guides for the remaining Classic story forms.
 */
import type { FormSequenceGuideSpec } from './storyFormSequenceGuides';

export const CLASSIC_FORM_SEQUENCE_GUIDES_PART2: Record<string, FormSequenceGuideSpec> = {
    seven_point: {
        formRhythm:
            'Seven load-bearing turns engineered backwards from the resolution: opening hook, two plot turns, two external pinches, a midpoint pivot from reaction to action, and payoff.',
        actGuides: [
            {
                actNumber: 1,
                title: 'Beginning',
                focus: 'Anchor the protagonist in the opposite of their ending state, then disrupt their world into motion.'
            },
            {
                actNumber: 2,
                title: 'Middle',
                focus: 'Apply external pressure, pivot from reacting to acting at the midpoint, and break the plan.'
            },
            {
                actNumber: 3,
                title: 'End',
                focus: 'Claim the final missing piece and fulfill the premise through decisive action.'
            }
        ],
        sequenceGuides: [
            {
                title: 'Hook',
                purpose: 'Show the lead in the exact emotional and situational opposite of where they will finish.',
                craftMove: 'Make the contrast vivid through action and relationships so the arc has clear distance to travel.',
                watchOut: 'Avoid passive exposition; let the opening situation move under its own small tension.'
            },
            {
                title: 'First Plot Turn',
                purpose: 'Introduce the person, event, or discovery that sets the main story irreversibly in motion.',
                craftMove: 'Connect the turn directly to the story’s central conflict and lock the lead into responding.',
                watchOut: 'Ensure the turn closes off the option of simply staying put.'
            },
            {
                title: 'First Pinch',
                purpose: 'Apply unmistakable pressure from the opposition or stakes, forcing the lead to commit harder.',
                craftMove: 'Show the opposing force acting with real competence off-stage and closing a safe margin.',
                watchOut: 'Avoid filler reaction scenes; make the pressure concrete and urgent.'
            },
            {
                title: 'Midpoint',
                purpose: 'Pivot the protagonist from reacting to events to taking proactive charge of the pursuit.',
                craftMove: 'Root the shift in a hard realization, commitment, or discovery that changes their posture.',
                watchOut: 'Ensure the lead’s new initiative immediately draws sharper resistance.'
            },
            {
                title: 'Second Pinch',
                purpose: 'Test the lead’s proactive plan to its breaking point so old shortcuts stop working.',
                craftMove: 'Bring adaptive counter-pressure and the lead’s blind spot together in the story’s native stakes.',
                watchOut: 'Keep the setback logical, proportionate to the genre, and earned from prior moves.'
            },
            {
                title: 'Second Plot Turn',
                purpose: 'Put the final piece of truth, courage, or resource within the lead’s reach.',
                craftMove: 'Have the missing piece come from an earlier setup or relationship rather than out of nowhere.',
                watchOut: 'Avoid handing over an easy victory; winning the final piece should still carry a price.'
            },
            {
                title: 'Resolution',
                purpose: 'Execute the promise of the story and settle into the transformed state opposite the Hook.',
                craftMove: 'Prove the change through action at peak stakes, then let the aftermath breathe briefly.',
                watchOut: 'Tie off every major thread cleanly without over-explaining.'
            }
        ]
    },
    beat_sheet: {
        formRhythm:
            'Fifteen brisk, commercial-pace turns built for tight forward momentum: fast setup, rich promise-of-the-premise exploration, sharp midpoint, deep all-is-lost drop, and convergent finale.',
        actGuides: [
            {
                actNumber: 1,
                title: 'Act 1',
                focus: 'Snapshot the opening life, seed the theme, deliver the catalyst, and wrestle through the debate.'
            },
            {
                actNumber: 2,
                title: 'Act 2',
                focus: 'Cross over, weave the B-story, deliver on the premise, pivot at midpoint, tighten pressure, and hit bottom.'
            },
            {
                actNumber: 3,
                title: 'Act 3',
                focus: 'Synthesize A and B stories into a plan, execute the storming finale, and mirror the opening image.'
            }
        ],
        sequenceGuides: [
            {
                title: 'Opening Image',
                purpose: 'Capture a crisp, memorable snapshot of the lead’s world and habit before change begins.',
                craftMove: 'Pick a visual setting and small action that can be echoed in reverse at the end.',
                watchOut: 'Keep it kinetic and lived-in rather than a static portrait.'
            },
            {
                title: 'Theme',
                purpose: 'Surface the story’s core question organically through someone else’s offhand truth or friction.',
                craftMove: 'Let the lead brush past or misunderstand the truth so it lands lightly.',
                watchOut: 'Never write a preachy lecture; disguise the thematic seed inside real conversation.'
            },
            {
                title: 'Setup',
                purpose: 'Flesh out the lead’s routines, allies, rivals, and the six things that need fixing.',
                craftMove: 'Plant physical details, habits, and debts that will pay off in Act 3.',
                watchOut: 'Keep the ordinary world moving with small goals so setup never stalls.'
            },
            {
                title: 'Catalyst',
                purpose: 'Deliver the unmistakable event that knocks the old life sideways.',
                craftMove: 'Make the disruption concrete, public or personal, and impossible to undo.',
                watchOut: 'Avoid soft hints; the catalyst must genuinely change the lead’s day.'
            },
            {
                title: 'Debate',
                purpose: 'Show the lead weighing the cost, testing a workaround, and wrestling with whether to leap.',
                craftMove: 'Ground the debate in real action and conflicting advice rather than solo brooding.',
                watchOut: 'Avoid circular hesitation; each step should narrow the safe options.'
            },
            {
                title: 'Crossing Over',
                purpose: 'Make an active, irreversible choice to step into the new arena.',
                craftMove: 'Mark the crossing with a clear physical or relational threshold.',
                watchOut: 'Ensure the lead chooses to step through the door rather than being shoved.'
            },
            {
                title: 'B Story',
                purpose: 'Launch or deepen the relationship or subplot that carries the story’s emotional truth.',
                craftMove: 'Introduce a counterpart whose perspective challenges the lead’s protective habit.',
                watchOut: 'Tie the B-story practically to the new world so it never feels bolted on.'
            },
            {
                title: 'Promise of the Premise',
                purpose: 'Deliver the core pleasures, discoveries, and complications the reader came for.',
                craftMove: 'Escalate set-pieces or relational friction where early wins quietly breed deeper trouble.',
                watchOut: 'Keep causal links tight between episodes so momentum never turns into filler.'
            },
            {
                title: 'Midpoint',
                purpose: 'Land a false victory or false defeat that raises stakes and starts a harder clock.',
                craftMove: 'Entangle A-story stakes and B-story vulnerability in the same turning moment.',
                watchOut: 'Change the nature of the game rather than merely repeating an earlier clash.'
            },
            {
                title: 'Pressure Mounts',
                purpose: 'Show the opposition regrouping while internal cracks and external threats close in.',
                craftMove: 'Have earlier shortcuts and half-truths backfire one by one.',
                watchOut: 'Keep the pressure coming from established forces acting on what they know.'
            },
            {
                title: 'All Is Lost',
                purpose: 'Deliver the sharpest setback in the story’s native currency—a stalled plan, relational rift, or genuine loss where the old approach stops working.',
                craftMove: 'Tie the setback directly to the lead’s flawed approach so it lands personally and honestly.',
                watchOut: 'Avoid cheap shock or imported grimdark misery; match the weight cleanly to the genre.'
            },
            {
                title: 'Dark Night',
                purpose: 'Let the lead sit in quiet honesty with the setback until the truth of the B-story breaks through.',
                craftMove: 'Use understated, concrete stillness rather than melodramatic self-pity.',
                watchOut: 'Keep the realization grounded and imperfect—honesty, not an instant cure.'
            },
            {
                title: 'The Plan',
                purpose: 'Fuse external resources with hard-won inner clarity into a bold final move.',
                craftMove: 'Draw strictly on tools, allies, and clues established earlier.',
                watchOut: 'Leave room for the plan to fracture on contact in the finale.'
            },
            {
                title: 'Finale',
                purpose: 'Storm the stronghold, adapt when the plan breaks, and prove the inner change in action.',
                craftMove: 'Resolve external conflict and B-story tension together through a costly choice.',
                watchOut: 'Make sure every major planted detail cashes in cleanly.'
            },
            {
                title: 'Closing Image',
                purpose: 'Leave a final visual and emotional echo of the Opening Image, unmistakably transformed.',
                craftMove: 'Trust a sharp physical detail and a changed dynamic over summary prose.',
                watchOut: 'Keep it concise and resonant.'
            }
        ]
    },
    freytag: {
        formRhythm:
            'A symmetrical dramatic arc rising toward a single, decisive central reversal, followed by the inexorable unraveling of its consequences.',
        actGuides: [
            {
                actNumber: 1,
                title: 'Rise',
                focus: 'Establish the people, place, and latent tension, then escalate complications toward the peak.'
            },
            {
                actNumber: 2,
                title: 'Peak',
                focus: 'Deliver the central turning point where fortunes reverse irreversibly.'
            },
            {
                actNumber: 3,
                title: 'Fall',
                focus: 'Play out the consequences of the reversal to their inevitable close without inventing a second peak.'
            }
        ],
        sequenceGuides: [
            {
                title: 'Exposition',
                purpose: 'Establish the characters, social order, and the fault line already humming beneath the surface.',
                craftMove: 'Show the existing tension through active relationships and concrete local stakes.',
                watchOut: 'Avoid dry background lectures; reveal history through present friction.'
            },
            {
                title: 'Rising Action',
                purpose: 'Escalate choices and counter-moves until every party is committed on a collision course.',
                craftMove: 'Tighten the knot between competing desires so compromise becomes impossible.',
                watchOut: 'Keep momentum building cleanly toward the central peak rather than peaking too early.'
            },
            {
                title: 'Climax',
                purpose: 'Execute the decisive central reversal that permanently turns the characters’ fortunes.',
                craftMove: 'Make the reversal spring from an irreversible choice or collision at maximum tension.',
                watchOut: 'Because this is the story’s true centre, ensure everything after it is consequence, not a second climax.'
            },
            {
                title: 'Falling Action',
                purpose: 'Trace the rippling fallout as characters try—and fail or pay—to contain what the peak unleashed.',
                craftMove: 'Keep dramatic interest high through moral reckoning, shifting loyalties, and narrowing options.',
                watchOut: 'Do not introduce a brand-new late antagonist; let the central reversal drive every turn.'
            },
            {
                title: 'Denouement',
                purpose: 'Untie the final knots and show what endures once the storm has spent itself.',
                craftMove: 'Land on a quiet, earned truth that honors the full weight of the fall.',
                watchOut: 'Avoid rushing or tacking on an artificial late twist.'
            }
        ]
    },
    fichtean: {
        formRhythm:
            'High-velocity, crisis-driven storytelling that grounds a taut, pressurized equilibrium in Sequence 1 and climbs through interlocking crises where each fix triggers a worse fallout.',
        actGuides: [
            {
                actNumber: 1,
                title: 'Baseline & Crises',
                focus: 'Ground the fragile baseline and key relationships in Sequence 1, then ignite and escalate through four causal crises while weaving character history under pressure.'
            },
            {
                actNumber: 2,
                title: 'Climax',
                focus: 'Bring every accumulated debt and thread crashing due at once.'
            },
            {
                actNumber: 3,
                title: 'Fall',
                focus: 'Settle swiftly into the changed reality left in the wake of the collision.'
            }
        ],
        sequenceGuides: [
            {
                title: 'Before the Fall',
                purpose: 'Establish the lived-in world, key relationships, and immediate local friction just before everything breaks.',
                craftMove: 'Show who people are and what they stand to lose through an active everyday pursuit with a hairline crack.',
                watchOut: 'Keep the opening lean and kinetic so it feels like a taut wire rather than static exposition.'
            },
            {
                title: 'Opening Crisis',
                purpose: 'Ignite the urgent problem out of Sequence 1’s baseline, forcing immediate action.',
                craftMove: 'Orient the reader via immediate tactile choices and stakes as the equilibrium snaps.',
                watchOut: 'Keep the disruption tightly chained to the relationships and pressures seeded in Before the Fall.'
            },
            {
                title: 'Second Crisis',
                purpose: 'Show the lead’s smart fix for the opening crisis immediately creating a sharper, wider problem.',
                craftMove: 'Use tight cause-and-effect so the new danger is directly authored by the first solution.',
                watchOut: 'Avoid unrelated obstacles; keep every crisis chained to the last.'
            },
            {
                title: 'Third Crisis',
                purpose: 'Force buried backstory, old debts, or hidden truths to surface under mounting pressure.',
                craftMove: 'Reveal past history only as ammunition or leverage inside present conflict.',
                watchOut: 'Avoid slowing down for flashback dumps; keep the clock ticking.'
            },
            {
                title: 'Fourth Crisis',
                purpose: 'Strip away every fallback until only one costly, dangerous path remains.',
                craftMove: 'Have opposing forces and personal loyalties collide to close the final escape route.',
                watchOut: 'Ensure the narrowing feels earned by all three prior crises.'
            },
            {
                title: 'Climax',
                purpose: 'Collide every crisis at once in a fast, decisive confrontation.',
                craftMove: 'Pay off the surfaced backstory and force a defining choice at peak speed.',
                watchOut: 'Keep the climax kinetic and grounded in established stakes.'
            },
            {
                title: 'Falling Action',
                purpose: 'Show the immediate aftermath and changed equilibrium in a crisp, resonant close.',
                craftMove: 'Let one sharp sensory detail or brief exchange carry the cost of survival.',
                watchOut: 'Leave early while the energy is still taut; avoid bloated epilogues.'
            }
        ]
    },
    kishotenketsu: {
        formRhythm:
            'A gentle, observant four-part structure built on contrast, pattern, and sudden recognition rather than antagonism, ticking clocks, or escalating conflict.',
        actGuides: [
            {
                actNumber: 1,
                title: 'Ki',
                focus: 'Introduce the people, place, and quiet rhythms of daily life with warmth and specificity.'
            },
            {
                actNumber: 2,
                title: 'Shō',
                focus: 'Deepen those same patterns, relationships, and textures without forcing a crisis.'
            },
            {
                actNumber: 3,
                title: 'Ten',
                focus: 'Introduce an unexpected, seemingly unrelated element that reframes everything seen so far.'
            },
            {
                actNumber: 4,
                title: 'Ketsu',
                focus: 'Reconcile the opening world and the unexpected turn into quiet, resonant harmony.'
            }
        ],
        sequenceGuides: [
            {
                title: 'Introduction',
                purpose: 'Establish the place, people, and lived-in texture of the world without manufacturing a problem.',
                craftMove: 'Build interest through sensory detail, small routines, craft, and subtle relational warmth.',
                watchOut: 'Do not invent an antagonist, threat, or artificial crisis; trust ordinary life to hold attention.'
            },
            {
                title: 'Development',
                purpose: 'Deepen and vary the opening motifs, relationships, and quiet expectations along the same line.',
                craftMove: 'Layer small discoveries, seasonal shifts, or shared work that enrich what Introduction established.',
                watchOut: 'Keep the tone steady and unhurried rather than forcing melodrama or conflict.'
            },
            {
                title: 'Twist',
                purpose: 'Bring in a surprising, seemingly unconnected element, visitor, memory, or perspective.',
                craftMove: 'Create a genuine jolt of curiosity or re-contextualization through juxtaposition rather than combat.',
                watchOut: 'Avoid turning the twist into a villainous ambush; let it unsettle assumptions quietly.'
            },
            {
                title: 'Conclusion',
                purpose: 'Show how the unexpected element and the opening world belong together in a new light.',
                craftMove: 'Deliver quiet emotional recognition as earlier details click into unexpected harmony.',
                watchOut: 'Avoid heavy-handed explanation; let the juxtaposition itself create the resonance.'
            }
        ]
    }
};
