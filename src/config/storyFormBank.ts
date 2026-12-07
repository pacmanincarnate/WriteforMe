/**
 * The bank of story forms a new story can start from. Each entry is a whole form: acts, the
 * beats in them (one beat is one sequence), and the role a beat plays for the code that needs
 * to find the inciting turn, the midpoint, the lowest point or the climax.
 * To add a form, add an entry here; nothing else needs to change. See `docs/STORY_FORMS.md`.
 */
import type { FormSequenceRole, StoryForm } from '@/types';
import { DEFAULT_STORY_FORM } from './storyForms';

export type StoryFormGroup = 'Classic' | 'Genre' | 'Short Forms';

export interface StoryFormBankEntry {
    group: StoryFormGroup;
    form: StoryForm;
}

/** A beat: its name, one line on what it does, and its role if it has one. */
type Beat = [title: string, guidance: string, role?: FormSequenceRole];
/** An act: its name, what it must do, and its beats. */
type Act = [title: string, fn: string, beats: Beat[]];

function form(
    id: string,
    name: string,
    description: string,
    acts: Act[],
    extras: Pick<StoryForm, 'planner_note' | 'craft'> = {}
): StoryForm {
    const total = acts.reduce((sum, act) => sum + act[2].length, 0);
    let number = 0;
    return {
        id,
        name,
        version: 1,
        chosen_by: 'writer',
        description,
        ...extras,
        acts: acts.map(([title, fn, beats], actIdx) => ({
            number: actIdx + 1,
            title,
            function: fn,
            sequences: beats.map(([beatTitle, guidance, role]) => {
                number += 1;
                return {
                    number,
                    title: beatTitle,
                    function: beatTitle,
                    guidance,
                    ...(role ? { role } : {}),
                    weight: 1 / total
                };
            })
        }))
    };
}

