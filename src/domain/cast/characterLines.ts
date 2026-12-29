/**
 * @module domain/cast/characterLines
 * "Characters write their own lines": before a scene is written, each main character in it is
 * asked, as themselves and knowing only what they know, what they want from the moment and what
 * they would say. The writer is then given those lines to use. This module holds the parts that
 * need no model: which scenes and which characters, what each character is told, how an answer
 * is read, and how the lines are shown to the writer.
 */

import { desiresOf } from './desires';

export type CharacterLinesMode = 'off' | 'key' | 'all';

export const CHARACTER_LINES_CHOICES: ReadonlyArray<{ value: CharacterLinesMode; label: string }> = [
    { value: 'off', label: 'Off' },
    { value: 'key', label: 'Sequence endings' },
    { value: 'all', label: 'Every scene' }
];

export function isCharacterLinesMode(value: unknown): value is CharacterLinesMode {
    return CHARACTER_LINES_CHOICES.some((choice) => choice.value === value);
}

export const CHARACTER_LINES_LIMITS = { speakers: 4, lines: 4, lineChars: 280, wantsChars: 300, historyChars: 1600, profileChars: 7000 } as const;

/** Whether this scene is one the setting covers. A key scene is the one that closes its sequence. */
export function wantsCharacterLines(mode: CharacterLinesMode, sceneIdx: number, scenesInSequence: number): boolean {
    if (mode === 'all') return true;
    if (mode !== 'key') return false;
    return scenesInSequence > 0 && sceneIdx >= scenesInSequence - 1;
}

export interface SpeakingCastMember {
    id?: string;
    name?: string;
    role?: string;
    corner_role?: string;
    core_flaw?: string;
    core_desire?: string;
    details?: Record<string, unknown> | null;
    [key: string]: unknown;
}

const CORNER_ORDER = ['MAIN_CHARACTER', 'THE_CHALLENGER', 'THE_COMFORTER', 'THE_WARNING'];
const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/**
 * Who is asked: the corner characters in the scene, the main character first, then others, up to
 * four. A scene with fewer than two named people has no one to talk to, so no one is asked.
 */
export function speakingCast<T extends SpeakingCastMember>(cast: ReadonlyArray<T | null | undefined>): T[] {
    const named = cast.filter((member): member is T => Boolean(member && text(member.name)));
    if (named.length < 2) return [];
    const rank = (member: T): number => {
        const at = CORNER_ORDER.indexOf(text(member.corner_role).toUpperCase());
        return at >= 0 ? at : CORNER_ORDER.length;
    };
    return named
        .map((member, index) => ({ member, index }))
        .sort((a, b) => rank(a.member) - rank(b.member) || a.index - b.index)
        .slice(0, CHARACTER_LINES_LIMITS.speakers)
        .map(({ member }) => member);
}

export interface CharacterBriefScene {
    title?: unknown;
    setting?: unknown;
    environment?: unknown;
    entrance_conditions?: unknown;
    surface_activity?: unknown;
    pov_character?: unknown;
    main_character_heart?: unknown;
    other_character_heart?: unknown;
}

/** What the character knows and feels as the scene opens (`characterKnowledgeAt` in domain/continuity). */
export interface CharacterBriefKnowledge {
    /** Whole lines that say how sure they are: "You suspect this: ...". */
    beliefs: string[];
    /** What has happened to them in the story, oldest first. */
    events: string[];
    /** Unrevealed secrets they know, the story others accept, and who present they keep it from. */
    secrets: ReadonlyArray<{ truth: string; cover: string; keptFrom: string[] }>;
    promises: string[];
    carrying: string[];
    feeling: string;
    worry: string;
    body: string;
    /** How they see each other person present, by name. */
    views: Record<string, string>;
}

export interface CharacterBriefInput {
    member: SpeakingCastMember;
    scene: CharacterBriefScene;
    /** Names of the other people present. */
    others: string[];
    knowledge?: Partial<CharacterBriefKnowledge>;
    /** Optional standing author direction for the story. */
    authorNote?: string;
    /** Optional genre and tone register calibrating emotional expression. */
    storyRegister?: string;
    /** Optional story lock metadata used to resolve lasting vs. immediate desire. */
    story?: { user_edited?: Record<string, boolean | undefined> } | null;
}

