/**
 * @module config/narrativeModeGuidance
 * Narrative mode shared guardrails, legacy ID redirection, dropdown grouping,
 * scene-mode inference, and structural modality hand formatting.
 */

import {
    LEGACY_NARRATIVE_MODE_REDIRECTS,
    NARRATIVE_MODES,
    NARRATIVE_MODE_CATEGORIES,
    STRUCTURAL_MODALITIES,
    type NarrativeModeDefinition,
    type SceneModeInferenceInput
} from './narrativeModeRegistry';

/**
 * Resolves a stored or LLM-emitted narrative mode ID, redirecting retired built-in IDs
 * (`CATHARTIC_INTIMACY`, `ORGANIC_EXPOSITION`, `REVELATION`) to their modern counterparts.
 */
export function resolveNarrativeModeId(
    modeId: string | null | undefined,
    availableModes?: Record<string, unknown> | null
): string {
    const raw = String(modeId || '').trim();
    if (!raw) return 'BASELINE_NEUTRAL';
    if (availableModes && Object.prototype.hasOwnProperty.call(availableModes, raw)) {
        return raw;
    }
    const redirected = LEGACY_NARRATIVE_MODE_REDIRECTS[raw];
    if (redirected) {
        if (
            !availableModes ||
            Object.keys(availableModes).length === 0 ||
            Object.prototype.hasOwnProperty.call(availableModes, redirected)
        ) {
            return redirected;
        }
    }
    return raw;
}

/**
 * Groups narrative mode keys by category in canonical matrix order for `<optgroup>` dropdowns.
 * Falls back to `hasCategories: false` when callers pass minimal mode maps without `category`.
 */
export function groupNarrativeModesForSelect(allNarrativeModes: Record<string, unknown>): {
    grouped: Array<{ category: string; keys: string[] }>;
    uncategorized: string[];
    hasCategories: boolean;
} {
    const keys = Object.keys(allNarrativeModes || {});
    const buckets = new Map<string, string[]>();
    const uncategorized: string[] = [];
    let hasCategories = false;

    for (const cat of NARRATIVE_MODE_CATEGORIES) {
        buckets.set(cat, []);
    }

    for (const key of keys) {
        const entry = allNarrativeModes[key] as { category?: unknown } | null | undefined;
        const cat = entry && typeof entry.category === 'string' ? entry.category.trim() : '';
        if (cat) {
            hasCategories = true;
            const list = buckets.get(cat) || [];
            list.push(key);
            buckets.set(cat, list);
        } else {
            uncategorized.push(key);
        }
    }

    const grouped: Array<{ category: string; keys: string[] }> = [];
    for (const [category, catKeys] of buckets.entries()) {
        if (catKeys.length > 0) {
            grouped.push({ category, keys: catKeys });
        }
    }

    return { grouped, uncategorized, hasCategories };
}

