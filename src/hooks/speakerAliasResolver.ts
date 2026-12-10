/**
 * @module hooks/speakerAliasResolver
 * Speaker-name resolution for voice management: window store access, canonical
 * speaker/alias collection (honorific-stripped), and cast-index lookup.
 */

import {
    resolveCastMemberForSpeaker,
    type VoiceCastMember
} from '@/domain/audio';
import { studioCacheStore, type AudioStore } from '@/services/storage';
import type { AudioStoryRecord, CollectSpeakerAliasesResult } from './voiceManagementTypes';

const getWindowStores = (): {
    audioStore?: AudioStore;
    studioCacheStore?: typeof studioCacheStore;
} => {
    if (typeof window === 'undefined') return {};
    return window as unknown as {
        audioStore?: AudioStore;
        studioCacheStore?: typeof studioCacheStore;
    };
};

/** Resolves all name variations and honorific-stripped aliases for a speaker/cast member. */
export function collectSpeakerAliases(
    speakerName: VoiceCastMember | string | null | undefined,
    activeStory: AudioStoryRecord | null | undefined
): CollectSpeakerAliasesResult {
    const rawSpk =
        typeof speakerName === 'object' && speakerName !== null
            ? String(speakerName.name || '').trim()
            : String(speakerName || '').trim();
    if (!rawSpk || rawSpk.toLowerCase() === 'narrator') {
        return {
            canonicalSpeaker: 'NARRATOR',
            matchedChar: null,
            aliases: ['Narrator', 'NARRATOR']
        };
    }

    const { found: matchedChar } = resolveCastMemberForSpeaker(speakerName, activeStory);
    const aliasSet = new Set<string>();
    const addAlias = (val: unknown) => {
        const s = String(val || '').trim();
        if (s) aliasSet.add(s);
    };

    addAlias(rawSpk);
    addAlias(matchedChar?.name);
    for (const a of Array.isArray(matchedChar?.aliases) ? matchedChar.aliases : []) addAlias(a);
    const details = matchedChar?.details as Record<string, unknown> | undefined;
    for (const a of Array.isArray(details?.aliases) ? details.aliases : []) addAlias(a);

    const honorificRx =
        /^(?:(?:Vice|Assistant|Deputy)\s+President|Dr\.?|Mr\.?|Mrs\.?|Ms\.?|Miss|Capt\.?|Captain|Det\.?|Detective|Cmdr\.?|Commander|Prof\.?|Professor|President|Lord|Lady|Sir|Dame|Senator|Agent|Officer|Sergeant|Sgt\.?|Major|General|Colonel|Lieutenant|Lt\.?|Rev\.?|Reverend|Father|Sister|Brother|Mother)\s+/i;
    for (const baseName of [rawSpk, matchedChar?.name].filter(Boolean)) {
        const trimmed = String(baseName).trim();
        const rawParts = trimmed.split(/\s+/).filter(Boolean);
        if (rawParts.length >= 2 && rawParts[0].length >= 2) {
            addAlias(rawParts[0]);
        }
        let stripped = trimmed;
        for (let p = 0; p < 2; p++) {
            stripped = stripped.replace(honorificRx, '').trim();
        }
        if (stripped && stripped !== trimmed) {
            addAlias(stripped);
        }
        const sParts = (stripped || trimmed).split(/\s+/).filter(Boolean);
        if (sParts.length >= 1 && sParts[0].length >= 2) {
            addAlias(sParts[0]);
        }
        if (sParts.length >= 2 && sParts[sParts.length - 1].length >= 3) {
            addAlias(sParts[sParts.length - 1]);
        }
    }

    return {
        canonicalSpeaker: String(matchedChar?.name || rawSpk).trim() || rawSpk,
        matchedChar: matchedChar || null,
        aliases: Array.from(aliasSet)
    };
}

export function findCastIndexForChar(
    castList: VoiceCastMember[],
    char: VoiceCastMember | string
): number {
    const charObj = typeof char === 'object' && char !== null ? char : null;
    const charName = charObj ? charObj.name || '' : String(char || '');
    return (castList || []).findIndex(
        (c) =>
            Boolean(c) &&
            ((Boolean(c.id) && Boolean(charObj?.id) && c.id === charObj?.id) ||
                (Boolean(c.name) &&
                    Boolean(charName) &&
                    String(c.name).toLowerCase() === charName.toLowerCase()))
    );
}

export { getWindowStores };
