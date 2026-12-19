/**
 * @module domain/lifecycle/legacyChapterMigration
 * Converts legacy chaptered story payloads into sequence structures and backfills scene memory from event logs.
 */

import type { Sequence, StoryMemorySceneEntry } from '@/types';
import { defaultSequenceFunction, formOf, formSequenceCount, normalizeSceneBlueprint } from '@/domain/story';
import type { LegacyChapterInput, MigratedStory } from './migrationCastAndLinks';

export function migrateLegacyChaptersToSequences(story: MigratedStory): void {
    const oldChapters = story.chapters;
    const newSequences: Sequence[] = [];
    const newScenes: Record<string, Array<Record<string, unknown>>> = {};
    const newBeats: Record<string, unknown> = {};
    const newProse: Record<string, unknown> = {};

    let seqCounter = 1;

    if (
        oldChapters &&
        typeof oldChapters === 'object' &&
        (!Array.isArray(story.sequences) || story.sequences.length === 0)
    ) {
        const chaptersRecord = oldChapters as Record<string, LegacyChapterInput[]>;
        const actKeys = Array.isArray(oldChapters)
            ? Object.keys(oldChapters)
            : Object.keys(oldChapters).sort((a, b) => parseInt(a, 10) - parseInt(b, 10));

        actKeys.forEach((actKey) => {
            const actIdx = parseInt(actKey, 10);
            const chaptersInAct = Array.isArray(chaptersRecord[actKey])
                ? chaptersRecord[actKey]
                : [];
            const parentAct = actIdx + 1;

            chaptersInAct.forEach((chap, chapIdx) => {
                const seqIdx = newSequences.length;
                const seqNumber = seqCounter++;
                const legacyForm = formOf(story);
                const defaultFunc = defaultSequenceFunction((seqIdx % formSequenceCount(legacyForm)) + 1, legacyForm);

                newSequences.push({
                    number: seqNumber,
                    parent_act: parentAct,
                    title: chap.title || `Sequence ${seqNumber}`,
                    sequence_function: chap.sequence_function || defaultFunc,
                    dramatic_question:
                        chap.dramatic_question ||
                        chap.tactical_question ||
                        `Will the protagonist achieve their objective in ${chap.title || `Sequence ${seqNumber}`}?`,
                    tactical_question:
                        chap.dramatic_question ||
                        chap.tactical_question ||
                        `Will the protagonist achieve their objective in ${chap.title || `Sequence ${seqNumber}`}?`,
                    description: chap.description || '',
                    sequence_objective: chap.chapter_objective || chap.sequence_objective || '',
                    threads_advanced: Array.isArray(chap.threads_advanced)
                        ? (chap.threads_advanced as string[])
                        : [],
                    characters_in_focus: Array.isArray(chap.characters_in_focus)
                        ? (chap.characters_in_focus as string[])
                        : [],
                    sequence_climax: chap.chapter_climax || chap.sequence_climax || '',
                    ending_hook: chap.ending_hook || ''
                });

                const oldSceneKey = `${actIdx}-${chapIdx}`;
                const rawSceneList = story.scenes?.[oldSceneKey];
                const chapScenes = Array.isArray(rawSceneList)
                    ? (rawSceneList as Array<Record<string, unknown>>)
                    : [];
                newScenes[`${seqIdx}`] = chapScenes.map((s, sIdx) => {
                    const sceneCopy = normalizeSceneBlueprint(
                        {
                            ...s,
                            id: `${seqNumber}.${sIdx + 1}`,
                            number: `${seqNumber}.${sIdx + 1}`,
                            scene_type: s?.scene_type || (sIdx % 2 === 0 ? 'PROACTIVE' : 'REACTIVE'),
                            transition_jump:
                                s?.transition_jump ||
                                (sIdx === 0
                                    ? 'Sequence opening'
                                    : 'Seamless temporal/spatial continuation')
                        },
                        sIdx,
                        seqNumber,
                        story.cast || []
                    ) as Record<string, unknown>;
                    sceneCopy.id = `${seqNumber}.${sIdx + 1}`;
                    sceneCopy.number = sceneCopy.id;
                    return sceneCopy;
                });

                chapScenes.forEach((_, sIdx) => {
                    const oldBeatKey = `${actIdx}-${chapIdx}-${sIdx}`;
                    const newBeatKey = `${seqIdx}-${sIdx}`;
                    const oldBeat = story.beats?.[oldBeatKey];
                    if (oldBeat) {
                        newBeats[newBeatKey] = Array.isArray(oldBeat)
                            ? oldBeat
                            : ((oldBeat as { beats?: unknown[] })?.beats || []);
                    }
                    if (story.prose?.[oldBeatKey]) {
                        newProse[newBeatKey] = story.prose[oldBeatKey];
                    }
                });
            });
        });

        story.sequences = newSequences;
        delete story.chapters;
        story.scenes = { ...(story.scenes || {}), ...newScenes };
        story.beats = { ...(story.beats || {}), ...newBeats };
        story.prose = { ...(story.prose || {}), ...newProse };
    }
}

