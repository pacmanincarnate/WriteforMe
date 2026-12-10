/**
 * @module services/llm/writingToolStateCases
 * Local tool runners for character-state inspection, story-lore queries, previous-scene
 * exit review, and current-scene draft review.
 */

import {
    eventsDigestAt,
    extractBaselineText,
    filterCastEntriesUpToCoord,
    renderCastTimelineText
} from '@/domain/cast';
import { safeEscapeRegex } from '@/utils';
import type { CastTimelineEntry } from '@/types';
import type { LocalToolExecContext } from './writingToolExecContext';

export function runInspectCharacterState(
    args: Record<string, unknown>,
    ctx: LocalToolExecContext
): Record<string, unknown> {
    const { story, activeCast, characterStates, resolvedCoord, sanitizeStateObj } = ctx;
    const charQuery = String(args?.character_id || '')
        .trim()
        .toLowerCase();
    if (!charQuery) return { error: 'No character_id provided.' };

    const castPool = (story.cast || activeCast || []) as Array<{
        id?: string;
        name: string;
        role?: string;
        core_flaw?: string;
        core_desire?: string;
        vocal_cadence?: string;
        interview_psychology?: string;
        deep_profile?: string;
        details?: { deep_profile?: string; [k: string]: unknown };
    }>;
    const castMember = castPool.find(
        (c) =>
            (c.name &&
                (c.name.toLowerCase() === charQuery ||
                    c.name.toLowerCase().includes(charQuery))) ||
            (c.id && String(c.id).toLowerCase() === charQuery)
    );
    const canonicalVoice =
        castMember?.details?.deep_profile ||
        castMember?.deep_profile ||
        '';

    const isInActiveCast = Boolean(
        Array.isArray(activeCast) &&
            activeCast.some((ac) => {
                if (!ac) return false;
                const acObj = ac as { id?: string; name?: string };
                const acName = String(acObj.name || '').trim().toLowerCase();
                const acId = String(acObj.id || '').trim().toLowerCase();
                const targetName = String(castMember?.name || '').trim().toLowerCase();
                const targetId = String(castMember?.id || '').trim().toLowerCase();
                if (targetId && acId && targetId === acId) return true;
                if (targetName && acName && targetName === acName) return true;
                return Boolean(acName && acName === charQuery);
            })
    );
    const canonicalVoicePayload = isInActiveCast
        ? {
              canonical_interview_voice_note:
                  'Already provided in <canonical_character_interview_voice> for active cast.'
          }
        : { canonical_interview_voice: canonicalVoice };

    const scopedTimelinePayload: Record<string, string> = {};
    const details = castMember?.details;
    if (details) {
        if (Array.isArray(details.history_entries) && resolvedCoord) {
            const baselineHistory = extractBaselineText(
                typeof details.history === 'string' ? details.history : undefined,
                'history'
            );
            const filteredHistory = filterCastEntriesUpToCoord(
                details.history_entries as CastTimelineEntry[],
                resolvedCoord,
                story
            );
            scopedTimelinePayload.history = renderCastTimelineText(
                baselineHistory,
                filteredHistory,
                'history'
            );
        } else if (typeof details.history === 'string' && details.history.trim()) {
            scopedTimelinePayload.history = details.history;
        }

        if (Array.isArray(details.story_event_entries) && resolvedCoord) {
            const baselineEvents = extractBaselineText(
                typeof details.story_events === 'string' ? details.story_events : undefined,
                'story_events'
            );
            const filteredEvents = filterCastEntriesUpToCoord(
                details.story_event_entries as CastTimelineEntry[],
                resolvedCoord,
                story
            );
            scopedTimelinePayload.story_events = renderCastTimelineText(
                baselineEvents,
                filteredEvents,
                'story_events',
                eventsDigestAt(details, resolvedCoord)
            );
        } else if (
            typeof details.story_events === 'string' &&
            details.story_events.trim()
        ) {
            scopedTimelinePayload.story_events = details.story_events;
        }
    }

    const matchKey = Object.keys(characterStates).find(
        (k) => k.toLowerCase() === charQuery || k.toLowerCase().includes(charQuery)
    );
    if (matchKey && characterStates[matchKey]) {
        return {
            found: true,
            character: matchKey,
            state: sanitizeStateObj(
                {
                    ...characterStates[matchKey],
                    ...scopedTimelinePayload,
                    ...canonicalVoicePayload
                },
                matchKey,
                castMember?.id
            )
        };
    }
    if (castMember) {
        return {
            found: true,
            character: castMember.name,
            state: sanitizeStateObj(
                {
                    name: castMember.name,
                    role: castMember.role,
                    physical_state: 'Standard active condition',
                    emotional_state: castMember.core_flaw || 'Baseline tension',
                    goals: castMember.core_desire || '',
                    vocal_cadence: castMember.vocal_cadence || '',
                    unresolved_tension: castMember.core_flaw || '',
                    ...scopedTimelinePayload,
                    ...canonicalVoicePayload
                },
                castMember.name,
                castMember.id
            )
        };
    }
    return {
        found: false,
        message: `No character matching "${String(
            args.character_id || ''
        )}" was found in story records.`
    };

}

