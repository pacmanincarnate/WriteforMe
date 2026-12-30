/**
 * @module domain/story/scenePromptSections
 * Section formatters for Scene Agent context: compact scene styles catalog,
 * blind-until-reveal secret briefings, and plain holder-aware knowledge states.
 */

import type { NarrativeModeDefinition } from '@/config';
import { ensureEpistemicGraph } from '@/domain/continuity/epistemicGraph';
import { normalizeEntityId } from '@/domain/continuity/entityIds';
import { selectActivePropositionsForPrompt } from '@/domain/continuity/epistemicPropositionSelection';
import { isBeliefActiveAt } from '@/domain/continuity/ledgerCoordinates';
import { textTellsSecret } from '@/domain/continuity/secretScrub';
import type { ContinuityStoryState } from '@/domain/continuity/ledgerTypes';
import type { EpistemicGraph } from '@/domain/continuity/epistemicGraphTypes';
import { fairPlayLedgerForVaultSecret, isHiddenThisBook } from '@/domain/series';
import type { ActSetupPayoffItem, CastMember, Story, StoryForm } from '@/types';
import { escapeXml, stripXmlTags } from '@/utils';
import { getRevealSeq, scrubSecretCleanly } from './sequencePromptSections';
import { parseStructuredGenre, parseStructuredStyle, parseStructuredTone } from './storyStyleBlocks';

const str = (val: unknown): string =>
    typeof val === 'string' ? val.trim() : val == null ? '' : String(val).trim();

/** Builds `<overall_story_information>`, `<genre_classification>`, and `<tone_and_atmosphere>` for the Scene Agent. */
export function formatSceneStoryFoundationXml(
    story: Partial<Story> & Record<string, unknown>
): { overallInfoXml: string; genreXml: string; toneXml: string } {
    const startVal = str(story.starting_value_state);
    const endVal = str(story.ending_value_state);
    const valueArc = startVal || endVal ? `${startVal || 'Opening state'} -> ${endVal || 'Closing state'}` : '';
    const infoLines = [
        str(story.concept) ? `<concept>${str(story.concept)}</concept>` : '',
        str(story.heart_of_the_dilemma)
            ? `<heart_of_the_dilemma>${str(story.heart_of_the_dilemma)}</heart_of_the_dilemma>`
            : '',
        str(story.core_thematic_argument)
            ? `<core_thematic_argument>${str(story.core_thematic_argument)}</core_thematic_argument>`
            : '',
        valueArc ? `<value_arc>${valueArc}</value_arc>` : '',
        str(story.status_quo)
            ? `<opening_status_quo>${str(story.status_quo)}</opening_status_quo>`
            : ''
    ].filter(Boolean);
    const overallInfoXml =
        infoLines.length > 0
            ? `<overall_story_information>\n${infoLines.join('\n')}\n</overall_story_information>`
            : '';

    const styleObj = ((story.style as Record<string, unknown> | undefined) || {}) as Record<
        string,
        unknown
    >;
    const parsedGenre = parseStructuredGenre(styleObj.genre_raw || styleObj.genre, styleObj);
    const parsedTone = parseStructuredTone(styleObj.tone_raw || styleObj.mood, styleObj);
    const parsedStyle = parseStructuredStyle(styleObj.style_raw || styleObj.writing_guide, styleObj);
    const primaryEngine =
        parsedGenre.primaryEngine || (styleObj.genre ? stripXmlTags(String(styleObj.genre)) : 'Fiction');
    const genreXml = `<genre_classification>
  <primary_engine>${primaryEngine}</primary_engine>
  <played_straight>${parsedGenre.playedStraight || 'Standard genre conventions'}</played_straight>
  <ruthlessly_subverted>${parsedGenre.ruthlesslySubverted || 'Subvert predictable clichés'}</ruthlessly_subverted>
  <boundaries>${parsedGenre.boundaries || 'No arbitrary immersion breaks'}</boundaries>
</genre_classification>`;

    const triangulation =
        parsedTone.authorialTriangulation ||
        (styleObj.mood ? stripXmlTags(String(styleObj.mood)) : 'Evocative and grounded');
    const sensory = str(parsedTone.sensoryDirective);
    const povNote = str(styleObj.pov_note);
    const povLabel = str(styleObj.pov);
    const authorialPersona = str(
        story.synthesized_authorial_persona || styleObj.synthesized_authorial_persona
    );
    const pacingRules = str(
        story.genre_pacing_and_dialogue_rules || styleObj.genre_pacing_and_dialogue_rules
    );
    const proseRhythm = [str(parsedStyle.syntacticRhythm), str(parsedStyle.thematicLexicon)]
        .filter(Boolean)
        .join(' ');
    const toneXml = `<tone_and_atmosphere>
  <authorial_triangulation>${triangulation}</authorial_triangulation>${sensory ? `\n  <sensory_directive>${sensory}</sensory_directive>` : ''}${authorialPersona ? `\n  <authorial_persona>${escapeXml(authorialPersona)}</authorial_persona>` : ''}${proseRhythm ? `\n  <prose_rhythm>${escapeXml(proseRhythm)}</prose_rhythm>` : ''}${pacingRules ? `\n  <pacing_and_dialogue_rules>${escapeXml(pacingRules)}</pacing_and_dialogue_rules>` : ''}${povNote ? `\n  <pov_directive>${povLabel ? `${escapeXml(povLabel)} — ` : ''}${escapeXml(povNote)}</pov_directive>` : ''}
</tone_and_atmosphere>`;

    return { overallInfoXml, genreXml, toneXml };
}

