/**
 * @module config/storyFormBankClassic
 * The Classic-group forms of the story form bank, led by the default form.
 */
import type { StoryForm } from '@/types';
import { DEFAULT_STORY_FORM } from './storyForms';
import { form } from './storyFormBuilder';

export const CLASSIC_STORY_FORMS: StoryForm[] = [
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
                'Crossing',
                'The character leaves what they know and learns to live in a new arena.',
                [
                    ['The Unfamiliar', 'They enter a situation they do not know.', 'lock_in'],
                    ['Adaptation', 'They learn to operate in it.']
                ]
            ],
            [
                'Reckoning',
                'The want is met and its real consequence arrives.',
                [
                    ['The Find', 'They get what they wanted.', 'midpoint'],
                    ['The Price', 'They pay the real price of getting it.', 'low_point']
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
                'The new world delivers on the premise, turns at the midpoint and tests everything the lead relies on.',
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
        'Establishes a taut, lived-in baseline, then climbs through one crisis after another. Good for fast pace with a grounded opening.',
        [
            [
                'Baseline & Crises',
                'A taut baseline followed by one crisis after another, each caused by the last.',
                [
                    [
                        'Before the Fall',
                        'The fragile equilibrium, key relationships, and immediate pressure already humming before the first crisis erupts.',
                        'status_quo'
                    ],
                    ['Opening Crisis', 'The problem erupts out of the opening baseline.', 'inciting'],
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
                'Sequence 1 establishes a taut, lived-in equilibrium charged with immediate local friction so the Opening Crisis erupts naturally out of it; from Sequence 2 onward, each fix triggers a sharper crisis.'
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