const CLASSIC: StoryForm[] = [
    DEFAULT_STORY_FORM,
    form(
        'three_act',
        'Three-Act Structure',
        'Setup, confrontation and resolution, with a turn at the end of each act.',
        [
            [
                'Setup',
                'Show the lead and their world, disturb it, and commit them.',
                [
                    [
                        'Opening',
                        'The lead in their normal life, and what is missing from it.',
                        'status_quo'
                    ],
                    [
                        'Inciting Incident',
                        'Something happens that the lead cannot ignore.',
                        'inciting'
                    ],
                    ['First Turn', 'The lead commits and cannot go back.', 'lock_in']
                ]
            ],
            [
                'Confrontation',
                'Attempts meet growing resistance until the old approach fails.',
                [
                    ['Rising Trouble', 'First attempts meet stronger resistance.'],
                    ['Midpoint', 'A win or loss that changes what the story is about.', 'midpoint'],
                    ['Second Turn', 'The worst setback. The old approach is finished.', 'low_point']
                ]
            ],
            [
                'Resolution',
                'The central problem is faced and its cost is shown.',
                [
                    ['Climax', 'The lead faces the central problem directly.', 'climax'],
                    ['Aftermath', 'The new normal, and what it cost.', 'resolution']
                ]
            ]
        ]
    ),
    form(
        'heros_journey',
        'The Hero’s Journey',
        'A lead leaves the world they know, is changed by an ordeal, and comes home with something to give.',
        [
            [
                'Departure',
                'The hero is called out of the world they know and crosses into another.',
                [
                    [
                        'The Ordinary World',
                        'Who the hero is and what their normal life is like.',
                        'status_quo'
                    ],
                    [
                        'The Call to Adventure',
                        'Something forces the hero out of their comfort zone.',
                        'inciting'
                    ],
                    ['Refusal of the Call', 'The hero hesitates. The cost looks too high.'],
                    ['Meeting the Mentor', 'Someone gives the hero what they need to accept.'],
                    [
                        'Crossing the Threshold',
                        'The first step into the unfamiliar world.',
                        'lock_in'
                    ]
                ]
            ],
            [
                'Initiation',
                'The hero is tested, faces the central ordeal and takes what they came for.',
                [
                    ['Tests, Allies, Enemies', 'The hero learns the rules and who can be trusted.'],
                    ['Approaching the Inner Cave', 'Preparation for the heart of the journey.'],
                    ['The Ordeal', 'The central life-or-death challenge.', 'midpoint'],
                    ['The Reward', 'The hero survives and takes what they came for.']
                ]
            ],
            [
                'Return',
                'The hero carries the change home and proves it.',
                [
                    ['The Road Back', 'The hero is pulled back toward the ordinary world.'],
                    ['Atonement', 'A last test proves the change is real.', 'climax'],
                    [
                        'Return with the Elixir',
                        'The hero comes home with something that heals.',
                        'resolution'
                    ]
                ]
            ]
        ]
    ),
    form(
        'story_circle',
        'Story Circle',
        'Eight steps out and back. Good for character-led stories and for episodes that each close a loop.',
        [
            [
                'Order',
                'A settled character and the want that unsettles them.',
                [
                    ['Comfort', 'A character is in a zone of comfort.', 'status_quo'],
                    ['Desire', 'They want something.', 'inciting']
                ]
            ],
            [
                'Descent',
                'The character leaves what they know and learns to live in it.',
                [
                    ['The Unfamiliar', 'They enter a situation they do not know.', 'lock_in'],
                    ['Adaptation', 'They learn to operate in it.']
                ]
            ],
            [
                'Chaos',
                'The want is met and the bill arrives.',
                [
                    ['The Find', 'They get what they wanted.', 'midpoint'],
                    ['The Price', 'They pay heavily for it.', 'low_point']
                ]
            ],
            [
                'Return',
                'The character comes back to the start as someone else.',
                [
                    ['The Way Back', 'They return to where they started.', 'climax'],
                    ['Changed', 'They are not who they were.', 'resolution']
                ]
            ]
        ]
    ),
    form(
        'seven_point',
        'Seven-Point Structure',
        'Seven fixed points planned from the ending backwards. Good when you know where the story lands.',
        [
            [
                'Beginning',
                'The lead at their starting state, then set in motion.',
                [
                    ['Hook', 'The lead at the opposite of where they will end.', 'status_quo'],
                    [
                        'First Plot Turn',
                        'The world changes and the story starts moving.',
                        'inciting'
                    ]
                ]
            ],
            [
                'Middle',
                'Pressure turns the lead from reacting to acting, then breaks the plan.',
                [
                    ['First Pinch', 'Pressure from the opposition forces action.'],
                    ['Midpoint', 'The lead stops reacting and starts acting.', 'midpoint'],
                    ['Second Pinch', 'The plan fails. Everything seems lost.', 'low_point']
                ]
            ],
            [
                'End',
                'The last piece is found and the promise of the story is kept.',
                [
                    ['Second Plot Turn', 'The lead gains the last piece they need.', 'climax'],
                    ['Resolution', 'The lead does what the story promised.', 'resolution']
                ]
            ]
        ]
    ),
    form(
        'beat_sheet',
        'Screenplay Beat Sheet',
        'Fifteen tightly paced beats in the manner of a studio film. Good for plot-forward commercial fiction.',
        [
            [
                'Act 1',
                'The lead before the change, the event that upends them, and their hesitation.',
                [
                    ['Opening Image', 'A snapshot of the lead before the change.', 'status_quo'],
                    ['Theme', 'Someone states what the story is really about.'],
                    ['Setup', 'The lead’s world, people and unsolved problem.'],
                    ['Catalyst', 'The event that upends everything.', 'inciting'],
                    ['Debate', 'The lead weighs whether to act.']
                ]
            ],
            [
                'Act 2',
                'The new world delivers on the premise, turns at the midpoint and takes everything away.',
                [
                    ['Crossing Over', 'The lead chooses the new world.', 'lock_in'],
                    ['B Story', 'A second relationship that carries the theme.'],
                    ['Promise of the Premise', 'The story delivers what its idea promised.'],
                    ['Midpoint', 'A false win or false loss. Stakes rise.', 'midpoint'],
                    ['Pressure Mounts', 'The opposition regroups and closes in.'],
                    ['All Is Lost', 'The lowest point. Something is gone for good.', 'low_point'],
                    ['Dark Night', 'The lead sits with the loss and finds the truth.']
                ]
            ],
            [
                'Act 3',
                'Both stories come together and the lead acts on what they learned.',
                [
                    ['The Plan', 'The lead brings both stories together into a way forward.'],
                    ['Finale', 'The lead acts on what they learned.', 'climax'],
                    ['Closing Image', 'A mirror of the opening, changed.', 'resolution']
                ]
            ]
        ]
    ),
    form(
        'freytag',
        'Freytag’s Pyramid',
        'Five parts that rise to a central climax and fall away from it. Good for drama and tragedy.',
        [
            [
                'Rise',
                'Complications build from the opening tension toward a peak.',
                [
                    ['Exposition', 'People, place and the tension already present.', 'status_quo'],
                    ['Rising Action', 'Complications build toward a peak.', 'inciting']
                ]
            ],
            [
                'Peak',
                'Fortunes reverse.',
                [['Climax', 'The turning point. Fortunes reverse.', 'midpoint']]
            ],
            [
                'Fall',
                'The reversal plays out to its end.',
                [
                    ['Falling Action', 'Consequences play out.', 'low_point'],
                    ['Denouement', 'What remains once the knots are untied.', 'resolution']
                ]
            ]
        ],
        {
            planner_note:
                'The climax of this form is its centre, not its end. Everything after it is consequence: no second, larger climax in the last sequence.'
        }
    ),
    form(
        'fichtean',
        'Fichtean Curve',
        'Starts in trouble and climbs through one crisis after another. Good for pace with little setup.',
        [
            [
                'Crises',
                'One crisis after another, each caused by the last.',
                [
                    ['Opening Crisis', 'Begin with a problem already under way.', 'inciting'],
                    ['Second Crisis', 'The fix causes a worse problem.'],
                    ['Third Crisis', 'Backstory surfaces under pressure.', 'midpoint'],
                    ['Fourth Crisis', 'The last option narrows to one.', 'low_point']
                ]
            ],
            [
                'Climax',
                'Every debt comes due.',
                [['Climax', 'Every crisis comes due at once.', 'climax']]
            ],
            [
                'Fall',
                'A short settling.',
                [['Falling Action', 'A short settling into the new state.', 'resolution']]
            ]
        ],
        {
            planner_note:
                'This form has no setup stretch. The first sequence opens inside a problem already under way; who people are and how the world works is shown while they deal with it.'
        }
    ),
    form(
        'kishotenketsu',
        'Kishōtenketsu',
        'Four parts built on a surprising turn, not on conflict. Good for quiet and slice-of-life stories.',
        [
            [
                'Ki',
                'Introduce.',
                [['Introduction', 'People and place, with no problem required.', 'status_quo']]
            ],
            ['Shō', 'Develop.', [['Development', 'The situation deepens along the same line.']]],
            [
                'Ten',
                'Turn.',
                [['Twist', 'An unexpected element recasts what came before.', 'midpoint']]
            ],
            [
                'Ketsu',
                'Reconcile.',
                [['Conclusion', 'The two halves are reconciled.', 'resolution']]
            ]
        ],
        {
            craft: 'plain',
            planner_note:
                'This form is not built on conflict. Do not invent an antagonist, a ticking clock or rising stakes to drive it. The third part brings in something unexpected and seemingly unrelated, and the fourth shows how it and the first two parts belong together. Interest comes from contrast and recognition, not from struggle.'
        }
    )
];

