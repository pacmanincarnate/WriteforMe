/**
 * @module domain/story/directiveCastResolver
 * Directive plan types, scene active cast resolution, modality hand canonicalization, and mandate helpers.
 */

import { STRUCTURAL_MODALITIES } from '@/config';
import type { CastMember, SceneBlueprint } from '@/types';
import { STOPWORDS, isSerializationPlaceholder, tokenMatch } from '@/utils';
import { resolveCharacter } from './entities';

export interface ActiveCastMember extends CastMember {
    details?: {
        aliases?: unknown[];
        history?: string;
        goals?: string;
        personality?: string;
        deep_profile?: string;
        [key: string]: unknown;
    };
}

export interface DirectiveLineEdit {
    find: string;
    replace: string;
}

export interface DirectiveActionDetails extends Record<string, unknown> {
    instructions?: string;
    find_text?: string;
    replace_text?: string;
    line_edits?: DirectiveLineEdit[];
    insert_at_idx?: number;
    key?: string;
    value?: string;
    to_sequence_idx?: string | number;
    target_sequence_idx?: string | number;
    target_seq_idx?: string | number;
    dominant_narrative_mode?: string;
    mode_override?: string;
}

export interface DirectiveActionItem {
    action_type: string;
    allow_protected?: boolean;
    allow_large_change?: boolean;
    target_act_idx: number;
    target_sequence_idx: number;
    target_seq_idx?: number;
    target_scene_idx: number | null;
    target_character_id: string | null;
    description: string;
    details: DirectiveActionDetails;
    skipped?: boolean;
    result?: unknown;
    [key: string]: unknown;
}

export interface DirectivePlan {
    evaluation: string;
    scope_kind: 'local' | 'arc' | string;
    consistency_notes: string;
    actions: DirectiveActionItem[];
    consistencyReview?: unknown;
}

/** Resolves the cast members present in a scene from explicit scene fields or blueprint prose mentions. */
export function getSceneActiveCast(
    scene: (SceneBlueprint & Record<string, unknown>) | null | undefined,
    mutableCast: ReadonlyArray<ActiveCastMember | null | undefined>
): ActiveCastMember[] {
    if (!scene) return [];
    const castList = (Array.isArray(mutableCast) ? mutableCast : []).filter(
        (c): c is ActiveCastMember => Boolean(c)
    );

    const flattenList = (val: unknown): Array<string | Record<string, unknown>> => {
        const items = Array.isArray(val) ? val : val ? [val] : [];
        const out: Array<string | Record<string, unknown>> = [];
        items.forEach((it) => {
            if (typeof it === 'string') {
                it.split(/[,;\n]+|(?:\band\b)/i)
                    .map((s) => s.trim().replace(/^-\s*/, ''))
                    .filter((x) => x && !isSerializationPlaceholder(x))
                    .forEach((x) => out.push(x));
            } else if (it && typeof it === 'object') {
                out.push(it as Record<string, unknown>);
            }
        });
        return out;
    };

    const castIds = flattenList(scene.cast_ids);
    const presNames = flattenList(scene.characters_present);

    const allIdentifiers = [...castIds, ...presNames];

    let activeCast = castList.filter((ch) => {
        const chName = (ch.name || '').trim().toLowerCase();
        const chId = (ch.id || '').trim().toLowerCase();
        const cAliases = (
            Array.isArray(ch.aliases)
                ? ch.aliases
                : Array.isArray(ch.details?.aliases)
                  ? ch.details.aliases
                  : []
        ).map((a) => String(a).trim().toLowerCase());

        return allIdentifiers.some((ident) => {
            if (!ident) return false;
            if (typeof ident === 'object') {
                if (ident === (ch as unknown)) return true;
                const iId = String(ident.id || '').trim().toLowerCase();
                const iName = String(ident.name || '').trim().toLowerCase();
                if (iId && chId && iId === chId) return true;
                if (iName && chName && iName === chName) return true;
                return false;
            }
            const cleanIdent = String(ident).trim().toLowerCase();
            if (chId && cleanIdent === chId) return true;
            if (chName && cleanIdent === chName) return true;
            if (cAliases.includes(cleanIdent)) return true;
            const resolved = resolveCharacter(cleanIdent, castList);
            if (!resolved) return false;
            if (resolved === ch) return true;
            const resId = String(resolved.id || '').trim().toLowerCase();
            const resName = String(resolved.name || '').trim().toLowerCase();
            return (
                (Boolean(resId && chId) && resId === chId) ||
                (Boolean(resName && chName) && resName === chName)
            );
        });
    });

    if (activeCast.length === 0) {
        const text =
            `${scene.title || ''} ${scene.pov_character || ''} ${String(scene.scene_events || '')} ${scene.objective || scene.goal || ''} ${String(scene.surface_activity || '')} ${String(scene.the_hinge_moment || '')}`.toLowerCase();

        activeCast = castList.filter((ch) => {
            if (!ch || !ch.name) return false;
            const cName = String(ch.name).trim().toLowerCase();
            const cAliases = (
                Array.isArray(ch.aliases)
                    ? ch.aliases
                    : Array.isArray(ch.details?.aliases)
                      ? ch.details.aliases
                      : []
            ).map((a) => String(a).trim().toLowerCase());
            if (tokenMatch(text, cName) || cAliases.some((a) => tokenMatch(text, a))) return true;
            const parts = cName.split(/\s+/);
            return parts.some((p) => p.length >= 2 && !STOPWORDS.has(p) && tokenMatch(text, p));
        });
    }

    if (activeCast.length === 0 && castList.length > 0) {
        activeCast = [castList[0]];
    }

    return activeCast;
}