/** Infers the dominant narrative mode key from scene metadata and modality hand. */
export function inferNarrativeModeForScene(
    scene: SceneModeInferenceInput | null | undefined,
    availableModes: Record<string, NarrativeModeDefinition> | null = null
): string {
    if (!scene) return 'BASELINE_NEUTRAL';
    const winModes =
        typeof window !== 'undefined'
            ? (window as unknown as { NARRATIVE_MODES?: Record<string, NarrativeModeDefinition> })
                  .NARRATIVE_MODES
            : undefined;
    const modes = availableModes || winModes || NARRATIVE_MODES;
    const canUse = (candidate: string): boolean => !modes || Boolean(modes[candidate]);
    const text =
        `${scene.title || ''} ${scene.goal || ''} ${scene.objective || ''} ${scene.scene_events || ''} ${scene.atmospheric_overview || ''} ${(Array.isArray(scene.modality_hand) ? scene.modality_hand : []).join(' ')}`.toLowerCase();

    if (modes) {
        for (const [key, modeObj] of Object.entries(modes)) {
            if (key === 'BASELINE_NEUTRAL') continue;
            const keyClean = key.toLowerCase().replace(/_/g, ' ');
            if (
                keyClean.length > 3 &&
                new RegExp(`\\b${keyClean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text)
            ) {
                return key;
            }
            if (modeObj && (modeObj.name || modeObj.title)) {
                const nameClean = String(modeObj.name || modeObj.title).toLowerCase();
                if (
                    nameClean.length > 3 &&
                    new RegExp(`\\b${nameClean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text)
                ) {
                    return key;
                }
            }
        }
    }

    if (
        canUse('MONTAGE_SUMMARY') &&
        /\b(?:montage|time skip|weeks pass|months pass|days pass|seasons? pass|passing weeks|over the next few weeks|iterative training|long journey across)\b/i.test(
            text
        )
    ) {
        return 'MONTAGE_SUMMARY';
    }
    if (
        canUse('INTIMACY_COORDINATOR') &&
        /\b(?:intimacy coordinator|physical intimacy|sensual intimacy|lovemaking|make love|making love|(?:have|has|having|had) sex|sex scene|sleeps? together|into bed together|undress\w*|consensual intimacy|carnal|passionate night)\b/i.test(
            text
        )
    ) {
        return 'INTIMACY_COORDINATOR';
    }
    if (
        canUse('KINETIC_ACTION') &&
        /\b(?:kinetic action|fight|fighting|combat|battle|flee|chase|pursuit|sprint|assault|strike|striking|shoot|shooting|gunfire|ambush|explosion|breach|accelerated physicality)\b/i.test(
            text
        )
    ) {
        return 'KINETIC_ACTION';
    }
    if (
        canUse('BUILDING_ROMANCE') &&
        /\b(?:romance|romantic|attraction|yearning|kiss|kissing|intimate|intimacy|slow burn|chemistry|tender|desire|longing|flirt|flirting)\b/i.test(
            text
        )
    ) {
        return 'BUILDING_ROMANCE';
    }
    if (
        canUse('LIGHTHEARTED') &&
        /\b(?:comedy|humor|banter|lighthearted|whimsical|laughter|playful|absurd|mischief|playful escalation)\b/i.test(
            text
        )
    ) {
        return 'LIGHTHEARTED';
    }
    if (
        canUse('QUIET_SLICE_OF_LIFE') &&
        /\b(?:slice of life|daily routine|ordinary routine|mundane errand|calm breather|domestic normalcy|sharing a meal|lazy afternoon|market stroll|quiet domesticity)\b/i.test(
            text
        )
    ) {
        return 'QUIET_SLICE_OF_LIFE';
    }
    if (
        canUse('COVER_AND_BLUFF') &&
        /\b(?:bluff|bluffing|undercover|fragile cover|maintain\w* cover|blown cover|disguise|impersonat\w*|alibi|high-stakes lie|deceiv\w*|conning|poker face)\b/i.test(
            text
        )
    ) {
        return 'COVER_AND_BLUFF';
    }
    if (
        canUse('ALTERED_STATE') &&
        /\b(?:altered state|fever dream|hallucinat\w*|deliri\w*|intoxicat\w*|drunk\w*|drugged|panic spiral|concuss\w*|trance|nightmare|dissociat\w*|vertigo)\b/i.test(
            text
        )
    ) {
        return 'ALTERED_STATE';
    }
    if (
        canUse('CRAFT_AND_PROCESS') &&
        /\b(?:craft and process|surgery|surgical|forging|blacksmith\w*|repairing|lockpick\w*|rewir\w*|calibrat\w*|disarm\w* the|decrypt\w*|hacking|tinkering|craftsmanship|fabricat\w*|alchem\w*|shared craft)\b/i.test(
            text
        )
    ) {
        return 'CRAFT_AND_PROCESS';
    }
    if (
        canUse('SOCIAL_INTRIGUE') &&
        /\b(?:social intrigue|court politics|gala|ballroom|banquet|etiquette|high society|diplomatic reception|salon|polite mask\w*|courtly|whispered alliances)\b/i.test(
            text
        )
    ) {
        return 'SOCIAL_INTRIGUE';
    }
    if (
        canUse('EMOTIONAL_RUPTURE') &&
        /\b(?:emotional rupture|rupture|breakup|break up|blowup|blow-up|screaming match|betrayal|shouting match|lash\w* out|raw confrontation|falling out|bitter fight)\b/i.test(
            text
        )
    ) {
        return 'EMOTIONAL_RUPTURE';
    }
    if (
        canUse('WONDER_AND_DISCOVERY') &&
        /\b(?:wonder|sense of wonder|awe|breakthrough|marvel\w*|astonish\w*|first contact|shared discovery|shared craft and curiosity|exhilarat\w*|discovery of)\b/i.test(
            text
        )
    ) {
        return 'WONDER_AND_DISCOVERY';
    }
    if (
        canUse('VERBAL_SPARRING') &&
        /\b(?:sparring|argument|interrogat\w*|debate|negotiat\w*|confront|clash of words|inquiry|cross-examin\w*|accuse|accusation|standoff|bicker)\b/i.test(
            text
        )
    ) {
        return 'VERBAL_SPARRING';
    }
    if (
        canUse('PROCEDURAL_MYSTERY') &&
        /\b(?:mystery|investigat\w*|clue|clues|evidence|deduct\w*|forensic|crime scene|anomaly|puzzle|unravel|autopsy|inspect)\b/i.test(
            text
        )
    ) {
        return 'PROCEDURAL_MYSTERY';
    }
    if (
        canUse('RELATIONAL') &&
        /\b(?:relational|bond|friendship|platonic|allies|family|reunion|camaraderie|confide|trust|partner|partnering|comforting|vulnerability drop|warm rapport)\b/i.test(
            text
        )
    ) {
        return 'RELATIONAL';
    }
    if (
        canUse('ATMOSPHERIC_SUSPENSE') &&
        /\b(?:suspense|stealth|dread|stalk\w*|paranoia|creeping threat|pursuer|lurk|lurking|infiltrat\w*|ambush|hunted|closing in)\b/i.test(
            text
        )
    ) {
        return 'ATMOSPHERIC_SUSPENSE';
    }
    if (
        canUse('GRAND_SCALE') &&
        /\b(?:grand scale|scale|fleet|army|troop|troops|invasion|crowd|spectacle|monumental|mass evacuation|siege|colossal|masses|orbital docking)\b/i.test(
            text
        )
    ) {
        return 'GRAND_SCALE';
    }
    if (
        canUse('UNCERTAINTY') &&
        /\b(?:uncertainty|lost in the dark|disoriented|uncomprehend\w*|incomprehensible|void|bizarre|unknown|groping|perplex\w*|contradictory clues|impasse|dead end)\b/i.test(
            text
        )
    ) {
        return 'UNCERTAINTY';
    }
    if (
        canUse('REFLECTION') &&
        /\b(?:reflect|reflection|grief|mourn|mourning|aftermath|trauma|loss|quiet|contemplat\w*|coping|remorse|sorrow|solitary)\b/i.test(
            text
        )
    ) {
        return 'REFLECTION';
    }
    if (
        canUse('ENVIRONMENTAL_IMMERSION') &&
        /\b(?:environment|immersion|landscape|explor\w*|ruins|arrival|wilderness|streets of|city|weather|terrain|travel|vista)\b/i.test(
            text
        )
    ) {
        return 'ENVIRONMENTAL_IMMERSION';
    }
    if (
        canUse('MORAL_DILEMMA') &&
        /\b(?:dilemma|moral|agoniz\w*|sacrifice|impossible choice|divided loyalty|ethics|ethical choice|conscience|wager)\b/i.test(
            text
        )
    ) {
        return 'MORAL_DILEMMA';
    }
    if (
        canUse('WORLD_BUILDING') &&
        /\b(?:world-building|world building|lore|history|culture|customs|tradition|ritual|mythology|ancient)\b/i.test(
            text
        )
    ) {
        return 'WORLD_BUILDING';
    }

    return 'BASELINE_NEUTRAL';
}

/** Formats a scene's structural modality hand into prompt instructions. */
export function formatModalityHand(
    modalityHand: string[] = [],
    options: { proseMode?: boolean } = {}
): string {
    if (!Array.isArray(modalityHand) || modalityHand.length === 0) {
        return 'No specific modality hand assigned.';
    }
    const proseMode = options.proseMode === true;
    return modalityHand
        .map((modKey) => {
            const cleanKey = String(modKey).trim().toUpperCase().replace(/[\s-]+/g, '_');
            const m =
                STRUCTURAL_MODALITIES[cleanKey] ||
                Object.values(STRUCTURAL_MODALITIES).find(
                    (sm) => sm.name.toLowerCase() === String(modKey).toLowerCase()
                );
            if (m) {
                return proseMode
                    ? `- ${m.name}: ${m.instruction}`
                    : `- [${m.category}: ${m.name}]: ${m.instruction}`;
            }
            if (proseMode) {
                const label = String(modKey).trim().replace(/_/g, ' ').toLowerCase();
                return `- ${label}: Weave this dynamic organically into the scene’s tension.`;
            }
            return `- [Structural Movement: ${modKey}]: Weave this distinct structural mode to drive dynamic narrative friction.`;
        })
        .join('\n');
}
