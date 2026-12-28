/**
 * @module config/storyFormBankGenre
 * The Genre-group forms and the Short Forms of the story form bank.
 */
import type { StoryForm } from '@/types';
import { form } from './storyFormBuilder';

/** The form meant to be reshaped by hand. The model is never offered it. */
export const BLANK_STORY_FORM_ID = 'blank_board';

export const GENRE_STORY_FORMS: StoryForm[] = [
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
                'The investigator’s normal world, the crime that disrupts it, and the first facts.',
                [
                    [
                        'The Investigator',
                        'Who will take the case: their ordinary world, relationships, methods, and baseline before the central crime disrupts it.',
                        'status_quo'
                    ],
                    ['The Crime', 'What happened, seen incompletely, pulling the investigator in.', 'inciting'],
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
                'A grounded baseline with a rising shadow, a lead dragged into danger, and a deadline.',
                [
                    [
                        'The Threat',
                        'The lead’s ordinary life, competence, and relationships—with the first shadow of the danger closing in before they are dragged into it.',
                        'status_quo'
                    ],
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

export const SHORT_FORM_STORY_FORMS: StoryForm[] = [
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
        'Three plain beats to build your own shape from. Name, add and remove beats on the Board.',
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