export function backfillLegacyEventLogToMemory(story: MigratedStory, legacyEventLog: unknown[]): void {
    const memory = story.story_memory;
    if (!memory) return;
    if (Object.keys(memory.scenes).length === 0 && legacyEventLog.length > 0) {
        const backfilledScenes: Record<string, StoryMemorySceneEntry> = {};
        legacyEventLog.forEach((rawEv, idx) => {
            if (!rawEv || typeof rawEv !== 'object') return;
            const ev = rawEv as Record<string, unknown>;
            const synopsis = String(
                ev.summary || (Array.isArray(ev.key_events) ? ev.key_events.join(' ') : '') || ''
            ).trim();
            if (!synopsis) return;

            let seqIdx = 0;
            let sceneIdx = idx;
            let sceneNumber = `1.${idx + 1}`;
            const rawSceneId = typeof ev.scene_id === 'string' ? ev.scene_id.trim() : '';
            const dotMatch = /^(\d+)\.(\d+)$/.exec(rawSceneId);
            const dashMatch = /^(\d+)-(\d+)$/.exec(rawSceneId);
            if (dotMatch) {
                const seqNum = Math.max(1, Number(dotMatch[1]));
                const scNum = Math.max(1, Number(dotMatch[2]));
                seqIdx = seqNum - 1;
                sceneIdx = scNum - 1;
                sceneNumber = `${seqNum}.${scNum}`;
            } else if (dashMatch) {
                seqIdx = Number(dashMatch[1]);
                sceneIdx = Number(dashMatch[2]);
                sceneNumber = `${seqIdx + 1}.${sceneIdx + 1}`;
            } else if (typeof ev.sequence === 'number' && typeof ev.scene === 'number') {
                seqIdx = Math.max(0, ev.sequence);
                sceneIdx = Math.max(0, ev.scene);
                sceneNumber = `${seqIdx + 1}.${sceneIdx + 1}`;
            }

            const key = `${seqIdx}-${sceneIdx}`;
            const sceneList = Array.isArray(story.scenes?.[String(seqIdx)])
                ? (story.scenes?.[String(seqIdx)] as Array<Record<string, unknown>>)
                : [];
            const matchingScene = sceneList[sceneIdx];
            const title =
                typeof matchingScene?.title === 'string' && matchingScene.title.trim()
                    ? matchingScene.title.trim()
                    : `Scene ${sceneNumber}`;
            const updatedAt = typeof ev.timestamp === 'number' ? ev.timestamp : Date.now();

            backfilledScenes[key] = {
                key,
                seqIdx,
                sceneIdx,
                sceneNumber,
                title,
                synopsis,
                updatedAt
            };
        });
        story.story_memory = {
            ...memory,
            scenes: backfilledScenes
        };
    }
}