const GENRE: StoryForm[] = [
    form(
        'romance',
        'Romance Arc',
        'Two people meet, are kept apart and choose each other, with a second plot applying the pressure.',
        [
            [
                'Meeting',
                'Two separate lives collide and are tied together.',
                [
                    [
                        'Ordinary Lives',
                        'Each lead in their own world, and what it lacks.',
                        'status_quo'
                    ],
                    ['First Encounter', 'A meeting neither forgets.', 'inciting'],
                    ['The Spark', 'A strong reaction one of them cannot explain away.'],
                    ['Bound Together', 'A reason they cannot simply walk away.', 'lock_in']
                ]
            ],
            [
                'Falling',
                'They grow closer while an outside problem pushes on them both.',
                [
                    ['Second Plot', 'An outside problem that involves them both.'],
                    ['Romantic Gesture', 'One of them takes a risk for the other.', 'midpoint'],
                    ['Obstacle', 'The second plot gets in the way of the romance.'],
                    ['Partnership', 'They work the problem together.']
                ]
            ],
            [
                'Choosing',
                'It seems lost, one of them risks everything, and they choose each other.',
                [
                    ['Doubt and Despair', 'One believes it is over.', 'low_point'],
                    ['Grand Declaration', 'One risks everything to say it.', 'climax'],
                    ['Resolution', 'The last obstacle falls.'],
                    ['Ever After', 'Together, for good or for now.', 'resolution']
                ]
            ]
        ]
    ),
    form(
        'mystery',
        'Mystery',
        'A crime, an investigator and a fair trail of clues that ends in a reveal.',
        [
            [
                'The Crime',
                'A crime, the person who takes it on, and the first facts.',
                [
                    ['The Crime', 'What happened, seen incompletely.', 'inciting'],
                    ['The Investigator', 'Who takes the case and why it matters to them.'],
                    ['First Clues', 'The scene, the facts and the first oddity.', 'lock_in']
                ]
            ],
            [
                'The Trail',
                'Suspects, a wrong answer, and the detail that reorders the case.',
                [
                    ['Suspects', 'Everyone with a motive and something to hide.'],
                    ['False Lead', 'A convincing answer that is wrong.'],
                    ['Second Blow', 'A new crime or twist that breaks the theory.', 'midpoint'],
                    ['The Hidden Link', 'The detail that reorders everything.']
                ]
            ],
            [
                'The Answer',
                'The investigator is brought low, then names who, how and why.',
                [
                    [
                        'Low Point',
                        'The investigator is wrong, discredited or in danger.',
                        'low_point'
                    ],
                    ['The Reveal', 'Who, how and why, from clues already shown.', 'climax'],
                    ['Aftermath', 'Justice, or what passes for it.', 'resolution']
                ]
            ]
        ],
        {
            planner_note:
                'Play fair: every fact the reveal rests on is shown to the reader in an earlier sequence, in plain sight.'
        }
    ),
    form(
        'thriller',
        'Thriller',
        'A threat, a deadline and a lead who is out of their depth until the last possible moment.',
        [
            [
                'Threat',
                'A danger, a lead dragged into it, and a deadline.',
                [
                    ['The Threat', 'The danger shown before the lead knows of it.'],
                    ['Pulled In', 'The lead becomes involved against their will.', 'inciting'],
                    ['The Clock', 'A deadline is set.', 'lock_in']
                ]
            ],
            [
                'Pursuit',
                'Every move makes it worse until the lead is alone.',
                [
                    ['First Move', 'The lead acts and it goes wrong.'],
                    ['Reversal', 'The threat is larger or closer than believed.', 'midpoint'],
                    ['Betrayal', 'Someone trusted is not on their side.'],
                    ['Cornered', 'No allies, no time, no plan.', 'low_point']
                ]
            ],
            [
                'Confrontation',
                'The lead meets the threat and the cost is counted.',
                [
                    ['Last Stand', 'The lead meets the threat directly.', 'climax'],
                    ['Aftershock', 'What survived and what did not.', 'resolution']
                ]
            ]
        ]
    ),
    form(
        'tragedy',
        'Tragedy',
        'A lead with real standing is undone by their own flaw. The end is visible long before they see it.',
        [
            [
                'Height',
                'A lead worth admiring, and the opening their flaw cannot resist.',
                [
                    ['Standing', 'The lead at their best, with the flaw in view.', 'status_quo'],
                    ['Temptation', 'An opening that speaks directly to the flaw.', 'inciting']
                ]
            ],
            [
                'Turn',
                'The lead chooses, then does what cannot be undone.',
                [
                    ['The Choice', 'The lead takes it.', 'lock_in'],
                    ['Point of No Return', 'An act that cannot be undone.', 'midpoint']
                ]
            ],
            [
                'Fall',
                'Every fix deepens it until the lead sees, too late.',
                [
                    ['Unravelling', 'Each fix makes it worse.', 'low_point'],
                    ['Recognition', 'The lead finally sees what they did.', 'climax'],
                    ['Catastrophe', 'The cost is paid in full.', 'resolution']
                ]
            ]
        ],
        {
            planner_note:
                'The lead is not rescued and does not win. The ending is the cost of their own choices, paid in full.'
        }
    )
];