export function runQueryStoryLore(
    args: Record<string, unknown>,
    ctx: LocalToolExecContext
): Record<string, unknown> {
    const { story, unrevealedVaultSecrets } = ctx;
    const topicQuery = String(args?.topic || '')
        .trim()
        .toLowerCase();
    if (!topicQuery) return { error: 'No topic provided.' };

    const results: Array<{ topic?: string; detail?: string }> = [];
    const loreList = Array.isArray(story.lore) ? story.lore : [];
    for (const item of loreList) {
        const top = String(item.topic || '').toLowerCase();
        const rawDetail = String(
            item.detail || (item as { text?: unknown }).text || ''
        );
        const det = rawDetail.toLowerCase();
        if (
            top.includes(topicQuery) ||
            det.includes(topicQuery) ||
            topicQuery.includes(top)
        ) {
            results.push({ topic: item.topic, detail: rawDetail });
        }
    }
    if (
        story.status_quo &&
        (story.status_quo.toLowerCase().includes(topicQuery) || results.length === 0)
    ) {
        results.push({
            topic: 'World Status Quo',
            detail: story.status_quo.substring(0, 600) + '...'
        });
    }
    if (unrevealedVaultSecrets.length > 0) {
        unrevealedVaultSecrets.forEach((sec) => {
            if (sec.truth && sec.truth.length > 5) {
                const truthRegex = new RegExp(safeEscapeRegex(sec.truth), 'gi');
                results.forEach((res) => {
                    if (res.detail) {
                        res.detail = res.detail.replace(
                            truthRegex,
                            '[Redacted lore - pending narrative development]'
                        );
                    }
                });
            }
            if (sec.title && sec.title.length > 4) {
                const titleRegex = new RegExp(safeEscapeRegex(sec.title), 'gi');
                results.forEach((res) => {
                    if (res.topic) res.topic = res.topic.replace(titleRegex, '[Redacted Topic]');
                    if (res.detail) res.detail = res.detail.replace(titleRegex, '[Redacted Topic]');
                });
            }
        });
    }
    return {
        query: args.topic,
        matches_found: results.length,
        results: results.slice(0, 5)
    };

}

export function runInspectPreviousSceneExit(
    args: Record<string, unknown>,
    ctx: LocalToolExecContext
): Record<string, unknown> {
    const { previousScene, previousSceneProseText, characterStates } = ctx;
    const characterLocations = Object.fromEntries(
        Object.entries(characterStates || {}).map(([k, v]) => [
            k,
            v?.location || 'Unspecified'
        ])
    );
    if (!previousScene && !previousSceneProseText) {
        return {
            has_previous_scene: false,
            character_locations: characterLocations,
            message:
                'This is the opening scene of the novel or act. There is no preceding scene.'
        };
    }
    return {
        has_previous_scene: true,
        previous_scene_title: previousScene?.title || 'Previous Scene',
        previous_scene_setting:
            previousScene?.setting || previousScene?.environment || 'Not specified',
        previous_scene_characters: Array.isArray(previousScene?.characters_present)
            ? previousScene.characters_present
            : [],
        character_locations: characterLocations,
        exit_hook:
            previousScene?.exit_hook ||
            previousScene?.exit_conditions ||
            'Standard sequence continuation',
        scene_objective: previousScene?.objective || previousScene?.goal || '',
        ending_prose_snippet: previousSceneProseText
            ? previousSceneProseText.slice(-400)
            : 'No ending prose snippet available.'
    };

}

export function runInspectCurrentSceneDraft(
    args: Record<string, unknown>,
    ctx: LocalToolExecContext
): Record<string, unknown> {
    const { currentSceneProseText, currentSceneCritique, context } = ctx;
    if (context?.forceFullRewrite) {
        return {
            has_draft: false,
            message:
                'A mandatory full rewrite is underway. Prior draft is unavailable; generate prose completely fresh from the blueprint.'
        };
    }
    const draftText = currentSceneProseText || '';
    if (!draftText) {
        return {
            has_draft: false,
            message: 'No prior draft exists for this scene. This is an initial drafting pass.'
        };
    }
    const returnFull = args?.include_full_draft !== false;
    return {
        has_draft: true,
        word_count: draftText.split(/\s+/).filter(Boolean).length,
        prior_critique: currentSceneCritique || 'No prior review critique recorded.',
        draft: returnFull
            ? draftText
            : draftText.length > 2000
              ? draftText.slice(0, 1000) +
                '\n\n[... middle sections ...]\n\n' +
                draftText.slice(-1000)
              : draftText
    };

}
