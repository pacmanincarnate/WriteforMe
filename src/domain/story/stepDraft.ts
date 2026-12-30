/**
 * @module domain/story/stepDraft
 * What a planning step wrote, for a person to read. It is made for the model: in tags, with ids
 * and with the values the app stores. `plainFindings` does the same for what a check said about it.
 */

import { PLAN_TAG_LABELS } from '@/config/planTagLabels';
import { SCENE_TYPE_LABELS } from '@/config/storyFieldLabels';
import { decodeXmlEntities, extractTag } from '@/utils';
import { readablePlan } from './planText';

export const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** "What happens" for `<scene_events>`, and "Benign reason" for a tag without a name of its own. */
export const planTagLabel = (tag: string): string =>
    PLAN_TAG_LABELS[tag] || capital(tag.replace(/[_-]+/g, ' ').replace(/ id$/, ''));

/** References the app resolves and a reader cannot: "T1, T2", "secret_3", "C1". */
const ONLY_IDS = /^\[?(?:[A-Z]{1,3}\d+|[a-z]+(?:_\w+)+)\]?(?:\s*,\s*\[?(?:[A-Z]{1,3}\d+|[a-z]+(?:_\w+)+)\]?)*$/;
/** Tags that only say where the part belongs, which its place in the plan says too. */
const PLACING = /^(?:parent_act|setting_id|fact_requests|request)$/;

/** Stands where a blank line goes: a character no text has. */
const GAP = '\uE000';

/** What an attribute of a tag holds. */
const attribute = (tag: string, name: string): string =>
    tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1].trim() || '';

function partLine(tag: string, value: string, id: string): string {
    const text = value.trim();
    if (!text || PLACING.test(tag) || (/(?:_id|threads_involved)$/.test(tag) && ONLY_IDS.test(text))) return '\n';
    const stored = SCENE_TYPE_LABELS[text as keyof typeof SCENE_TYPE_LABELS];
    const said = stored || (/^[A-Z][A-Z_]+$/.test(text) ? capital(text.toLowerCase().replace(/_/g, ' ')) : text);
    // A thread of a scene is told by its name, which stands where its id was.
    const label = tag === 'thread' && id && !ONLY_IDS.test(id) ? id : planTagLabel(tag);
    return `\n${label}:${/^[-*] /.test(said) ? '\n' : ' '}${said}\n`;
}

/** A change between two people, or in what one of them knows, written as one tag without text. */
function changeLine(tag: string): string {
    const why = attribute(tag, 'trigger');
    const [from, to] = [attribute(tag, 'from'), attribute(tag, 'to')];
    if (from && to) {
        const said = [attribute(tag, 'feeling'), why].filter(Boolean).join('. ');
        return `\n${planTagLabel('relationship_shift')}: ${from} and ${to}: ${said}\n`;
    }
    const who = attribute(tag, 'character');
    return who && why ? `\n${planTagLabel('knowledge_shifts')}: ${who}: ${why}\n` : '\n';
}

/** A draft without its tags: the text of a scene as it is, a plan as one "Title: …" line per part. */
export function readableDraft(raw: string): string {
    const prose = extractTag(raw, 'prose_text');
    if (prose) return decodeXmlEntities(prose).trim();
    const plain = readablePlan(raw, [])
        .replace(/```\w*|<!--[\s\S]*?-->|\*\*/g, '')
        // What an act, a sequence or a scene is called comes before its parts.
        .replace(/<(act|sequence|scene)>\s*<(number|scene_id)>\s*([\d.]+)\s*<\/\2>/g, '<$1 number="$3">')
        .replace(/<(act|sequence|scene)\s[^>]*?\b(?:number|id)="([\d.]+)"[^>]*>/g, (_, what: string, n: string) =>
            `<${what}>${capital(what)} ${n}\n`
        )
        .replace(/<(plant|payoff)>[\s\S]*?<\/\1>/g, (item, kind: string) =>
            item.replace(/<target_id>[^<]*<\/target_id>/g, '').replace(/<(\/?)detail>/g, `<$1${kind}_detail>`)
        )
        .replace(/<([\w-]+)((?:\s[^>]*)?)>([^<]*)<\/\1>/g, (_, tag: string, attributes: string, text: string) =>
            partLine(tag, text, attribute(attributes, 'id'))
        )
        .replace(/<shift\s[^>]*\/>/g, changeLine)
        // What is left are the tags around the parts. A gap comes before an act, a scene and the like.
        .replace(/<(?:act|sequence|scene|thread|arc|secret|character)>/g, GAP)
        .replace(/<\/?[a-z][^>]*>/gi, '\n')
        .replace(/\s*\n\s*/g, '\n')
        .replace(new RegExp(`\\s*${GAP}\\s*`, 'g'), '\n\n');
    return decodeXmlEntities(plain).trim();
}
