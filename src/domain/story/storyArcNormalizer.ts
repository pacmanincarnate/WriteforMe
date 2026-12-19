/**
 * @module domain/story/storyArcNormalizer
 * Story arc entry interfaces and raw-object normalization with canonical thread synthesis.
 */

import { DEFAULT_STORY_FORM } from '@/config/storyForms';
import type { CastEntityLike } from '@/domain/continuity/castMemberMatching';
import type { StoryForm } from '@/types';
import { type NormalizedSecretEntry, normalizeSecretVault } from './clues';

export interface CharacterArcEntry {
    char_id: string;
    corner_role: string;
    web_pressure: string;
    description: string;
    lie_believed: string;
    truth_needed: string;
    arc_catalyst: string;
}

export interface NarrativeThreadEntry {
    id: string;
    name: string;
    description: string;
    collision_tradeoff?: string;
}

export interface NormalizedStoryArc {
    starting_value_state: string;
    ending_value_state: string;
    major_surprises_and_twists: string;
    core_thematic_argument: string;
    inciting_incident: string;
    counterforce_engine?: string;
    foundational_payoffs?: string;
    secret_vault: NormalizedSecretEntry[];
    character_arcs: CharacterArcEntry[];
    threads: NarrativeThreadEntry[];
}

/** Normalizes a raw Story Arc object or parsed JSON payload into canonical fields and repairs missing threads. */
export function normalizeStoryArcObject(
    storyArc: Record<string, unknown>,
    _rawText = '',
    form: StoryForm = DEFAULT_STORY_FORM,
    cast?: readonly CastEntityLike[]
): NormalizedStoryArc {
    void _rawText;
    const global = ((storyArc.global_arc || storyArc.globalArc || storyArc) as Record<string, unknown>) || {};
    const coreThematic =
        global.core_thematic_argument ||
        global.thematic_argument ||
        global.thematic_thesis ||
        global.theme ||
        storyArc.core_thematic_argument ||
        '';
    const startVal =
        global.starting_value_state ||
        global.starting_state ||
        global.initial_value_state ||
        storyArc.starting_value_state ||
        '';
    const endVal =
        global.ending_value_state ||
        global.ending_state ||
        global.final_value_state ||
        storyArc.ending_value_state ||
        '';
    const inciting =
        global.inciting_incident ||
        global.inciting_event ||
        global.catalyst ||
        storyArc.inciting_incident ||
        '';
    const twists =
        global.major_surprises_and_twists ||
        global.twists_and_surprises ||
        global.reversals ||
        global.surprises_and_twists ||
        storyArc.major_surprises_and_twists ||
        '';
    const counterforce = global.counterforce_engine || storyArc.counterforce_engine || '';
    const payoffs = global.foundational_payoffs || storyArc.foundational_payoffs || '';

    const rawArcs = storyArc.character_arcs || storyArc.characterArcs || storyArc.arcs || [];
    const charArcs: CharacterArcEntry[] = Array.isArray(rawArcs)
        ? rawArcs.map((item, idx) => {
              const a = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
              return {
                  char_id: String(a.char_id || a.character_id || a.name || a.character || `C${idx + 1}`),
                  corner_role: String(a.corner_role || a.role || ''),
                  web_pressure: String(a.web_pressure || a.pressure || a.four_corner_pressure || ''),
                  description: String(
                      a.arc_description ||
                          a.description ||
                          a.desc ||
                          a.summary ||
                          a.journey ||
                          'Internal psychological shift confronting personal flaws.'
                  ),
                  lie_believed: String(a.lie_believed || a.lie || a.safety_habit || ''),
                  truth_needed: String(a.truth_needed || a.truth || ''),
                  arc_catalyst: String(a.arc_catalyst || a.catalyst || '')
              };
          })
        : [];

    const rawThreads =
        storyArc.threads || storyArc.narrative_threads || storyArc.narrativeThreads || storyArc.plot_threads || [];
    const threads: NarrativeThreadEntry[] = Array.isArray(rawThreads)
        ? rawThreads.map((item, idx) => {
              const t = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
              const tradeoff = t.collision_tradeoff ? String(t.collision_tradeoff) : '';
              return {
                  id: String(t.id || t.thread_id || `T${idx + 1}`),
                  name: String(t.name || t.thread_name || t.title || `Thread ${idx + 1}`),
                  description: String(
                      t.description ||
                          t.desc ||
                          t.summary ||
                          `Narrative thread exploring ${t.name || 'story stakes'}.`
                  ),
                  ...(tradeoff ? { collision_tradeoff: tradeoff } : {})
              };
          })
        : [];

    if (threads.length < 2) {
        const existingIds = new Set(threads.map((t) => String(t.id).toUpperCase()));
        const synthesized: NarrativeThreadEntry[] = [
            {
                id: 'T1',
                name: 'Main Plot Thread (A-Story)',
                description: inciting
                    ? `External narrative arc catalyzed by: ${inciting}.`
                    : 'Central external conflict driving the main plot.'
            },
            {
                id: 'T2',
                name: 'Relationship / Thematic Mirror (B-Story)',
                description: coreThematic
                    ? `Relationship dynamic testing: "${coreThematic}".`
                    : 'Subplot mirroring the external conflict.'
            },
            {
                id: 'T3',
                name: 'Internal Transformation (C-Story)',
                description:
                    startVal && endVal
                        ? `Protagonist's shift from "${startVal}" to "${endVal}".`
                        : "Protagonist's psychological transformation."
            }
        ];
        for (const synth of synthesized) {
            if (threads.length >= 3) break;
            if (!existingIds.has(synth.id)) {
                threads.push(synth);
                existingIds.add(synth.id);
            }
        }
    }

    return {
        starting_value_state: typeof startVal === 'string' ? startVal : JSON.stringify(startVal),
        ending_value_state: typeof endVal === 'string' ? endVal : JSON.stringify(endVal),
        major_surprises_and_twists: typeof twists === 'string' ? twists : JSON.stringify(twists),
        core_thematic_argument:
            typeof coreThematic === 'string' ? coreThematic : JSON.stringify(coreThematic),
        inciting_incident: typeof inciting === 'string' ? inciting : JSON.stringify(inciting),
        ...(counterforce ? { counterforce_engine: typeof counterforce === 'string' ? counterforce : JSON.stringify(counterforce) } : {}),
        ...(payoffs ? { foundational_payoffs: typeof payoffs === 'string' ? payoffs : JSON.stringify(payoffs) } : {}),
        secret_vault: normalizeSecretVault(storyArc.secret_vault || storyArc.secrets || [], {
            majorSurprisesAndTwists: typeof twists === 'string' ? twists : '',
            characterArcs: charArcs,
            incitingIncident: typeof inciting === 'string' ? inciting : '',
            form,
            cast
        }),
        character_arcs: charArcs,
        threads
    };
}