/** Normalizes a modality hand value into up to 5 canonical structural modality names. */
export function canonicalizeModalityHand(
    rawHand: unknown,
    fallback: string[] = []
): string[] {
    const allModalities = Object.values(STRUCTURAL_MODALITIES || {}).map((m) => m.name);
    let items: string[] = [];
    if (Array.isArray(rawHand)) {
        items = rawHand.map((item) => String(item || '').trim()).filter(Boolean);
    } else if (typeof rawHand === 'string' && rawHand.trim()) {
        const trimmed = rawHand.trim();
        if (trimmed.startsWith('[')) {
            try {
                const parsed = JSON.parse(trimmed) as unknown;
                if (Array.isArray(parsed)) {
                    items = parsed.map((x) => String(x || '').trim()).filter(Boolean);
                }
            } catch {
                // Fall back to delimited split
            }
        }
        if (items.length === 0) {
            items = trimmed
                .split(/[,;\n]+/)
                .map((s) => s.trim().replace(/^-\s*/, ''))
                .filter(Boolean);
        }
    }

    const canonical: string[] = [];
    items.forEach((mStr) => {
        const clean = mStr.toLowerCase();
        const matched = allModalities.find(
            (am) =>
                am.toLowerCase() === clean ||
                am.toLowerCase().includes(clean) ||
                clean.includes(am.toLowerCase())
        );
        if (matched && !canonical.includes(matched)) canonical.push(matched);
        else if (!matched && allModalities.length === 0 && !canonical.includes(mStr)) {
            canonical.push(mStr);
        }
    });

    if (canonical.length > 0) return canonical.slice(0, 5);
    return Array.isArray(fallback) ? fallback : [];
}

/** Resolves `cast_ids` and `characters_present` from raw cast inputs. */
export function resolveSceneCastFields(
    rawCast: unknown,
    storyCast: ReadonlyArray<{ id?: string; name?: string }> = []
): { cast_ids: string[]; characters_present: string[] } {
    const parsedCast = Array.isArray(rawCast)
        ? rawCast
              .map((n) =>
                  typeof n === 'string'
                      ? n.trim()
                      : String((n as { name?: unknown } | null)?.name || n || '')
              )
              .filter(Boolean)
        : typeof rawCast === 'string'
          ? rawCast
                .split(/[,;\n]+/)
                .map((name) => name.trim())
                .filter(Boolean)
          : [];

    const castIds = parsedCast
        .map((name) => {
            const existing = (storyCast || []).find(
                (c) => (c.name || '').toLowerCase() === name.toLowerCase()
            );
            return existing?.id || name;
        })
        .filter(Boolean);

    const charactersPresent = castIds.map((id, idx) => {
        const char = (storyCast || []).find((c) => c.id === id);
        return char?.name || parsedCast[idx];
    });

    return { cast_ids: castIds, characters_present: charactersPresent };
}

/** Appends a future-mandate bullet line to an existing text block without duplicating identical text. */
export function appendPersistedMandate(
    existingText = '',
    mandateText = '',
    label = ''
): string {
    const cleanMandate = String(mandateText || '').trim();
    if (!cleanMandate) return String(existingText || '');
    const cleanLabel = String(label || '').trim();
    const line = `- **DIRECTIVE MANDATE${cleanLabel ? ` (${cleanLabel})` : ''}:** ${cleanMandate}`;
    const base = String(existingText || '').trim();
    if (!base) return line;
    if (base.toLowerCase().includes(cleanMandate.toLowerCase())) return base;
    return `${base}\n${line}`;
}
