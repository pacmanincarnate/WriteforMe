/**
 * @module pipeline/actsXmlParser
 * Parses the Act Agent's XML response into the typed per-act payload without synthesizing stock acts.
 */

import { parseActNumber } from '@/domain/story';
import type {
    ActEndHandoff,
    ActKnot,
    ActRelationshipShift,
    ActSetupPayoffItem,
    ActThreadPosition
} from '@/types';
import { extractTag } from '@/utils';

export interface ParsedActItem {
    number: number;
    title: string;
    act_mandate: string;
    description: string;
    opposition_and_counterpressure: string;
    world_building_developments: string;
    knots: ActKnot[];
    setups_and_payoffs: ActSetupPayoffItem[];
    relationship_shifts: ActRelationshipShift[];
    act_end_handoff: ActEndHandoff;
}

export interface ParsedActsPayload {
    acts: ParsedActItem[];
    thread_statuses: Array<{ id: string; status: string }>;
    relationship_shifts: Array<{ from: string; to: string; new_feeling: string }>;
}

function parseKnots(actData: string): ActKnot[] {
    const knotsMatch = /<knots>([\s\S]*?)<\/knots>/i.exec(actData);
    const knotsXML = knotsMatch ? knotsMatch[1] : '';
    const knotRegex = /<knot(?:\s+[^>]*)?>([\s\S]*?)<\/knot>/gi;
    const knots: ActKnot[] = [];
    let kMatch: RegExpExecArray | null;
    while ((kMatch = knotRegex.exec(knotsXML)) !== null) {
        const block = kMatch[1];
        const threadsInvolved = extractTag(block, 'threads_involved');
        const legacyDesc = extractTag(block, 'description');
        const legacyInteraction = extractTag(block, 'interaction');
        const collision = extractTag(block, 'collision') || legacyDesc;
        const irreversibleCost = extractTag(block, 'irreversible_cost') || legacyInteraction;
        if (!collision && !irreversibleCost) continue;
        knots.push({
            ...(threadsInvolved ? { threads_involved: threadsInvolved } : {}),
            collision,
            irreversible_cost: irreversibleCost,
            description: legacyDesc || collision,
            interaction: legacyInteraction || irreversibleCost
        });
    }
    return knots;
}

function parseSetupsAndPayoffs(actData: string): ActSetupPayoffItem[] {
    const match = /<setups_and_payoffs>([\s\S]*?)<\/setups_and_payoffs>/i.exec(actData);
    if (!match) return [];
    const inner = match[1];
    const items: ActSetupPayoffItem[] = [];
    const itemRegex = /<(plant|payoff)(?:\s+[^>]*)?>([\s\S]*?)<\/\1>/gi;
    let m: RegExpExecArray | null;
    while ((m = itemRegex.exec(inner)) !== null) {
        const kind = m[1].toLowerCase() === 'payoff' ? 'payoff' : 'plant';
        const block = m[2];
        const targetId = extractTag(block, 'target_id');
        const detail = extractTag(block, 'detail');
        const expectationVsReality = extractTag(block, 'expectation_vs_reality');
        if (!detail) continue;
        items.push({
            kind,
            ...(targetId ? { target_id: targetId } : {}),
            detail,
            ...(expectationVsReality ? { expectation_vs_reality: expectationVsReality } : {})
        });
    }
    return items;
}

function parsePerActRelationshipShifts(actData: string): ActRelationshipShift[] {
    const shiftsMatch = /<relationship_shifts>([\s\S]*?)<\/relationship_shifts>/i.exec(actData);
    if (!shiftsMatch) return [];
    const shiftRegex = /<shift(?:\s+[^>]*)?>([\s\S]*?)<\/shift>/gi;
    const shifts: ActRelationshipShift[] = [];
    let sMatch: RegExpExecArray | null;
    while ((sMatch = shiftRegex.exec(shiftsMatch[1])) !== null) {
        const block = sMatch[1];
        const from = extractTag(block, 'source_id') || extractTag(block, 'from');
        const to = extractTag(block, 'target_id') || extractTag(block, 'to');
        const targetDynamic = extractTag(block, 'target_dynamic') || extractTag(block, 'new_dynamic');
        const catalyst = extractTag(block, 'catalyst');
        if (!from || !to || !targetDynamic) continue;
        shifts.push({
            from,
            to,
            target_dynamic: targetDynamic,
            ...(catalyst ? { catalyst } : {})
        });
    }
    return shifts;
}

