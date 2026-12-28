/**
 * @module config/storyFormGuidesGenre
 * Author-voice meso-planning guides for the Genre and Short-Form story forms.
 */
import type { FormSequenceGuideSpec } from './storyFormSequenceGuides';

export const GENRE_FORM_SEQUENCE_GUIDES: Record<string, FormSequenceGuideSpec> = {
    romance: {
        formRhythm:
            'An emotionally intimate arc where two distinct lives collide, deepen through vulnerability and an outside second plot, endure a painful rupture, and choose each other with open eyes.',
        actGuides: [
            {
                actNumber: 1,
                title: 'Meeting',
                focus: 'Establish each lead’s separate world and emotional armor, spark unmistakable chemistry, and bind them together.'
            },
            {
                actNumber: 2,
                title: 'Falling',
                focus: 'Deepen mutual trust and risk while an external second plot tests and complicates their bond.'
            },
            {
                actNumber: 3,
                title: 'Choosing',
                focus: 'Face the deepest doubt, risk everything in an honest declaration, and earn lasting togetherness.'
            }
        ],
        sequenceGuides: [
            {
                title: 'Ordinary Lives',
                purpose: 'Show each lead’s independent life, competence, and the quiet emotional gap they protect.',
                craftMove: 'Ground both leads in daily relationships and habits before they ever cross paths.',
                watchOut: 'Give both partners full agency and distinct worlds rather than making one a mere prize.'
            },
            {
                title: 'First Encounter',
                purpose: 'Stage a memorable collision that leaves neither character indifferent.',
                craftMove: 'Let attraction, friction, or sharp curiosity spark through concrete behavior and subtext.',
                watchOut: 'Avoid generic instant perfection; let personality and circumstance create real charge.'
            },
            {
                title: 'The Spark',
                purpose: 'Show an undeniable pull or lingering reaction one or both leads try to rationalize away.',
                craftMove: 'Pair reluctant awareness with small, telling moments that disrupt their usual composure.',
                watchOut: 'Keep their defenses believable so the pull feels earned rather than convenient.'
            },
            {
                title: 'Bound Together',
                purpose: 'Establish a practical, social, or emotional tether that keeps them in each other’s orbit.',
                craftMove: 'Lock them into shared proximity or a joint obligation neither can easily walk away from.',
                watchOut: 'Make the tether organic to the world and second plot rather than contrived.'
            },
            {
                title: 'Second Plot',
                purpose: 'Bring an outside complication, rivalry, or shared problem into the foreground for both leads.',
                craftMove: 'Use the external pressure to reveal contrasting values and protective instincts.',
                watchOut: 'Tie the second plot directly to the relationship’s growth instead of letting it run in parallel.'
            },
            {
                title: 'Romantic Gesture',
                purpose: 'Have one lead take a genuine, unguarded emotional or practical risk for the other.',
                craftMove: 'Pivot the midpoint on real tenderness or vulnerability that shifts their bond.',
                watchOut: 'Ensure the gesture costs the giver something personal.'
            },
            {
                title: 'Obstacle',
                purpose: 'Let the outside problem or old emotional armor collide directly with their growing closeness.',
                craftMove: 'Create a painful trade-off where protecting the external goal threatens the bond.',
                watchOut: 'Root misunderstandings in real values and fears rather than easily cleared-up non-communication.'
            },
            {
                title: 'Partnership',
                purpose: 'Show them working the external problem side-by-side, proving how well they fit together.',
                craftMove: 'Contrast genuine teamwork and warmth right before the deepest fear strikes.',
                watchOut: 'Let small unspoken doubts linger beneath the surface competence.'
            },
            {
                title: 'Doubt and Despair',
                purpose: 'Trigger the lowest point where one or both believe the relationship cannot survive the cost.',
                craftMove: 'Have their core protective flaw—fear of betrayal, burden, or loss—drive the retreat.',
                watchOut: 'Avoid petty melodrama; make the heartbreak feel deeply human and understandable.'
            },
            {
                title: 'Grand Declaration',
                purpose: 'Move one lead to drop their armor completely and risk rejection with an honest, active gesture.',
                craftMove: 'Express love through costly action and plain truth rather than polished speeches.',
                watchOut: 'Require both leads to meet halfway in their own way.'
            },
            {
                title: 'Resolution',
                purpose: 'Clear the final practical or external obstacle together using their hard-won trust.',
                craftMove: 'Pay off the second plot cleanly so nothing hangs over their choice.',
                watchOut: 'Keep both characters active in settling the external stakes.'
            },
            {
                title: 'Ever After',
                purpose: 'Show their shared life or new beginning in a warm, specific, grounded closing moment.',
                craftMove: 'Echo an ordinary detail from Ordinary Lives to show how deeply both have opened.',
                watchOut: 'Avoid sugary clichés; keep the ending true to their voices.'
            }
        ]
    },
    mystery: {
        formRhythm:
            'A fair-play investigative arc driven by curiosity, competing motives, planted physical clues, a convincing false lead, and a solution that snaps earlier facts into place.',
        actGuides: [
            {
                actNumber: 1,
                title: 'The Crime',
                focus: 'Ground the investigator’s baseline world and methods, present the mystery incompletely, and gather the first telling oddities.'
            },
            {
                actNumber: 2,
                title: 'The Trail',
                focus: 'Press suspects with real secrets, chase a plausible wrong theory, survive a mid-case blow, and spot the hidden link.'
            },
            {
                actNumber: 3,
                title: 'The Answer',
                focus: 'Discredit or endanger the investigator at rock bottom, then deliver a fair, devastating reveal and its aftermath.'
            }
        ],
        sequenceGuides: [
            {
                title: 'The Investigator',
                purpose: 'Establish the investigator’s ordinary world, daily craft, relationships, and the personal blind spot or quiet obligation before the central case erupts.',
                craftMove: 'Ground deduction in lived-in routine, everyday friction, and supporting cast before the crime breaks the surface.',
                watchOut: 'Give the opening its own small localized tension and foreshadowing rather than stalling in static exposition.'
            },
            {
                title: 'The Crime',
                purpose: 'Establish the crime or central mystery as seen through incomplete, biased witnesses, pulling the investigator in.',
                craftMove: 'Anchor physical anomalies in plain sight with natural, everyday explanations.',
                watchOut: 'Keep the culprit’s true motive hidden while giving the scene immediate human weight.'
            },
            {
                title: 'First Clues',
                purpose: 'Examine the scene, collect early facts, and notice one odd detail that does not quite fit.',
                craftMove: 'Seed fair-play evidence alongside plausible red herrings.',
                watchOut: 'Avoid hiding key physical facts from the reader; show them innocently.'
            },
            {
                title: 'Suspects',
                purpose: 'Interview and pressure suspects who each have credible motives and lesser secrets to protect.',
                craftMove: 'Give innocent suspects real reasons to lie so every evasion feels earned.',
                watchOut: 'Ensure every suspect feels like a living person rather than a cardboard cutout.'
            },
            {
                title: 'False Lead',
                purpose: 'Follow a convincing, well-supported wrong answer that temporarily explains the evidence.',
                craftMove: 'Make the wrong theory smart enough that the reader respects the investigator for pursuing it.',
                watchOut: 'Plant one small contradiction during the false lead that will later break it open.'
            },
            {
                title: 'Second Blow',
                purpose: 'Strike with a new crime, silenced witness, or twist that shatters the working theory.',
                craftMove: 'Force the culprit to react defensively to the investigator’s pressure, leaving fresh traces.',
                watchOut: 'Keep the escalation strictly tied to what the culprit knows the investigator is learning.'
            },
            {
                title: 'The Hidden Link',
                purpose: 'Connect an overlooked detail from early in the case to the new evidence, reordering everything.',
                craftMove: 'Turn a seemingly trivial background detail into the key hinge of the truth.',
                watchOut: 'Ensure the link relies only on facts already placed on the board.'
            },
            {
                title: 'Low Point',
                purpose: 'Corner, discredit, or isolate the investigator just as the truth becomes dangerous.',
                craftMove: 'Have the investigator’s own blind spot or hasty assumption cost them official backing.',
                watchOut: 'Keep the danger immediate and personal.'
            },
            {
                title: 'The Reveal',
                purpose: 'Name who, how, and why—and prove it using clues already shown.',
                craftMove: 'Stage the reveal as an active confrontation or trap where the culprit’s own cover betrays them.',
                watchOut: 'Avoid long monologue recaps; let physical proof and sharp dialogue snap the puzzle shut.'
            },
            {
                title: 'Aftermath',
                purpose: 'Show justice, compromise, or the human residue left once the truth is out.',
                craftMove: 'Honor the emotional cost paid by survivors and the investigator alike.',
                watchOut: 'Keep the close grounded in the moral texture of the world.'
            }
        ]
    },
    thriller: {
        formRhythm:
            'Relentless forward pressure built on a visible threat, an outmatched lead pulled in against their will, a hard deadline, and escalating consequences until the final stand.',
        actGuides: [
            {
                actNumber: 1,
                title: 'Threat',
                focus: 'Establish the lead’s lived-in baseline as the danger’s shadow appears, drag the lead into its path, and lock in an unforgiving clock.'
            },
            {
                actNumber: 2,
                title: 'Pursuit',
                focus: 'Escalate every counter-move into worse danger, expose a betrayal, and strip away all allies.'
            },
            {
                actNumber: 3,
                title: 'Confrontation',
                focus: 'Force a desperate final stand and count the true cost of survival.'
            }
        ],
        sequenceGuides: [
            {
                title: 'The Threat',
                purpose: 'Ground the lead’s ordinary life, competence, and relationships while demonstrating the first shadow of the danger before the lead is dragged into it.',
                craftMove: 'Pair lived-in everyday pursuit and relational stakes with clear rules and physical reach of the approaching threat.',
                watchOut: 'Keep the lead’s baseline active and relatable while keeping the antagonist’s reach grounded rather than omniscient.'
            },
            {
                title: 'Pulled In',
                purpose: 'Entangle the lead through duty, accident, or an impossible choice they cannot walk past.',
                craftMove: 'Use the lead’s own decency or ordinary skill to hook them onto the track.',
                watchOut: 'Make their involvement unavoidable rather than reckless curiosity.'
            },
            {
                title: 'The Clock',
                purpose: 'Set an explicit deadline or narrowing window that locks the lead into active pursuit.',
                craftMove: 'Tie the ticking clock to someone or something concrete the lead refuses to lose.',
                watchOut: 'Ensure the deadline genuinely governs every subsequent choice.'
            },
            {
                title: 'First Move',
                purpose: 'Have the lead take smart initiative—only for the move to misfire or alert the threat.',
                craftMove: 'Show why outmatched ordinary tradecraft hits harder resistance than expected.',
                watchOut: 'Avoid making the lead look foolish; let the opposition simply be better prepared.'
            },
            {
                title: 'Reversal',
                purpose: 'Reveal the threat is larger, closer, or differently aimed than the lead believed.',
                craftMove: 'Pivot the midpoint on an operational shock that ruins the safe plan.',
                watchOut: 'Keep the surprise rooted in earlier clues.'
            },
            {
                title: 'Betrayal',
                purpose: 'Break a trusted assumption or alliance, raising paranoia and cutting off safe shelter.',
                craftMove: 'Give the betrayer a credible human motive rather than pure malice.',
                watchOut: 'Seed subtle behavioral friction earlier so the betrayal feels sharp in hindsight.'
            },
            {
                title: 'Cornered',
                purpose: 'Strip away allies, time, and fallback routes until survival hinges on raw resourcefulness.',
                craftMove: 'Show the lead’s fatigue and narrowing options through concrete physical pressure.',
                watchOut: 'Avoid despair speeches; keep the lead thinking and moving under duress.'
            },
            {
                title: 'Last Stand',
                purpose: 'Meet the threat head-on using an improvised move built from established skills and clues.',
                craftMove: 'Make victory or survival cost something real and irreversible.',
                watchOut: 'Ensure the lead wins through nerve and earlier setups, not sudden luck.'
            },
            {
                title: 'Aftershock',
                purpose: 'Register what survived, what broke, and how the world feels in the quiet after danger.',
                craftMove: 'Use sensory stillness and small human details to let the adrenaline settle.',
                watchOut: 'Keep the close terse and unsentimental.'
            }
        ]
    },
    tragedy: {
        formRhythm:
            'An inexorable descent where an admirable protagonist is undone by their own defining flaw—making every clever fix deepen the trap until recognition arrives too late.',
        actGuides: [
            {
                actNumber: 1,
                title: 'Height',
                focus: 'Earn genuine admiration for the lead at their best while placing their flaw clearly in view.'
            },
            {
                actNumber: 2,
                title: 'Turn',
                focus: 'Tempt the flaw with an irresistible opening and cross an act that cannot be undone.'
            },
            {
                actNumber: 3,
                title: 'Fall',
                focus: 'Watch every repair tighten the noose until painful recognition and full catastrophe arrive.'
            }
        ],
        sequenceGuides: [
            {
                title: 'Standing',
                purpose: 'Show the lead’s genuine stature, virtues, and earned respect—alongside the blind spot inside them.',
                craftMove: 'Make the flaw look like the shadow side of their greatest strength.',
                watchOut: 'Avoid making the lead unlikable early; the tragedy only hurts if we root for them.'
            },
            {
                title: 'Temptation',
                purpose: 'Present an opportunity, slight, or crisis tailored precisely to the lead’s flaw.',
                craftMove: 'Make the temptation feel justified, even noble, from the lead’s own vantage.',
                watchOut: 'Keep external pressure real so the choice feels human rather than stupid.'
            },
            {
                title: 'The Choice',
                purpose: 'Have the lead accept the bargain or take the first compromised step.',
                craftMove: 'Show the immediate relief or gain that convinces them they stayed in control.',
                watchOut: 'Seed a quiet warning from someone close that the lead brushes aside.'
            },
            {
                title: 'Point of No Return',
                purpose: 'Commit an irreversible act that permanently binds the lead to the consequences.',
                craftMove: 'Pivot the midpoint on a line crossed in the name of protecting what they built.',
                watchOut: 'Ensure the act cannot be walked back by apology or luck.'
            },
            {
                title: 'Unravelling',
                purpose: 'Show every clever cover-up or desperate fix widening the damage and alienating allies.',
                craftMove: 'Chain each consequence directly from the lead’s refusal to confess or yield.',
                watchOut: 'Avoid outside accidents; keep the noose self-woven.'
            },
            {
                title: 'Recognition',
                purpose: 'Force the lead to see, too late, exactly what their own choices have destroyed.',
                craftMove: 'Deliver clarity through a devastating human mirror rather than a speech.',
                watchOut: 'Do not offer an unearned last-second rescue.'
            },
            {
                title: 'Catastrophe',
                purpose: 'Pay the full cost in clear view, honoring the gravity of what was lost.',
                craftMove: 'Close with sober restraint and an echo of the standing they once held.',
                watchOut: 'Let the tragedy stand honestly without softening or moralizing.'
            }
        ]
    },
    short_story: {
        formRhythm:
            'Lean, compressed storytelling that enters late under immediate pressure, pivots on one sharp irreversible change, and leaves a lingering final image.',
        actGuides: [
            {
                actNumber: 1,
                title: 'Open',
                focus: 'Enter mid-pressure with a specific character, concrete want, and immediate obstacle.'
            },
            {
                actNumber: 2,
                title: 'Turn',
                focus: 'Deliver one decisive shift that alters the situation permanently.'
            },
            {
                actNumber: 3,
                title: 'Close',
                focus: 'Show what the turn leaves behind in a resonant closing image.'
            }
        ],
        sequenceGuides: [
            {
                title: 'Hook',
                purpose: 'Place a distinct character inside an immediate, tangible moment of pressure.',
                craftMove: 'Ground place, voice, and tension in the opening action with zero throat-clearing.',
                watchOut: 'Skip wide world history; imply the larger life through present details.'
            },
            {
                title: 'Pressure',
                purpose: 'Clarify what the character wants right now and press it against the obstacle in their way.',
                craftMove: 'Use one sharp interaction or physical task to expose the real stakes.',
                watchOut: 'Keep the cast tight and focused on one central tension.'
            },
            {
                title: 'Turn',
                purpose: 'Execute the single decisive shift—discovery, choice, or quiet refusal—that cannot be undone.',
                craftMove: 'Make the turn land through concrete behavior or subtext rather than explanation.',
                watchOut: 'Avoid piling on multiple late twists; trust one sharp pivot.'
            },
            {
                title: 'Consequence',
                purpose: 'Show the immediate emotional and practical fallout of the turn on the characters present.',
                craftMove: 'Let small altered gestures reveal the new balance between them.',
                watchOut: 'Keep the momentum moving toward the exit rather than explaining what just happened.'
            },
            {
                title: 'Last Image',
                purpose: 'End on a concrete image or line that keeps resonating after the final page.',
                craftMove: 'Echo an opening detail in a subtly changed light and stop cleanly.',
                watchOut: 'Resist summarizing the theme.'
            }
        ]
    },
    serial_episode: {
        formRhythm:
            'Episodic momentum with a double duty: open cold, solve or settle this instalment’s own problem at a real price, advance the longer serial thread one step, and end on a forward pull.',
        actGuides: [
            {
                actNumber: 1,
                title: 'Open',
                focus: 'Hook immediately with a cold open and define the concrete problem this episode must settle.'
            },
            {
                actNumber: 2,
                title: 'Middle',
                focus: 'Close off the easy fix, move the overarching series thread forward, and settle the episode problem at a cost.'
            },
            {
                actNumber: 3,
                title: 'Close',
                focus: 'Leave an unanswered question or fresh turn that pulls readers straight into the next instalment.'
            }
        ],
        sequenceGuides: [
            {
                title: 'Cold Open',
                purpose: 'Drop straight into motion—danger, discovery, or sharp friction—before any recap.',
                craftMove: 'Orient returning readers through present action while grounding stakes fast.',
                watchOut: 'Never stall the opening with "previously on" summary.'
            },
            {
                title: 'Episode Problem',
                purpose: 'Frame the self-contained objective or crisis this instalment must resolve.',
                craftMove: 'Tie the episode’s immediate stakes to a local setting and clear deadline.',
                watchOut: 'Keep the scope tight enough to resolve satisfyingly within one episode.'
            },
            {
                title: 'Complication',
                purpose: 'Close off the easy workaround and force a harder, riskier approach.',
                craftMove: 'Escalate friction between allies or local pressures.',
                watchOut: 'Avoid filler detours; every turn should press the episode problem.'
            },
            {
                title: 'Series Thread',
                purpose: 'Advance the longer multi-episode mystery or campaign by one meaningful, irreversible step.',
                craftMove: 'Interlock the long-arc clue or shift directly with the episode’s obstacle.',
                watchOut: 'Move the series thread forward without resolving the whole season prematurely.'
            },
            {
                title: 'Turn',
                purpose: 'Settle the episode’s own problem through decisive action—at a clear lingering price.',
                craftMove: 'Deliver genuine closure on the instalment’s question while leaving residue.',
                watchOut: 'Avoid ending an episode with nothing resolved at all.'
            },
            {
                title: 'Hook',
                purpose: 'Land a sharp reversal, arrival, or unanswered question that compels the next episode.',
                craftMove: 'Spring the hook out of the price paid in Turn.',
                watchOut: 'Make the cliffhanger earned from character choice rather than a random interruption.'
            }
        ]
    }
};
