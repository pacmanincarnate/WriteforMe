/**
 * @module pipeline/actsXmlParser
 * Parses the Act Agent's XML response into the typed 3-act payload.
 */

import { parseActNumber } from '@/domain/story';
import { extractTag } from '@/utils';
import { asString } from './context';

export interface ParsedActItem {
    number: number;
    title: string;
    act_mandate: string;
    description: string;
    world_building_developments: string;
    knots: Array<{ description: string; interaction: string }>;
}

export interface ParsedActsPayload {
    acts: ParsedActItem[];
    thread_statuses: Array<{ id: string; status: string }>;
    relationship_shifts: Array<{ from: string; to: string; new_feeling: string }>;
}

/**
 * Parses the Act Agent response. The `threads` parameter replaces the closure
 * variable the inline parser used inside generateActsAndSequences.
 */
export function parseActsXmlFromResponse(
    text: string,
    threads: Array<Record<string, unknown>>
): ParsedActsPayload {
        const actsMatch = /<acts>([\s\S]*?)<\/acts>/i.exec(text);
        const actsXML = actsMatch ? actsMatch[1] : text;
        const actRegex = /<act(?:\s+[^>]*)?>([\s\S]*?)<\/act>/gi;
        const parsedActs: ParsedActItem[] = [];
        let match: RegExpExecArray | null;
        let idx = 1;
        while ((match = actRegex.exec(actsXML)) !== null) {
            const actData = match[1];
            const knotsMatch = /<knots>([\s\S]*?)<\/knots>/i.exec(actData);
            const knotsXML = knotsMatch ? knotsMatch[1] : '';
            const knotRegex = /<knot(?:\s+[^>]*)?>([\s\S]*?)<\/knot>/gi;
            const knots: Array<{ description: string; interaction: string }> = [];
            let kMatch: RegExpExecArray | null;
            while ((kMatch = knotRegex.exec(knotsXML)) !== null) {
                knots.push({
                    description: extractTag(kMatch[1], 'description'),
                    interaction: extractTag(kMatch[1], 'interaction')
                });
            }
            const rawNum = extractTag(actData, 'number');
            const actNum = parseActNumber(rawNum || extractTag(actData, 'title'), idx);
            const mandate =
                extractTag(actData, 'act_mandate') ||
                extractTag(actData, 'description') ||
                extractTag(actData, 'summary') ||
                extractTag(actData, 'mandate') ||
                '';
            const title = extractTag(actData, 'title') || `Act ${actNum}`;
            const worldDevelopments = extractTag(actData, 'world_building_developments') || '';

            parsedActs.push({
                number: actNum,
                title,
                act_mandate:
                    mandate ||
                    `Act ${actNum} Narrative Architecture: Core dramatic shift and thematic progression.`,
                description:
                    mandate ||
                    `Act ${actNum} Narrative Architecture: Core dramatic shift and thematic progression.`,
                world_building_developments: worldDevelopments,
                knots
            });
            idx++;
        }

        if (parsedActs.length === 0) {
            const actHeaderRegex =
                /(?:^|\n)(?:#{1,4}\s*)?Act\s*([123]|I{1,3})[:\s-]*([^\n]*)\n([\s\S]*?)(?=(?:^|\n)(?:#{1,4}\s*)?Act\s*[123]|I{1,3}|$)/gi;
            let hMatch: RegExpExecArray | null;
            while ((hMatch = actHeaderRegex.exec(text)) !== null) {
                const rawNumStr = hMatch[1].trim();
                let aNum = parseInt(rawNumStr, 10);
                if (Number.isNaN(aNum)) {
                    if (/^iii$/i.test(rawNumStr)) aNum = 3;
                    else if (/^ii$/i.test(rawNumStr)) aNum = 2;
                    else aNum = 1;
                }
                const hTitle = hMatch[2].trim() || `Act ${aNum}`;
                const hBody = hMatch[3].trim();
                parsedActs.push({
                    number: aNum,
                    title: hTitle,
                    act_mandate:
                        hBody || `Act ${aNum} Narrative Architecture: Exploration of global value shifts.`,
                    description:
                        hBody || `Act ${aNum} Narrative Architecture: Exploration of global value shifts.`,
                    world_building_developments: '',
                    knots: []
                });
            }
        }

        const defaultTitles = [
            'Setup & Inciting Incident',
            'Confrontation & The Midpoint Crisis',
            'Climax & Resolution'
        ];
        const defaultMandates = [
            'Act I establishes the status quo, introduces the primary cast, and launches the central dramatic question following the inciting incident.',
            'Act II escalates the conflict, forces the protagonist to confront unexpected complications and internal flaws leading to the major midpoint shift.',
            'Act III drives the narrative toward the climactic showdown, resolving the central thematic question and establishing a transformed equilibrium.'
        ];
        for (let a = 1; a <= 3; a++) {
            const existingAct = parsedActs.find((act) => parseActNumber(act.number) === a);
            if (!existingAct) {
                parsedActs.push({
                    number: a,
                    title: defaultTitles[a - 1],
                    act_mandate: defaultMandates[a - 1],
                    description: defaultMandates[a - 1],
                    world_building_developments: '',
                    knots: []
                });
            } else if (!existingAct.act_mandate || existingAct.act_mandate.length < 50) {
                existingAct.act_mandate =
                    (existingAct.act_mandate ? `${existingAct.act_mandate} — ` : '') +
                    defaultMandates[a - 1];
                existingAct.description = existingAct.act_mandate;
            }
        }
        parsedActs.sort((a, b) => a.number - b.number);

        const threadStatuses: Array<{ id: string; status: string }> = [];
        const threadsMatch = /<thread_statuses_at_end>([\s\S]*?)<\/thread_statuses_at_end>/i.exec(
            text
        );
        if (threadsMatch) {
            const tsRegex = /<thread_status(?:\s+[^>]*)?>([\s\S]*?)<\/thread_status>/gi;
            let tsMatch: RegExpExecArray | null;
            while ((tsMatch = tsRegex.exec(threadsMatch[1])) !== null) {
                threadStatuses.push({
                    id: extractTag(tsMatch[1], 'thread_id'),
                    status: extractTag(tsMatch[1], 'status')
                });
            }
        }

        threads.forEach((t) => {
            const tid = asString(t?.id);
            if (t && tid && !threadStatuses.some((ts) => ts.id === tid)) {
                threadStatuses.push({
                    id: tid,
                    status: `Thread "${asString(t.name)}" active; progressing through macro act structure.`
                });
            }
        });

        const relShifts: Array<{ from: string; to: string; new_feeling: string }> = [];
        const shiftsMatch = /<relationship_shifts>([\s\S]*?)<\/relationship_shifts>/i.exec(text);
        if (shiftsMatch) {
            const shiftRegex = /<shift(?:\s+[^>]*)?>([\s\S]*?)<\/shift>/gi;
            let sMatch: RegExpExecArray | null;
            while ((sMatch = shiftRegex.exec(shiftsMatch[1])) !== null) {
                relShifts.push({
                    from: extractTag(sMatch[1], 'source_id'),
                    to: extractTag(sMatch[1], 'target_id'),
                    new_feeling: extractTag(sMatch[1], 'new_dynamic')
                });
            }
        }

        return {
            acts: parsedActs,
            thread_statuses: threadStatuses,
            relationship_shifts: relShifts
        };
}