/** The form meant to be reshaped by hand. The model is never offered it. */
export const BLANK_STORY_FORM_ID = 'blank_board';

const SHORT_FORMS: StoryForm[] = [
    form('short_story', 'Short Story', 'One situation, one turn. Start late and leave early.', [
        [
            'Open',
            'A person under pressure, and what they want.',
            [
                ['Hook', 'A person in a specific moment of pressure.', 'inciting'],
                ['Pressure', 'What they want and what is in the way.']
            ]
        ],
        [
            'Turn',
            'One change.',
            [['Turn', 'One thing changes and cannot change back.', 'midpoint']]
        ],
        [
            'Close',
            'What the turn leaves behind.',
            [
                ['Consequence', 'What the turn does to them.'],
                ['Last Image', 'An ending that keeps working after the page.', 'resolution']
            ]
        ]
    ]),
    form(
        'serial_episode',
        'Serial Episode',
        'One instalment of a serial: its own problem solved, and a reason to read the next.',
        [
            [
                'Open',
                'Straight in, and the problem this instalment must settle.',
                [
                    ['Cold Open', 'Straight into something happening.', 'inciting'],
                    ['Episode Problem', 'What this instalment has to settle.', 'lock_in']
                ]
            ],
            [
                'Middle',
                'The easy way closes, the long story moves, the problem is settled.',
                [
                    ['Complication', 'The easy way is closed.'],
                    ['Series Thread', 'One step forward on the long story.', 'midpoint'],
                    ['Turn', 'The episode problem is settled, at a price.', 'climax']
                ]
            ],
            [
                'Close',
                'A reason to come back.',
                [['Hook', 'A question or reversal that pulls into the next one.', 'resolution']]
            ]
        ]
    ),
    form(
        BLANK_STORY_FORM_ID,
        'Blank Board',
        'Three plain beats to build your own shape from. Name, add and remove beats on the Story Board.',
        [
            [
                'Beginning',
                'How it starts.',
                [['Beginning', 'Where the story starts and what sets it moving.', 'inciting']]
            ],
            ['Middle', 'What happens.', [['Middle', 'What the story is mostly about.', 'midpoint']]],
            ['End', 'How it comes out.', [['End', 'How it ends and what is left.', 'resolution']]]
        ]
    )
];

/** Every form in the bank, in the order it is offered. The default form is first. */
export const STORY_FORM_BANK: StoryFormBankEntry[] = [
    ...CLASSIC.map((entry) => ({ group: 'Classic' as const, form: entry })),
    ...GENRE.map((entry) => ({ group: 'Genre' as const, form: entry })),
    ...SHORT_FORMS.map((entry) => ({ group: 'Short Forms' as const, form: entry }))
];

/** A bank form by its id, or null. */
export function bankStoryForm(id: string): StoryForm | null {
    return STORY_FORM_BANK.find((entry) => entry.form.id === id)?.form ?? null;
}