/** Compact 1-line-per-style catalog for the Scene Agent and Bridge Scene Generator. */
export function formatCompactSceneStylesCatalog(
    allNarrativeModes: Record<string, NarrativeModeDefinition>
): string {
    const entries = Object.values(allNarrativeModes)
        .map((m) => {
            const mRec = m as unknown as Record<string, unknown>;
            const name = str(mRec.name) || str(mRec.title) || m.id;
            const categoryAttr = mRec.category
                ? ` category="${escapeXml(str(mRec.category))}"`
                : '';
            const oneLineContext = str(m.context).replace(/\s+/g, ' ').trim();
            const boundary = str(m.boundaryNote || mRec.boundary_note).replace(/\s+/g, ' ').trim();
            return `  <style id="${escapeXml(m.id)}" name="${escapeXml(name)}"${categoryAttr}>${escapeXml(oneLineContext)}${boundary ? ` Boundary: ${escapeXml(boundary)}` : ''}</style>`;
        })
        .join('\n');
    return `<scene_styles_catalog>\n${entries}\n</scene_styles_catalog>`;
}

/**
 * Renders `<secret_briefing>` for a single sequence `seqNum`:
 * - Unrevealed / later-book secrets show ONLY `<active_cover_realities>` and `<seeds_due_this_sequence>`.
 * - Secrets scheduled for reveal in `seqNum` show `<reveals_due_now>` with `<seeds_already_planted>`.
 */
