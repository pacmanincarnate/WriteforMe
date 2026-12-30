/**
 * @module domain/audio/voicePerson
 * Who a cast member is, as far as a voice goes: man or woman, how old, and how they talk. It is read
 * from what the story says about them. What it does not say stays open, so nobody is given an age or
 * a manner by chance and then sounds as if the story had said so.
 */

import {
    FEMALE_NOUN,
    FEMALE_TITLE,
    MALE_NOUN,
    MALE_TITLE,
    MANNERS,
    MEN_BY_NAME,
    OLD,
    SETTLED,
    SMALL_CHILD,
    TEENAGER,
    WOMAN_BY_ENDING,
    WOMEN_BY_NAME,
    YOUNG_ADULT,
    type Manner
} from './voicePersonWords';
import { isLegacyBoilerplateVoiceProfile } from './voiceProfileValidation';
import type { VoiceCastMember } from './voiceProfileTypes';

export type VoiceGender = 'male' | 'female' | 'neutral';
export type AgeCategory = 'child' | 'teenager' | 'young adult' | 'middle-aged' | 'elderly';

export interface VoiceAge {
    category: AgeCategory;
    /** "mid-thirties", "nine years old". Empty when the story tells only the category. */
    detail: string;
}

const text = (value: unknown): string => (typeof value === 'string' ? value : value ? String(value) : '');

/** "A middle-aged male voice, ..." is how `synthesizeVoiceDesignProfile` opens. */
export const isWrittenByTheApp = (voice: string): boolean =>
    /^\s*An?\s+(?:child|teenager|young adult|middle-aged|elderly)\s+(?:male|female|neutral)\s+voice\b/i.test(
        voice
    ) || isLegacyBoilerplateVoiceProfile(voice);

/**
 * What a sheet or the author wrote about how they sound. A voice the app wrote is left out, or the
 * guesses of an earlier one would be read as facts by the next.
 */
export function writtenVoice(person: VoiceCastMember | null | undefined): string {
    const voice = text(person?.vocal_cadence);
    return isWrittenByTheApp(voice) ? '' : voice;
}

const summaryOf = (person: VoiceCastMember | null | undefined) => text(person?.summary);

/** The labelled lines of a character sheet, such as "Age: 20". */
const labelledLines = (person: VoiceCastMember | null | undefined) =>
    [person?.appearance, person?.details?.sheet, person?.details?.deep_profile].map(text).join('\n');

