/**
 * @module domain/story/plainFindings
 * What a check said about a planning step, for a person to read. A finding is written for the model
 * that has to put it right: it names the agent, the tags it wants and the ids the app stores.
 */

import { planHeading } from './planText';
import { capital, planTagLabel } from './stepDraft';

/** Findings that say in one sentence what a person would say in another. The checks write them. */
const SAID_PLAINLY: ReadonlyArray<readonly [RegExp, string]> = [
    [/^Must generate \d+ acts \(got \d+; missing (.+)\)$/, '$1 is missing'],
    [/^Exactly (\d+) sequences required .*\(got (\d+)\)$/, 'There are $2 sequences, and $1 are needed'],
    [/^Generated (\d+) scenes \(minimum (\d+) required\)$/, 'There are $1 scenes, and at least $2 are needed'],
    [/^Generated (\d+) scenes, exceeding maximum (\d+)$/, 'There are $1 scenes, and at most $2 fit'],
    [/^Protagonist is isolated for more than two .*$/, 'The main character is alone in more than two scenes in a row'],
    [/ mandate too short.*$/, ' is described too briefly'],
    [/ missing valid scene_type .*$/, ' is missing <scene_type>'],
    [/ has missing stakes shift$/, ' is missing <stakes_shift>'],
    [/ has flat value shift$/, ' ends where it began'],
    [/ (?:description|<scene_events>) is missing or too thin.*$/, ' hardly says what happens'],
    [/ must include at least 1 <thread_storyline>.*$/, ' is missing <thread_storylines>'],
    [/ must include at least 1 concrete thread collision knot.*$/, ' is missing <knots>'],
    [/ must include at least (\d+) concrete thread collision knot.*$/, ' needs at least $1 places where threads collide'],
    [/ <act_end_handoff><thread_positions> is missing thread (.+)$/, ' does not say where a thread ends up: $1'],
    [/ must include <([a-z_]+)> entries$/, ' is missing <$1>'],
    [/ has parent_act (\S+) \(expected (Act \d+) .*$/, ' is in Act $1, and belongs in $2'],
    [/ references unknown character ("[^"]*")$/, ' names someone who is not in the cast: $1'],
    [/ prematurely discloses unrevealed secret ("[^"]*").*$/, ' gives away the secret $1 too early'],
    [/ schedules a full reveal .* for secret ("[^"]*") before (Sequence \d+).*$/, ' reveals the secret $1 before $2'],
    [/ is the scheduled reveal for ("[^"]*"), but none .*$/, ' should reveal the secret $1, and no scene does'],
    [/^Script is missing required .*$/, 'Too few lines start with the name of who speaks']
];

/** "Act Agent: Act 2 is missing <title>" is "Act 2 is missing “Title”". */
export function plainFinding(finding: string): string {
    const bare = finding.trim().replace(/^(?:[A-Z][\w&]* ){1,4}Agent(?: \([^)]*\))?: /, '');
    const said = SAID_PLAINLY.reduce((text, [pattern, plain]) => text.replace(pattern, plain), bare)
        // Of a part inside a part, the inner one says enough.
        .replace(/<[a-z][\w-]*>(?=<[a-z])/g, '')
        .replace(/<\/?([a-z][\w-]*)\s*\/?>/gi, (_, tag: string) => `“${planTagLabel(tag)}”`)
        // A heading it wants, as "[DRAMATIC ARC]", and what it counted, as "(got 2)".
        .replace(/(?:required heading )?\[([A-Z][^\]a-z]*)\]/g, (_, heading: string) => `“${planHeading(heading)}”`)
        .replace(/ \((?:got \d+|\d+ chars[^)]*)\)/g, '')
        .replace(/\(s\)/g, '')
        .replace(/"([^"]*)"/g, '“$1”');
    return capital(said.trim());
}

/** All findings of one check. What one act or scene is missing is one line, however many parts. */
export function plainFindings(findings: string[]): string[] {
    const missing = new Map<string, string[]>();
    const lines = findings.map(plainFinding).filter(Boolean);
    const said = lines.map((line) => {
        const [, subject, part] = line.match(/^(\w+ [\d.]+) is missing (?:an? )?(?:specific )?(“[^”]+”)$/) || [];
        if (!subject) return line;
        missing.set(subject, [...(missing.get(subject) || []), part]);
        return subject;
    });
    return [...new Set(said)].map((line) => {
        const parts = missing.get(line);
        return parts ? `${line} is missing ${parts.join(', ')}` : line;
    });
}

/** The findings as one text, for the scene that keeps them. */
export function findingsText(findings: string[]): string {
    const lines = plainFindings(findings);
    return lines.length > 1 ? lines.map((line) => `- ${line}`).join('\n') : lines[0] || '';
}