export function formatSecretBriefingForScene(
    story: Partial<Story> & Record<string, unknown>,
    form: StoryForm,
    seqNum: number,
    seqIdx: number
): string {
    const allVault = Array.isArray(story.secret_vault)
        ? (story.secret_vault as Array<Record<string, unknown>>)
        : [];
    const activeSecrets = allVault.filter(
        (sec) => sec && str(sec.status).toLowerCase() !== 'revealed'
    );
    if (activeSecrets.length === 0) return '';

    const coverBlocks: string[] = [];
    const revealBlocks: string[] = [];
    const allSequences = Array.isArray(story.sequences)
        ? (story.sequences as Array<Record<string, unknown>>)
        : [];
    const scenesMap = (story.scenes || {}) as Record<string, Array<Record<string, unknown>>>;

    for (const sec of activeSecrets) {
        const secId = str(sec.id || sec.title);
        const hiddenThisBook = isHiddenThisBook(
            sec as Parameters<typeof isHiddenThisBook>[0],
            story as Partial<Story>
        );
        const revealSeq = getRevealSeq(sec, form);
        const coverObj = (sec.cover_story as Record<string, unknown> | undefined) || {};
        const publicCover = str(
            sec.public_cover_story ||
                coverObj.public_belief ||
                coverObj.public_story ||
                (typeof sec.cover_story === 'string' ? sec.cover_story : '')
        );
        const rawConcealedFrom = sec.concealed_from_characters ?? sec.concealed_from;
        const concealedFrom = Array.isArray(rawConcealedFrom)
            ? rawConcealedFrom.map(str).filter(Boolean).join(', ')
            : str(rawConcealedFrom);
        const rawKnownBy = sec.known_by_characters ?? sec.known_by;
        const knownBy = Array.isArray(rawKnownBy)
            ? rawKnownBy.map(str).filter(Boolean).join(', ')
            : str(rawKnownBy);
        const clues = Array.isArray(sec.clue_schedule)
            ? (sec.clue_schedule as Array<Record<string, unknown>>)
            : [];

        if (hiddenThisBook || seqNum < revealSeq) {
            const dueSeeds = clues
                .filter((cl) => {
                    const sn = Number(cl.sequence_number || cl.sequence || 0);
                    return sn === seqNum && Boolean(str(cl.behavioral_directive));
                })
                .map((cl) => {
                    const obs = str(cl.behavioral_directive);
                    const benign = str(cl.benign_reason);
                    return `      <seed_to_plant>
        <observable_moment>${escapeXml(obs)}</observable_moment>${benign ? `\n        <ordinary_explanation>${escapeXml(benign)}</ordinary_explanation>` : ''}
      </seed_to_plant>`;
                })
                .join('\n');

            if (publicCover || dueSeeds || !hiddenThisBook) {
                coverBlocks.push(`  <cover_story id="${escapeXml(secId)}">
    <cover_reality>${escapeXml(publicCover || 'Characters operate under ordinary surface assumptions.')}</cover_reality>${concealedFrom ? `\n    <who_believes_this>${escapeXml(concealedFrom)}</who_believes_this>` : ''}${dueSeeds ? `\n    <seeds_due_this_sequence>\n${dueSeeds}\n    </seeds_due_this_sequence>` : ''}
  </cover_story>`);
            }
        } else if (seqNum === revealSeq) {
            const plantedFromPrevSeqs = allSequences
                .slice(0, seqIdx)
                .flatMap((prev) => {
                    const items = Array.isArray(prev?.setups_and_payoffs)
                        ? (prev.setups_and_payoffs as ActSetupPayoffItem[])
                        : [];
                    return items
                        .filter(
                            (sp) =>
                                sp &&
                                sp.kind === 'plant' &&
                                (!sp.target_id ||
                                    sp.target_id.toLowerCase() === secId.toLowerCase() ||
                                    sp.target_id.toLowerCase() === str(sec.title).toLowerCase())
                        )
                        .map(
                            (sp) =>
                                `      <planted_seed sequence="${prev.number ?? '?'}">${escapeXml(sp.detail)}${sp.benign_cover ? ` (Cover believed: ${escapeXml(sp.benign_cover)})` : ''}</planted_seed>`
                        );
                });

            const plantedFromPrevScenes: string[] = [];
            for (let pIdx = 0; pIdx < seqIdx; pIdx++) {
                const pScenes = scenesMap[String(pIdx)] || [];
                for (const pScene of pScenes) {
                    const commitments = Array.isArray(pScene?.plot_commitments)
                        ? pScene.plot_commitments
                        : typeof pScene?.plot_commitments === 'string' && pScene.plot_commitments.trim()
                          ? [pScene.plot_commitments]
                          : [];
                    for (const pc of commitments) {
                        const pcText =
                            typeof pc === 'object' && pc !== null
                                ? `${str((pc as Record<string, unknown>).description)} ${str((pc as Record<string, unknown>).exact_terms)}`.trim()
                                : str(pc);
                        if (!pcText) continue;
                        const matchesTarget =
                            pcText.toLowerCase().includes(secId.toLowerCase()) ||
                            (str(sec.title) && pcText.toLowerCase().includes(str(sec.title).toLowerCase())) ||
                            clues.some((cl) => {
                                const dir = str(cl.behavioral_directive).toLowerCase();
                                return dir.length >= 12 && pcText.toLowerCase().includes(dir.slice(0, 18));
                            });
                        if (matchesTarget) {
                            plantedFromPrevScenes.push(
                                `      <planted_scene_seed scene="${escapeXml(str(pScene.number || `${pIdx + 1}`))}">${escapeXml(pcText)}</planted_scene_seed>`
                            );
                        }
                    }
                }
            }

            const scheduledPriorClues = clues
                .filter((cl) => Number(cl.sequence_number || cl.sequence || 0) < revealSeq && str(cl.behavioral_directive))
                .map(
                    (cl) =>
                        `      <scheduled_clue sequence="${cl.sequence_number || cl.sequence || '?'}">${escapeXml(str(cl.behavioral_directive))}</scheduled_clue>`
                );

            const priorBookLedger = fairPlayLedgerForVaultSecret(
                story as Partial<Story>,
                sec as Parameters<typeof fairPlayLedgerForVaultSecret>[1]
            );
            const priorBookClues = priorBookLedger
                ? `      <prior_book_clues>${escapeXml(priorBookLedger)}</prior_book_clues>`
                : '';

            const plantedSeedsBody = [
                priorBookClues,
                ...plantedFromPrevSeqs,
                ...plantedFromPrevScenes,
                ...scheduledPriorClues
            ]
                .filter(Boolean)
                .join('\n');

            revealBlocks.push(`  <scheduled_reveal id="${escapeXml(secId)}" reveal_in_sequence="${revealSeq}">
    <title>${escapeXml(str(sec.title))}</title>
    <hidden_truth>${escapeXml(str(sec.truth))}</hidden_truth>${publicCover ? `\n    <cover_story_overturned>${escapeXml(publicCover)}</cover_story_overturned>` : ''}${knownBy ? `\n    <who_knew>${escapeXml(knownBy)}</who_knew>` : ''}${concealedFrom ? `\n    <who_learns>${escapeXml(concealedFrom)}</who_learns>` : ''}${str(sec.climax_impact) ? `\n    <climax_impact>${escapeXml(str(sec.climax_impact))}</climax_impact>` : ''}${plantedSeedsBody ? `\n    <seeds_already_planted>\n${plantedSeedsBody}\n    </seeds_already_planted>` : ''}
  </scheduled_reveal>`);
        }
    }

    if (coverBlocks.length === 0 && revealBlocks.length === 0) return '';
    return `<secret_briefing>
${coverBlocks.length > 0 ? `<active_cover_realities>\n${coverBlocks.join('\n')}\n</active_cover_realities>\n` : ''}${revealBlocks.length > 0 ? `<reveals_due_now>\n${revealBlocks.join('\n')}\n</reveals_due_now>` : ''}
</secret_briefing>`;
}

