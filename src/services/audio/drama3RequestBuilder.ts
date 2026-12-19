/**
 * @module services/audio/drama3RequestBuilder
 * Drama-3 multi-speaker payload assembly: slot assignment from anchor maps, speaker-tagged
 * input text, context-budget token sizing, and HTTP body normalization.
 */

import { migrateAudioDramaSettings, type AudioDramaSettings } from '@/config';
import {
    RAIN_SENTENCE,
    estimateReferenceTextSeconds,
    isValidVoiceRefPath,
    type DramaTurnLike,
    type MasterVoiceRecordLike
} from '@/domain/audio';
import { findSpeakerAnchor } from './masterVoiceCache';
import type {
    Drama3ChunkInput,
    Drama3HttpBody,
    Drama3Payload,
    Drama3ReferenceEntry
} from './masterVoiceTypes';
export function buildDrama3Payload(
    chunk: Drama3ChunkInput | null | undefined,
    anchorsMap: Map<string, MasterVoiceRecordLike>,
    settings: Partial<AudioDramaSettings> | Record<string, unknown> = {},
    attempt = 0,
    overrideModelId: string | null = null
): Drama3Payload {
    const slotOf = new Map<string, number>();
    const slotDisplayNames: string[] = [];
    const segments: Array<{ slot: number; spk: string; text: string; origIndex: unknown }> = [];
    const MAX_SPEAKERS = 16;

    const sanitizeDrama3Segment = (txt: unknown): string =>
        String(txt || '')
            .replace(/<\|(?:im_start|im_end|voice|text|interleave|speaker:\d+|semantic:[^|>]*)\|>/gi, '')
            .replace(/\s*\n+\s*/g, ' ')
            .trim();

    const joinDrama3SegmentText = (a: string, b: string): string => {
        const left = String(a || '').trim();
        const right = String(b || '').trim();
        if (!left) return right;
        if (!right) return left;
        const leftVisible = left
            .replace(/(?:<\/(?:whisper|emphasis|stress|soft|fast|slow|forceful)>\s*)+$/gi, '')
            .trim();
        const hasEndPunct = /[.?!:;…—–"'”’\]]$/.test(leftVisible);
        return left + (hasEndPunct ? ' ' : '. ') + right;
    };

    const rawTurnEntries: Array<{
        canonKey: string;
        displayName: string;
        turnText: string;
        origIndex: unknown;
    }> = [];
    /**
     * The anchor each slot was matched with. A script may call a speaker "Cass" while the
     * anchor is stored under that label and names the cast member in full; looking the full
     * name up again would miss, so the anchor found for the turn is kept.
     */
    const slotAnchors: Array<MasterVoiceRecordLike | undefined> = [];
    const anchorOfKey = new Map<string, MasterVoiceRecordLike>();

    for (const t of chunk?.turns || []) {
        const turnRec = t as DramaTurnLike & { originalTurn?: { index?: unknown } };
        const turnText = sanitizeDrama3Segment(
            turnRec.drama3Text || turnRec.spokenText || turnRec.cleanText || turnRec.text || ''
        );
        if (!turnText) continue;

        const spk = String(turnRec.speakerKey || turnRec.speaker || 'Narrator').trim() || 'Narrator';
        const isNarratorTurn = spk.toLowerCase() === 'narrator';
        const anchor = isNarratorTurn ? null : findSpeakerAnchor(anchorsMap, spk);
        const anchorSpk =
            typeof anchor?.speakerKey === 'string' && anchor.speakerKey.trim()
                ? anchor.speakerKey.trim()
                : '';
        const canonKey = isNarratorTurn
            ? 'narrator'
            : anchorSpk
              ? anchorSpk.toLowerCase()
              : anchor && isValidVoiceRefPath(anchor.refPath)
                ? `ref:${String(anchor.refPath).replace(/\\/g, '/').toLowerCase()}`
                : spk.toLowerCase();
        const displayName = isNarratorTurn ? 'Narrator' : anchorSpk || spk;

        if (anchor && !anchorOfKey.has(canonKey)) anchorOfKey.set(canonKey, anchor);
        rawTurnEntries.push({
            canonKey,
            displayName,
            turnText,
            origIndex: turnRec.originalTurn?.index
        });
    }

    if (rawTurnEntries.some((entry) => entry.canonKey === 'narrator')) {
        slotOf.set('narrator', 0);
        slotDisplayNames[0] = 'Narrator';
    }

    for (const entry of rawTurnEntries) {
        if (!slotOf.has(entry.canonKey)) {
            if (slotOf.size >= MAX_SPEAKERS) {
                const fallbackKey = [...slotOf.keys()][MAX_SPEAKERS - 1];
                slotOf.set(entry.canonKey, slotOf.get(fallbackKey) ?? 0);
            } else {
                const nextSlot = slotOf.size;
                slotOf.set(entry.canonKey, nextSlot);
                slotDisplayNames[nextSlot] = entry.displayName;
                slotAnchors[nextSlot] = anchorOfKey.get(entry.canonKey);
            }
        }
        const slot = slotOf.get(entry.canonKey) ?? 0;

        const last = segments[segments.length - 1];
        if (last && last.slot === slot) {
            last.text = joinDrama3SegmentText(last.text, entry.turnText);
        } else {
            segments.push({
                slot,
                spk: slotDisplayNames[slot] || entry.displayName,
                text: entry.turnText,
                origIndex: entry.origIndex
            });
        }
    }

    const orderedSpeakers: string[] = [];
    for (let i = 0; i < slotDisplayNames.length; i++) {
        if (slotDisplayNames[i]) orderedSpeakers[i] = slotDisplayNames[i];
    }

    const references: Drama3ReferenceEntry[] = [];
    const missingRefSpeakers: string[] = [];
    let allRefsValid = orderedSpeakers.length > 0;
    for (let i = 0; i < orderedSpeakers.length; i++) {
        const spkBase = orderedSpeakers[i];
        const anchor = slotAnchors[i] || findSpeakerAnchor(anchorsMap, spkBase);
        if (anchor && isValidVoiceRefPath(anchor.refPath)) {
            const normalizedPath = String(anchor.refPath).replace(/\\/g, '/');
            references.push({
                text: `<|speaker:${i}|> ${anchor.referenceText || RAIN_SENTENCE}`,
                audio_path: normalizedPath
            });
        } else {
            allRefsValid = false;
            missingRefSpeakers.push(spkBase);
        }
    }

    if (!allRefsValid && orderedSpeakers.length > 1) {
        console.warn(
            `[Drama-3] Missing valid master voice reference(s) for [${missingRefSpeakers.join(
                ', '
            )}] — cannot run multi-speaker cloning without all speaker anchors.`
        );
    }

    const finalRefs = allRefsValid ? references : [];
    const inputText =
        finalRefs.length > 0
            ? segments.map((s) => `<|speaker:${s.slot}|> ${s.text}`).join('\n').trim()
            : segments.map((s) => s.text).join('\n').trim();

    const effectiveSettings = migrateAudioDramaSettings(settings) as Partial<AudioDramaSettings> &
        Record<string, unknown>;

    const baseTemp =
        typeof effectiveSettings.dramaAudioTemperature === 'number'
            ? effectiveSettings.dramaAudioTemperature
            : 1.0;
    const dramaTemp = attempt >= 1 ? +Math.max(0.1, baseTemp * 0.89).toFixed(2) : baseTemp;
    const dramaTopP =
        typeof effectiveSettings.dramaAudioTopP === 'number'
            ? effectiveSettings.dramaAudioTopP
            : 0.9;
    const dramaTopK =
        typeof effectiveSettings.dramaAudioTopK === 'number'
            ? effectiveSettings.dramaAudioTopK
            : 30;

    const totalWords =
        (inputText.replace(/<\|speaker:\d+\|>/g, '').match(/\b\w+\b/g) || []).length || 1;
    const estSec =
        typeof chunk?.estimatedDurationSec === 'number' && chunk.estimatedDurationSec > 0
            ? chunk.estimatedDurationSec
            : Math.max(10, totalWords / 2.1);
    const desiredFrames = Math.ceil(estSec * 21.533 * 1.38) + 180;
    const estRefTokens = finalRefs.reduce((acc, r) => {
        const refTxt = String(r?.text || '').replace(/<\|speaker:\d+\|>\s*/g, '');
        const refSec = estimateReferenceTextSeconds(refTxt) || 8;
        return acc + Math.max(165, Math.ceil(refSec * 22) + Math.ceil(refTxt.length / 2.4) + 32);
    }, 0);
    const estPromptTokens = estRefTokens + Math.ceil(inputText.length / 2.4) + 140;
    const contextBudget =
        typeof effectiveSettings.dramaContextLength === 'number' &&
        effectiveSettings.dramaContextLength >= 2048
            ? effectiveSettings.dramaContextLength
            : 8192;
    const maxSafeFrames = Math.max(512, contextBudget - estPromptTokens - 96);
    let maxTokens = Math.min(4096, maxSafeFrames, Math.max(512, desiredFrames));
    if (attempt >= 1) {
        maxTokens = Math.min(maxTokens, 1900);
    }
    const resolvedModel =
        overrideModelId || String(effectiveSettings.dramaModelId || '') || 'drama-3';

    const options: Drama3Payload['options'] = {
        text_chunk_size: '8000',
        max_tokens: String(maxTokens),
        temperature: String(dramaTemp),
        top_p: String(dramaTopP),
        top_k: String(dramaTopK)
    };
    if (finalRefs.length > 0) {
        options.references = JSON.stringify(finalRefs);
    }

    return {
        model: resolvedModel,
        task: finalRefs.length > 0 ? 'clon' : 'tts',
        input: inputText,
        temperature: dramaTemp,
        top_p: dramaTopP,
        top_k: dramaTopK,
        max_tokens: maxTokens,
        seed: (chunk?.baseSeed || 42) + 101 * attempt,
        response_format: 'wav',
        options,
        speaker_slots: orderedSpeakers,
        references_meta: finalRefs,
        missing_ref_speakers: missingRefSpeakers,
        all_refs_valid: allRefsValid
    };
}

export function toDrama3HttpBody(payload: Drama3Payload): Drama3HttpBody;
export function toDrama3HttpBody<T>(payload: T): T;
export function toDrama3HttpBody(payload: unknown): unknown {
    if (!payload || typeof payload !== 'object') return payload;
    const copy = { ...(payload as Record<string, unknown>) };
    delete copy.speaker_slots;
    delete copy.references_meta;
    delete copy.missing_ref_speakers;
    delete copy.all_refs_valid;
    return copy;
}