/** What an interview tells between the spoken parts. The person speaks of others, the rest is about them. */
function interviewNarration(person: VoiceCastMember | null | undefined): string {
    return text(person?.details?.deep_profile)
        .slice(0, 6000)
        .split(/\n+/)
        .map((paragraph) => paragraph.replace(/["“][^"“”]*(?:["”]|$)/g, ' '))
        .join('\n');
}

const sentencesOf = (passage: string): string[] =>
    (passage.match(/(?:\b(?:Mrs?|Ms|Dr|St|Capt|Prof)\.|[^.!?\n•])+/gi) || []).map((part) =>
        part.replace(/^[\s-]+/, '')
    );

/**
 * The words a passage opens with to say who somebody is: "Ned's brother, about twenty-seven" gives
 * "brother". Whoever stands before the 's is somebody else, and so is the one who acts in "Her
 * husband left her".
 */
function whoTheyAre(passage: string): string {
    const [, noun = '', after = ''] =
        (sentencesOf(passage)[0] || '').match(
            /^(.*?)(?=([,;:(]|\b(?:who|whose|whom|with|that|and|of|to|for|from|in|on|at|by|is|was)\b|$))/i
        ) || [];
    const owner = noun.match(/^(?:his|her|their)\s+|^.*['’]s\s+/i);
    if (!owner) return noun.trim();
    return /^(?:who|whose|and|[^\w]|$)/i.test(after) ? noun.slice(owner[0].length).trim() : '';
}

/** A name is a description only where it starts like one: "Man in the muffler", not "Stephen King". */
const describedInName = (name: string): string =>
    /^(?:the|an?|old|young|little|first|second|third)\s/i.test(name)
        ? whoTheyAre(name)
        : name.split(/\s+/)[0];

/** "Ned is a lamplighter", "She is forty-one": what a passage says they are now, from the "is" on. */
function statementsAbout(passage: string, name: string): string[] {
    const subject = ['he', 'she', 'they', ...name.split(/\s+/).filter((part) => /^\p{L}{2,}$/u.test(part))];
    const opening = new RegExp(`^(?:${subject.join('|')})\\s+(?=(?:is|are|turns)\\s)`, 'i');
    return sentencesOf(passage)
        .filter((sentence) => opening.test(sentence))
        .map((sentence) => sentence.replace(opening, ''));
}

const wholeWords = (alternatives: string) =>
    new RegExp(`(?<![\\w-])(?:${alternatives})(?![\\w-])(?!['’]s)`, 'i');
const count = (passage: string, pattern: RegExp) => (passage.match(pattern) || []).length;

/** Above 0 for a woman, below 0 for a man. Whoever opens the sentences is who the passage is about. */
function pronounBalance(passage: string): number {
    const opening = (pronoun: string) =>
        count(passage, new RegExp(`(?:^|[.!?;:•\\n-]\\s*)(?:${pronoun})\\b`, 'gim'));
    return (
        count(passage, /\b(?:she|her|hers|herself)\b/gi) +
        3 * opening('she|her') -
        count(passage, /\b(?:he|him|his|himself)\b/gi) -
        3 * opening('he|his')
    );
}

function genderByName(name: string): VoiceGender | null {
    const first = name
        .replace(
            /^(?:the|old|young|little|big|dr\.?|doctor|capt\.?|captain|prof\.?|professor|det\.?|detective)\s+/i,
            ''
        )
        .split(/[\s-]+/)[0]
        .toLowerCase();
    if (!first || MEN_BY_NAME.has(first)) return null;
    return WOMEN_BY_NAME.has(first) || WOMAN_BY_ENDING.test(first) ? 'female' : null;
}

export function voiceGender(person: VoiceCastMember | null | undefined, name: string): VoiceGender {
    const stated =
        text(person?.gender) ||
        (labelledLines(person).match(/^\s*(?:gender|sex)\s*:\s*([a-z-]+)/im) || [])[1] ||
        '';
    const description = [
        summaryOf(person),
        person?.role,
        person?.core_flaw,
        person?.core_desire,
        person?.way_of_living,
        person?.appearance
    ]
        .map(text)
        .join('\n');
    const neutral = /\b(?:neutral|non-?binary|androgynous|agender|genderless|they\/them)\b/i;
    if (neutral.test(stated) || neutral.test(description) || neutral.test(writtenVoice(person))) {
        return 'neutral';
    }
    if (/\b(?:female|woman|girl|f)\b/i.test(stated)) return 'female';
    if (/\b(?:male|man|boy|m)\b/i.test(stated)) return 'male';

    if (new RegExp(`^(?:old\\s+|young\\s+)?(?:${FEMALE_TITLE})\\b\\.?`, 'i').test(name)) return 'female';
    if (new RegExp(`^(?:old\\s+|young\\s+)?(?:${MALE_TITLE})\\b\\.?`, 'i').test(name)) return 'male';
    const isWoman = wholeWords(FEMALE_NOUN);
    const isMan = wholeWords(MALE_NOUN);
    for (const noun of [
        writtenVoice(person),
        describedInName(name).replace(/^(?:the|an?|old|young|little)\s+/i, ''),
        whoTheyAre(summaryOf(person)),
        whoTheyAre(text(person?.role))
    ]) {
        if (/\bfemale\b/i.test(noun) || isWoman.test(noun)) return 'female';
        if (/\bmale\b/i.test(noun) || isMan.test(noun)) return 'male';
    }

    const happenings = [person?.details?.history, person?.details?.story_events].map(text).join('\n');
    for (const passage of [description, happenings, interviewNarration(person)]) {
        const balance = pronounBalance(passage);
        if (balance !== 0) return balance > 0 ? 'female' : 'male';
    }
    if (/\b(?:synthetic|ai\s+construct|android|droid|robot|artificial\s+intelligence)\b/i.test(description)) {
        return 'neutral';
    }
    return genderByName(name) || 'male';
}

const UNITS = 'one|two|three|four|five|six|seven|eight|nine'.split('|');
const TEENS = 'ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen'.split('|');
const TENS = 'twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety'.split('|');
const DECADES = 'twenties|thirties|forties|fifties|sixties|seventies|eighties|nineties'.split('|');
const NUMBER = `(?:\\d{1,3}|(?:${TENS.join('|')})(?:[- ](?:${UNITS.join('|')}))?|${TEENS.join('|')}|${UNITS.slice(3).join('|')})`;
const ABOUT = '(?:(?:about|around|some|nearly|almost|barely|just|perhaps|maybe|roughly|only|still|now)\\s+)*';
/** What can follow an age. "Of thirty-four, steady" is one; "of thirty battles" is not. */
const AGE_ENDS = '(?=\\s*(?:[,.;:)\\n]|$|(?:and|but|who|whose|with|or\\s+so|now)\\b))';

function toNumber(written: string): number {
    if (/^\d/.test(written)) return parseInt(written, 10);
    const [tens, unit] = written.toLowerCase().split(/[- ]/);
    if (TENS.includes(tens)) return (TENS.indexOf(tens) + 2) * 10 + (unit ? UNITS.indexOf(unit) + 1 : 0);
    return TEENS.includes(tens) ? TEENS.indexOf(tens) + 10 : UNITS.indexOf(tens) + 1;
}

const categoryOf = (years: number): AgeCategory =>
    years <= 12
        ? 'child'
        : years <= 18
          ? 'teenager'
          : years <= 35
            ? 'young adult'
            : years <= 60
              ? 'middle-aged'
              : 'elderly';

/** A voice tells "mid-thirties", not 34. Only a growing one changes from year to year. */
function ageOf(years: number): VoiceAge | null {
    if (years < 3 || years > 110) return null;
    if (years <= 18) return { category: categoryOf(years), detail: `${years} years old` };
    if (years === 19) return { category: 'young adult', detail: 'about nineteen' };
    if (years >= 100) return { category: 'elderly', detail: 'very old' };
    const part = years % 10 <= 3 ? 'early' : years % 10 <= 6 ? 'mid' : 'late';
    return {
        category: categoryOf(years),
        detail: `${part}${part === 'mid' ? '-' : ' '}${DECADES[Math.floor(years / 10) - 2]}`
    };
}

function ageOfDecade(part: string, decade: string): VoiceAge {
    const tens = /^\d/.test(decade) ? parseInt(decade, 10) / 10 : DECADES.indexOf(decade.toLowerCase()) + 2;
    const within = { early: 2, mid: 5, middle: 5, late: 8 }[part.toLowerCase()] ?? 5;
    return ageOf(tens * 10 + within) as VoiceAge;
}

/** "Mother of three", "youngest of five": the number counts others. */
const COUNTED =
    /^(?:youngest|eldest|oldest|middle|first|last|best|worst|any|none|mother|father|parent|guardian|crew|band|group|team|gang|leader|head|captain|staff|company|party|fleet|army|class|family|household|council|village|regiment|one|out|number|house|age)$/i;

const DECADE = `(?:(early|mid|middle|late)[- ](?:to[- ]late[- ])?)?(${DECADES.join('|')}|[2-9]0['’]?s)\\b(?!,?\\s+(?:he|she|they)\\b)`;

/**
 * An age in a clause about them. What comes after "with" or "who" can be somebody else's: "a widow
 * with a daughter of twelve".
 */
function ageIn(clause: string): VoiceAge | null {
    const own = clause
        .split(/\b(?:with|who|whose|whom|that|and\s+(?:his|her|their))\b/i)[0]
        .replace(/\b(?:to|for|from)\b[^,;]*/gi, '');
    const decade = own.match(
        new RegExp(`(?:\\b(?:his|her|their)\\s+|(?<!\\bthe\\s)\\b(?=early|mid|late))${DECADE}`, 'i')
    );
    if (decade) return ageOfDecade(decade[1] || '', decade[2]);

    const old = own.match(
        new RegExp(`\\b(${NUMBER})(?:[- ]years?[- ]old\\b|\\s+years\\s+of\\s+age\\b)`, 'i')
    );
    // "The keeper of an eleven-year-old secret" is not eleven. "Ned's eight-year-old nephew" is eight.
    if (old && !/\b(?:of|has|had|keeps|his|her|their)(?:\s+an?)?\s+$/i.test(own.slice(0, old.index))) {
        return ageOf(toNumber(old[1]));
    }
    const ofAge = own.match(new RegExp(`\\b([\\w-]+)\\s+of\\s+${ABOUT}(${NUMBER})${AGE_ENDS}`, 'i'));
    const stated =
        own.match(new RegExp(`\\b(?:aged|is|turns)\\s+${ABOUT}(${NUMBER})${AGE_ENDS}`, 'i')) ||
        own.match(new RegExp(`(?:^|[,;(])\\s*${ABOUT}(${NUMBER})${AGE_ENDS}`, 'i')) ||
        (ofAge && !COUNTED.test(ofAge[1]) ? [ofAge[0], ofAge[2]] : null);
    return stated ? ageOf(toNumber(stated[1])) : null;
}

export function voiceAge(person: VoiceCastMember | null | undefined, name: string): VoiceAge | null {
    const labelled = (labelledLines(person).match(/^\s*age\s*:\s*(.+)$/im) || [])[1] || '';
    for (const stated of [text(person?.age), labelled]) {
        const plain = stated.match(new RegExp(`\\b(?!${DECADE})(${NUMBER})\\b`, 'i'));
        const decade = stated.match(new RegExp(`\\b${DECADE}`, 'i'));
        const age = decade ? ageOfDecade(decade[1] || '', decade[2]) : plain && ageOf(toNumber(plain[3]));
        if (age) return age;
    }

    const present = statementsAbout(text(person?.details?.history), name);
    const role = text(person?.role);
    const written = writtenVoice(person);
    const clauses = [
        ...sentencesOf(written),
        ...[summaryOf(person), text(person?.appearance), role].flatMap((passage) => [
            ...sentencesOf(passage).slice(0, 1),
            ...statementsAbout(passage, name)
        ]),
        ...present
    ];
    for (const clause of clauses) {
        const age = ageIn(clause);
        if (age) return age;
    }
    const inTheirWords = text(person?.details?.deep_profile).match(
        new RegExp(`\\bI(?:['’]m|\\s+am)\\s+${ABOUT}(${NUMBER})${AGE_ENDS}`, 'i')
    );
    const told = inTheirWords ? toNumber(inTheirWords[1]) : 0;
    if (told > 12) return ageOf(told);

    // No number anywhere: who they are said to be tells the rest. An only child can be ninety.
    const who = [
        describedInName(name),
        role,
        text(person?.archetype),
        whoTheyAre(summaryOf(person)),
        ...present.map((statement) => statement.split(/\b(?:who|whose|that|of|with|to|and)\b/i)[0].trim())
    ]
        .join('\n')
        .replace(
            /\b(?:only|eldest|oldest|youngest|middle|first|second|third|his|her|their|my|own)\s+child\b/gi,
            ' '
        );
    const is = (pattern: RegExp) => pattern.test(who) || pattern.test(written);
    if (is(OLD)) return { category: 'elderly', detail: '' };
    if (is(SMALL_CHILD)) return { category: 'child', detail: '' };
    if (is(TEENAGER)) return { category: 'teenager', detail: '' };
    if (is(YOUNG_ADULT)) return { category: 'young adult', detail: 'mid-twenties' };
    if (is(SETTLED)) return { category: 'middle-aged', detail: '' };
    return null;
}

const NOT =
    /\b(?:not|never|no|nor|hardly|isn['’]t|doesn['’]t|cannot|can['’]t|without|less|anything\s+but|far\s+from)\s+(?:\w+\s+){0,2}$/i;
const PEOPLE = `men|women|people|parents|folk|neighbou?rs|crowds?|clients|customers|patients|children|others|landlord|boss|master|employer|partner|${MALE_NOUN}|${FEMALE_NOUN}`;
const IS_ABOUT_OTHERS = new RegExp(`^\\s+(?:${PEOPLE})\\b`, 'i');
/** The word before "a ruthless developer". After these, the ruthless one is the person themselves. */
const LEADS_BACK_TO_THEM =
    /^(?:is|was|are|be|being|been|remains|became|becomes|as|than|like|with|has|had|have|having|hides|behind|beneath|under|and|but|or|yet)$/i;

/** "Who fights a ruthless developer", "her cruel father": the word describes somebody else. */
function describesAnother(before: string, after: string): boolean {
    const thing = before.match(/(?:([\w'’]+)\s+)?\b(a|an|the|his|her|their|some|two)\s+(?:[\w-]+\s+)?$/i);
    if (!thing)
        return /^\s+(?:men|women|people|parents|folk|neighbou?rs|crowds?|clients|customers|others)\b/i.test(
            after
        );
    if (/^(?:his|her|their)$/i.test(thing[2])) return IS_ABOUT_OTHERS.test(after);
    return Boolean(thing[1]) && !LEADS_BACK_TO_THEM.test(thing[1]);
}

/**
 * How they talk, the plainest trait first. Only what the story says about their character counts:
 * their wishes change from scene to scene, and their history is full of other people.
 */
export function voiceManners(person: VoiceCastMember | null | undefined): Manner[] {
    const passages: Array<[string, number]> = [
        [writtenVoice(person), 4],
        [summaryOf(person), 3],
        [text(person?.role), 3],
        [text(person?.archetype), 3],
        [text(person?.core_flaw), 2],
        [text(person?.way_of_living), 1],
        [text(person?.shared_outlook), 1]
    ];
    const found = MANNERS.map((manner) => {
        let weight = 0;
        for (const [passage, worth] of passages) {
            for (const hit of passage.matchAll(manner.words)) {
                const before = passage.slice(0, hit.index);
                const after = passage.slice(hit.index + hit[0].length);
                if (!NOT.test(before) && !describesAnother(before, after)) weight += worth;
            }
        }
        return { manner, weight };
    }).filter((entry) => entry.weight > 0);
    const [first, ...rest] = found.sort((a, b) => b.weight - a.weight).map((entry) => entry.manner);
    if (!first) return [];
    // "Reserved and playful" cannot be spoken: the second one goes with the pace of the first.
    const second = rest.find((manner) => manner.tempo === first.tempo || manner.tempo === 'even');
    return second ? [first, second] : [first];
}