function stanceToPlainEnglish(stance: string): string {
    const s = str(stance).toUpperCase();
    if (s === 'BELIEVES_TRUE') return 'knows';
    if (s === 'SUSPECTS_TRUE') return 'suspects';
    if (s === 'DOUBTS') return 'doubts';
    if (s === 'BELIEVES_FALSE') return 'disbelieves';
    return 'unaware';
}

/**
 * Formats non-secret emergent story facts and character beliefs in plain literary craft language.
 */
export function formatWhatCharactersKnowXml(
    story: Partial<Story> & Record<string, unknown>,
    activeCastInSeq: Array<CastMember & Record<string, unknown>>,
    unrevealedSecrets: ReadonlyArray<Record<string, unknown>>,
    castNames: readonly string[],
    targetCoord?: string
): string {
    const epGraph: EpistemicGraph = ensureEpistemicGraph(story as ContinuityStoryState);
    const props = selectActivePropositionsForPrompt(epGraph, activeCastInSeq, {
        limit: 15,
        includeRootLies: false,
        excludeSecrets: true,
        ...(targetCoord ? { targetCoord, strictBefore: true } : {})
    });
    if (props.length === 0) return '';

    const castLookup = new Map<string, string>();
    activeCastInSeq.forEach((c) => {
        if (c.id) castLookup.set(normalizeEntityId(c.id), str(c.name));
        if (c.name) castLookup.set(normalizeEntityId(c.name), str(c.name));
    });

    const lines: string[] = [];
    for (const p of props) {
        const rawClaim = str(p.claim_text);
        if (!rawClaim) continue;
        if (
            unrevealedSecrets.some((sec) => {
                const truth = str(sec.truth);
                return truth.length > 5 && textTellsSecret(rawClaim, truth, castNames);
            })
        ) {
            continue;
        }
        const cleanClaim =
            unrevealedSecrets.length > 0
                ? scrubSecretCleanly(rawClaim, unrevealedSecrets, castNames)
                : rawClaim;
        if (!cleanClaim) continue;

        const edges = (epGraph.holds_belief_edges || []).filter((e) => {
            if (!e || e.proposition_id !== p.id) return false;
            if (targetCoord) {
                return isBeliefActiveAt(e, targetCoord, story as ContinuityStoryState, true);
            }
            return !e.invalidated_at_scene;
        });
        const holderStances: string[] = [];
        for (const e of edges) {
            const normHolder = normalizeEntityId(e.holder_id || '');
            const displayName = castLookup.get(normHolder);
            if (!displayName) continue;
            holderStances.push(`${displayName}: ${stanceToPlainEnglish(e.stance)}`);
        }
        const suffix =
            holderStances.length > 0
                ? ` (${holderStances.join('; ')})`
                : p.objective_truth === 'FALSE'
                  ? ' (Unconfirmed claim)'
                  : '';
        lines.push(`- [${p.id}] "${cleanClaim}"${suffix}`);
    }

    if (lines.length === 0) return '';
    return `<what_characters_know_and_suspect>\n${lines.join('\n')}\n</what_characters_know_and_suspect>`;
}