/** `value` up to `limit` characters, ending on a whole sentence where there is one. */
function clipToSentence(value: string, limit: number): string {
    if (value.length <= limit) return value;
    const head = value.slice(0, limit);
    const ends = Array.from(head.matchAll(/[.!?…]["”'’)]*(?=\s)/g));
    const last = ends[ends.length - 1];
    return last && last.index > limit / 2 ? head.slice(0, last.index + last[0].length) : `${head.trimEnd()}…`;
}

/** Whether the text names this person by their full name or any part of it. */
function namesPerson(value: string, name: string): boolean {
    const words = new Set(value.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []);
    return (name.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || []).some((part) => words.has(part));
}

/**
 * The scene plan's inner line for this character. It has one for the point of view and one for "the
 * counterpart" without saying who that is, so the second goes only to someone it can only mean.
 */
function innerLine(name: string, scene: CharacterBriefScene, others: string[]): string {
    const pov = text(scene.pov_character).toLowerCase();
    if (pov === name.toLowerCase()) {
        const heart = text(scene.main_character_heart);
        return heart ? `What is on your mind: ${heart}` : '';
    }
    const pressure = text(scene.other_character_heart);
    const rest = others.filter((other) => other.toLowerCase() !== pov);
    const isTheirs = rest.length === 0 || (namesPerson(pressure, name) && !rest.some((other) => namesPerson(pressure, other)));
    return pressure && isTheirs ? `What you are pushing for: ${pressure}` : '';
}

const list = (heading: string, items: ReadonlyArray<string> = []): string =>
    items.length > 0 ? `${heading}\n${items.map((item) => `- ${item}`).join('\n')}` : '';
const block = (tag: string, parts: string[], separator = '\n'): string => {
    const body = parts.filter(Boolean).join(separator);
    return body ? `<${tag}>\n${body}\n</${tag}>` : '';
};

/**
 * What one character is told before they speak: who they are, what they know, how they feel and how
 * they see the others, then the scene around them. It leaves out what the scene is planned to do,
 * how it turns and how it ends, since they cannot know that.
 */
export function characterBrief({ member, scene, others, knowledge = {}, authorNote, storyRegister, story }: CharacterBriefInput): string {
    const name = text(member.name);
    const details = member.details || {};
    const profile = text(details.deep_profile) || text(member.deep_profile);
    const history = text(details.history).replace(/^\s*\[New\]:\s*/gim, '');
    const labelled = (label: string, value: unknown): string => (text(value) ? `${label}: ${text(value)}` : '');
    const views = knowledge.views || {};
    const wants = desiresOf(story, member);
    const lastingDesire = wants.lasting || text(member.core_desire);

    return [
        block('who_you_are', [
            `Name: ${name}`,
            labelled('Role in the story', member.role),
            labelled('Who you are', member.summary),
            labelled('What you want most', lastingDesire),
            labelled('What you are after right now', wants.now),
            labelled('What gets in your way', member.core_flaw),
            history ? `Your life so far:\n${clipToSentence(history, CHARACTER_LINES_LIMITS.historyChars)}` : '',
            profile
                ? `In your own words, before any of this began:\n${clipToSentence(profile, CHARACTER_LINES_LIMITS.profileChars)}`
                : ''
        ]),
        block(
            'what_you_know',
            [
                list('What has happened to you, oldest first:', knowledge.events),
                list('What you believe:', knowledge.beliefs),
                list(
                    'What you are hiding:',
                    knowledge.secrets?.map((secret) =>
                        [
                            secret.truth,
                            secret.cover ? `The story people accept: ${secret.cover}` : '',
                            secret.keptFrom.length > 0 ? `Here, you are keeping it from ${secret.keptFrom.join(' and ')}.` : ''
                        ]
                            .filter(Boolean)
                            .join(' ')
                    )
                ),
                list('What you have promised or owe:', knowledge.promises),
                list('What you have with you:', knowledge.carrying)
            ],
            '\n\n'
        ),
        block('how_you_feel', [
            labelled('Mood', knowledge.feeling),
            labelled('What is bothering you', knowledge.worry),
            labelled('Your body', knowledge.body)
        ]),
        block('how_you_see_them', others.filter((other) => text(views[other])).map((other) => `${other}: ${text(views[other])}`)),
        block('the_moment', [
            labelled('Where', scene.setting || scene.environment),
            labelled('As it begins', scene.entrance_conditions),
            labelled('What people are doing', scene.surface_activity),
            innerLine(name, scene, others),
            others.length > 0 ? `Who is here with you: ${others.join(', ')}` : ''
        ]) || block('the_moment', ['A scene is about to begin.']),
        block('story_register', [text(storyRegister)]),
        block('author_note', [text(authorNote)])
    ]
        .filter(Boolean)
        .join('\n\n');
}

export interface CharacterLines {
    name: string;
    wants: string;
    lines: string[];
}

function tagged(answer: string, tag: string): string[] {
    const found: string[] = [];
    const pattern = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'gi');
    let match = pattern.exec(answer);
    while (match) {
        found.push(match[1]);
        match = pattern.exec(answer);
    }
    return found;
}

/** A line as spoken words only: no speaker tag, stage directions, wrapping quotes or line breaks. */
export function cleanSpokenLine(raw: string, name: string): string {
    let line = String(raw || '')
        .replace(/\*[^*]*\*/g, ' ')
        .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    const tag = `${name}:`.toLowerCase();
    if (name && line.toLowerCase().startsWith(tag)) line = line.slice(tag.length).trim();
    line = line.replace(/^["'“‘]+|["'”’]+$/g, '').trim();
    if (line.length > CHARACTER_LINES_LIMITS.lineChars) {
        line = `${line.slice(0, CHARACTER_LINES_LIMITS.lineChars - 1).trimEnd()}…`;
    }
    return /\p{L}/u.test(line) ? line : '';
}

/** Reads one character's answer. Null when it holds no usable line. */
export function parseCharacterLines(answer: unknown, name: string): CharacterLines | null {
    const source = typeof answer === 'string' ? answer : '';
    const lines: string[] = [];
    for (const raw of tagged(source, 'line')) {
        const line = cleanSpokenLine(raw, name);
        if (line && !lines.some((kept) => kept.toLowerCase() === line.toLowerCase())) lines.push(line);
        if (lines.length >= CHARACTER_LINES_LIMITS.lines) break;
    }
    if (lines.length === 0) return null;
    const wants = (tagged(source, 'wants')[0] || '').replace(/\s+/g, ' ').trim().slice(0, CHARACTER_LINES_LIMITS.wantsChars);
    return { name, wants, lines };
}

const escapeXml = (value: string): string => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The lines as the writer sees them, or '' when no one answered. */
export function characterLinesBlock(entries: ReadonlyArray<CharacterLines>): string {
    const usable = entries.filter((entry) => entry.lines.length > 0);
    if (usable.length === 0) return '';
    const people = usable
        .map(
            (entry) =>
                `<character name="${escapeXml(entry.name).replace(/"/g, '&quot;')}">\n` +
                `${entry.wants ? `  <wants>${escapeXml(entry.wants)}</wants>\n` : ''}` +
                `${entry.lines.map((line) => `  <line>${escapeXml(line)}</line>`).join('\n')}\n</character>`
        )
        .join('\n');
    return `<character_lines>
[IN THEIR OWN WORDS: Each character below was asked, as themselves and knowing only what they know, what they want from this scene and what they would say in it. They did not know how the scene goes. Work these lines into the dialogue where the scene reaches them, in their wording or close to it. You decide when each is said, who answers and what comes of it. Leave out a line the scene's events rule out; never bend the scene's events to fit a line.]
${people}
</character_lines>`;
}