function parseActEndHandoff(actData: string): ActEndHandoff {
    const handoffMatch = /<act_end_handoff>([\s\S]*?)<\/act_end_handoff>/i.exec(actData);
    const inner = handoffMatch ? handoffMatch[1] : '';
    const pointOfNoReturn = extractTag(inner, 'point_of_no_return');
    const threadPositions: ActThreadPosition[] = [];
    const tpRegex = /<thread_position(?:\s+[^>]*)?>([\s\S]*?)<\/thread_position>/gi;
    let tpMatch: RegExpExecArray | null;
    while ((tpMatch = tpRegex.exec(inner)) !== null) {
        const tid = extractTag(tpMatch[1], 'thread_id');
        const state = extractTag(tpMatch[1], 'state');
        if (tid || state) {
            threadPositions.push({ thread_id: tid, state });
        }
    }
    return {
        point_of_no_return: pointOfNoReturn,
        thread_positions: threadPositions
    };
}

/**
 * Parses the Act Agent response cleanly without synthesizing missing acts or stock mandates.
 */
export function parseActsXmlFromResponse(
    text: string,
    _threads: Array<Record<string, unknown>> = []
): ParsedActsPayload {
    void _threads;
    const actsMatch = /<acts>([\s\S]*?)<\/acts>/i.exec(text);
    const actsXML = actsMatch ? actsMatch[1] : text;
    const actRegex = /<act(?:\s+[^>]*)?>([\s\S]*?)<\/act>/gi;
    const parsedActs: ParsedActItem[] = [];
    let match: RegExpExecArray | null;
    let idx = 1;
    while ((match = actRegex.exec(actsXML)) !== null) {
        const actData = match[1];
        const rawNum = extractTag(actData, 'number');
        const actNum = parseActNumber(rawNum || extractTag(actData, 'title'), idx);
        const mandate =
            extractTag(actData, 'act_mandate') ||
            extractTag(actData, 'description') ||
            extractTag(actData, 'summary') ||
            extractTag(actData, 'mandate') ||
            '';
        const title = extractTag(actData, 'title') || `Act ${actNum}`;
        const opposition = extractTag(actData, 'opposition_and_counterpressure') || '';
        const worldDevelopments = extractTag(actData, 'world_building_developments') || '';

        parsedActs.push({
            number: actNum,
            title,
            act_mandate: mandate,
            description: mandate,
            opposition_and_counterpressure: opposition,
            world_building_developments: worldDevelopments,
            knots: parseKnots(actData),
            setups_and_payoffs: parseSetupsAndPayoffs(actData),
            relationship_shifts: parsePerActRelationshipShifts(actData),
            act_end_handoff: parseActEndHandoff(actData)
        });
        idx++;
    }

    if (parsedActs.length === 0) {
        const actHeaderRegex =
            /(?:^|\n)(?:#{1,4}\s*)?Act\s*(\d+|I{1,3}|IV|V)[:\s-]*([^\n]*)\n([\s\S]*?)(?=(?:^|\n)(?:#{1,4}\s*)?Act\s*(?:\d+|I{1,3}|IV|V)|$)/gi;
        let hMatch: RegExpExecArray | null;
        while ((hMatch = actHeaderRegex.exec(text)) !== null) {
            const aNum = parseActNumber(hMatch[1].trim(), parsedActs.length + 1);
            const hTitle = hMatch[2].trim() || `Act ${aNum}`;
            const hBody = hMatch[3].trim();
            parsedActs.push({
                number: aNum,
                title: hTitle,
                act_mandate: hBody,
                description: hBody,
                opposition_and_counterpressure: '',
                world_building_developments: '',
                knots: [],
                setups_and_payoffs: [],
                relationship_shifts: [],
                act_end_handoff: { point_of_no_return: '', thread_positions: [] }
            });
        }
    }

    parsedActs.sort((a, b) => a.number - b.number);

    return {
        acts: parsedActs,
        thread_statuses: [],
        relationship_shifts: []
    };
}
