/**
 * @module domain/story/sceneLegacyFormat
 * Legacy scene description, value-shift parsing, and markdown scene summary formatting.
 */

import type { SceneBlueprint, ValueShift } from '@/types';

/** Parses string/object value shifts (`"Calm -> Panic"`, JSON string, or `{ start_state, end_state }`). */
export function parseValueShiftInput(rawVal: unknown): ValueShift {
    if (!rawVal) return { start_state: '', end_state: '' };
    if (typeof rawVal === 'object' && rawVal !== null) {
        const rec = rawVal as Record<string, unknown>;
        const start = String(rec.start_state ?? rec.start ?? '').trim();
        const end = String(rec.end_state ?? rec.end ?? '').trim();
        if (!end && start && /\s*(?:->|➔|→)\s*/.test(start)) {
            const parts = start.split(/\s*(?:->|➔|→)\s*/);
            return {
                start_state: parts[0].trim(),
                end_state: parts.slice(1).join(' -> ').trim()
            };
        }
        return { start_state: start, end_state: end };
    }
    const str = String(rawVal).trim();
    if (!str) return { start_state: '', end_state: '' };
    if (str.startsWith('{')) {
        try {
            const obj = JSON.parse(str);
            if (obj && typeof obj === 'object') {
                return parseValueShiftInput(obj);
            }
        } catch {
            // Fall through
        }
    }
    const parts = str.split(/\s*(?:->|➔|→)\s*/);
    if (parts.length >= 2) {
        return { start_state: parts[0].trim(), end_state: parts.slice(1).join(' -> ').trim() };
    }
    return { start_state: str, end_state: '' };
}

/** Parses labeled legacy scene description text into structured blueprint fields. */
export function parseLegacyDescriptionFields(descStr: unknown): Record<string, string> {
    const result: Record<string, string> = {};
    if (!descStr || typeof descStr !== 'string') return result;
    const labelMap: Record<string, string> = {
        setting: 'setting',
        goal: 'objective',
        objective: 'objective',
        'scene events': 'scene_events',
        events: 'scene_events',
        'value shift': 'value_shift',
        'exit hook': 'exit_hook',
        'surface activity': 'surface_activity',
        'the hinge moment': 'the_hinge_moment',
        'hinge moment': 'the_hinge_moment',
        'atmospheric overview': 'atmospheric_overview',
        atmosphere: 'atmospheric_overview',
        'entrance conditions': 'entrance_conditions',
        'exit conditions': 'exit_conditions',
        pov: 'pov_character',
        'pov character': 'pov_character',
        'transition jump': 'transition_jump'
    };
    const lines = descStr.replace(/\r\n/g, '\n').split('\n');
    let currentKey: string | null = null;
    const looseLines: string[] = [];
    const mdHeaderRegex = /^\s*\*\*([^*:]+):\*\*\s*(.*)$/;
    const plainHeaderRegex =
        /^\s*(Setting|Goal|Objective|Scene Events|Value Shift|Exit Hook|Surface Activity|The Hinge Moment|Hinge Moment|Atmospheric Overview|Entrance Conditions|Exit Conditions|POV Character|Transition Jump):\s*(.*)$/i;

    for (const line of lines) {
        const match = line.match(mdHeaderRegex) || line.match(plainHeaderRegex);
        if (match) {
            const rawLabel = match[1].trim().toLowerCase();
            const mappedKey = labelMap[rawLabel];
            if (mappedKey) {
                currentKey = mappedKey;
                const firstVal = (match[2] || '').trim();
                if (firstVal) {
                    result[currentKey] = result[currentKey] ? `${result[currentKey]}\n${firstVal}` : firstVal;
                }
                continue;
            }
        }
        if (currentKey) {
            result[currentKey] = result[currentKey] ? `${result[currentKey]}\n${line}` : line;
        } else if (line.trim()) {
            looseLines.push(line.trim());
        }
    }

    Object.keys(result).forEach((k) => {
        if (typeof result[k] === 'string') {
            result[k] = result[k].trim();
        }
    });
    if (looseLines.length > 0) {
        result._loose_text = looseLines.join('\n').trim();
    }
    return result;
}

/** Formats a scene blueprint object into a concise markdown summary. */
export function formatSceneSummary(scene: Partial<SceneBlueprint> & Record<string, unknown> = {}): string {
    if (!scene || typeof scene !== 'object') return '';
    const vsObj = parseValueShiftInput(scene.value_shift);
    const vsText = vsObj.start_state
        ? vsObj.end_state
            ? `${vsObj.start_state} -> ${vsObj.end_state}`
            : vsObj.start_state
        : vsObj.end_state || '';
    const parts: string[] = [];
    if (scene.setting) parts.push(`**Setting:** ${scene.setting}`);
    if (scene.pov_character) parts.push(`**POV:** ${scene.pov_character}`);
    const objText = scene.objective || scene.goal || '';
    if (objText) parts.push(`**Goal:** ${objText}`);
    if (scene.scene_events) parts.push(`**Scene Events:** ${scene.scene_events}`);
    if (vsText) parts.push(`**Value Shift:** ${vsText}`);
    if (scene.exit_hook) parts.push(`**Exit Hook:** ${scene.exit_hook}`);
    if (scene.surface_activity) parts.push(`**Surface Activity:** ${scene.surface_activity}`);
    const hingeVal = scene.the_hinge_moment || scene.hinge_moment || '';
    if (hingeVal) parts.push(`**The Hinge Moment:** ${hingeVal}`);
    if (scene.atmospheric_overview) parts.push(`**Atmospheric Overview:** ${scene.atmospheric_overview}`);
    return parts.join('\n');
}
