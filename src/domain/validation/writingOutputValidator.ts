/**
 * @module domain/validation/writingOutputValidator
 * Audio Drama Drama-3 formatting, dialogue presence, cadence, and AI-slop validation for Writing Agent output.
 */

import type { Story } from '@/types';
import type { SlopConfig } from '@/types/slop';
import { analyzeAudioDramaScriptFormatting, isAudioDramaScriptText } from '@/domain/audio';
import { DEFAULT_SLOP_CONFIG, dialogueShapeAdvisories, isDialogueShapeHit, scanTextForSlop } from '@/domain/slop';
import type { ValidationContext } from './structuralReviewValidator';

export function validateWritingAgentOutput(
    dataObj: Record<string, unknown>,
    parsedData: unknown,
    context: ValidationContext,
    errors: string[],
    warnings: string[]
): void {
        const prose =
            typeof dataObj.prose === 'string'
                ? dataObj.prose
                : typeof parsedData === 'string'
                  ? parsedData
                  : '';
        if (prose.length > 50) {
            const isAudioDramaMode =
                (context && context.writing_mode === 'audio_drama') || isAudioDramaScriptText(prose);
            if (isAudioDramaMode) {
                const fmt = analyzeAudioDramaScriptFormatting(prose);

                if (
                    fmt.rawLines.length >= 3 &&
                    fmt.speakerLineCount < Math.floor(fmt.rawLines.length * 0.5)
                ) {
                    errors.push(
                        "Writing Agent (Audio Drama): Script is missing required 'SpeakerName: ' and 'Narrator: ' line prefixes on at least 50% of lines. Format every line as 'Narrator: Spoken staging.' or 'CharacterName: [vocal tone/delivery] Spoken dialogue.'"
                    );
                } else if (
                    fmt.rawLines.length >= 3 &&
                    fmt.speakerLineCount < Math.floor(fmt.rawLines.length * 0.75)
                ) {
                    warnings.push(
                        "Writing Agent (Audio Drama): Inconsistent speaker prefixes detected. Begin every script line with 'CharacterName: ' or 'Narrator: '."
                    );
                }
                if (fmt.narratorLineCount === 0 && fmt.rawLines.length > 3) {
                    warnings.push(
                        "Writing Agent (Audio Drama): No lines attributed to 'Narrator'. Add 'Narrator: ' lines so scene setting, physical movement, and staging are spoken aloud."
                    );
                }
                if (fmt.foleyOrStageViolations > 0) {
                    warnings.push(
                        `Writing Agent (Audio Drama): Detected ${fmt.foleyOrStageViolations} unvoiced SFX label or standalone stage direction(s). Voice physical events aloud on 'Narrator: ' lines.`
                    );
                }
                if (fmt.physicalBracketTags.length > 0) {
                    const sampleTags = fmt.physicalBracketTags.slice(0, 3).join(', ');
                    warnings.push(
                        `Writing Agent (Audio Drama): Detected ${fmt.physicalBracketTags.length} bracketed instruction(s) [...] containing physical body movements, anatomy, or stage props (e.g. ${sampleTags}). Keep [...] focused purely on vocal delivery, emotion, or paralinguistic sound (e.g. [through gritted teeth, voice low]) and move physical staging to a spoken 'Narrator: ' line.`
                    );
                }
                if (fmt.invalidXmlTags && fmt.invalidXmlTags.length > 0) {
                    const sampleXml = fmt.invalidXmlTags.slice(0, 3).join(', ');
                    warnings.push(
                        `Writing Agent (Audio Drama): Detected ${fmt.invalidXmlTags.length} unsupported or unclosed inline prosody XML tag(s) (${sampleXml}). Use ONLY balanced pairs from the 7 approved Drama-3 tags: <whisper>, <emphasis>, <stress>, <soft>, <fast>, <slow>, <forceful>.`
                    );
                }
                if (fmt.invalidParenTags.length > 0) {
                    const sampleParens = fmt.invalidParenTags.slice(0, 3).join(', ');
                    warnings.push(
                        `Writing Agent (Audio Drama): Detected ${fmt.invalidParenTags.length} legacy parenthetical tag(s) (...) (e.g. ${sampleParens}). In Drama-3 syntax, write all delivery cues and vocal events in square brackets [...] (e.g., [sighs], [laughs], [shaky breath], [quietly]) instead of parentheses (...).`
                    );
                }
            } else {
                const words = prose.trim().split(/\s+/).length;

                let inQuote = false;
                let quoteWords = 0;
                const tokens = prose.trim().split(/\s+/);
                for (const token of tokens) {
                    const count = (token.match(/[\u0022\u201C\u201D]/g) || []).length;
                    if (count % 2 !== 0) {
                        inQuote = !inQuote;
                        quoteWords++;
                    } else if (inQuote || count > 0) {
                        quoteWords++;
                    }
                }

                const rawPresent: unknown[] = [
                    ...(Array.isArray(context?.characters_present)
                        ? context.characters_present
                        : context?.characters_present
                          ? [context.characters_present]
                          : []),
                    ...(Array.isArray(context?.activeCast)
                        ? context.activeCast
                        : context?.activeCast
                          ? [context.activeCast]
                          : [])
                ];
                const presentChars: string[] = [];
                rawPresent.forEach((c) => {
                    if (!c) return;
                    if (typeof c === 'string') {
                        c.split(/[,;\n]+|(?:\band\b)/i)
                            .map((s) => s.trim().replace(/^-\s*/, ''))
                            .filter(Boolean)
                            .forEach((x) => {
                                if (!presentChars.some((cn) => cn.toLowerCase() === x.toLowerCase())) {
                                    presentChars.push(x);
                                }
                            });
                    } else if (typeof c === 'object' && typeof (c as { name?: unknown }).name === 'string') {
                        const cn = String((c as { name: string }).name).trim();
                        if (cn && !presentChars.some((existing) => existing.toLowerCase() === cn.toLowerCase())) {
                            presentChars.push(cn);
                        }
                    }
                });
                const isSoloScene = presentChars.length <= 1;

                if (isSoloScene) {
                    if (words > 100 && quoteWords === 0) {
                        warnings.push(
                            'Writing Agent: Solo scene has zero spoken vocalization. Even when alone, characters benefit from muttering under their breath, cursing, whispering calculations, or vocalizing to externalize interiority.'
                        );
                    }
                } else {
                    if (words > 100 && quoteWords === 0) {
                        warnings.push(
                            'Writing Agent: Multi-character scene has zero spoken dialogue. In scenes with multiple characters, spoken interaction is the primary engine of interpersonal tension. Consider expanding spoken dialogue.'
                        );
                    }

                    const currentDialogueDensity = words > 0 ? quoteWords / words : 0;
                    if (context && context.targetPacingMode) {
                        if (
                            context.targetPacingMode === 'PHYSICAL_IMMEDIACY' &&
                            currentDialogueDensity < 0.05
                        ) {
                            warnings.push(
                                `Writing Agent (Advisory - Physical Immediacy Target): Dialogue density is ${(currentDialogueDensity * 100).toFixed(1)}% (minimum baseline is 5% due to high prior dialogue average). Spoken dialogue is mandatory; 0% dialogue is strictly forbidden.`
                            );
                        } else if (
                            context.targetPacingMode === 'CONVERSATIONAL_COLLISION' &&
                            currentDialogueDensity < 0.35
                        ) {
                            warnings.push(
                                `Writing Agent (Advisory - Conversational Collision Target): Dialogue density is ${(currentDialogueDensity * 100).toFixed(1)}% (minimum baseline is 35% due to low prior dialogue average). Spoken dialogue must meet the minimum collision threshold.`
                            );
                        }
                    }
                }

                const proseWithoutDialogue = prose.replace(/[\u0022\u201C][^\u0022\u201D]*[\u0022\u201D]/g, ' ');
                const maskedProse = proseWithoutDialogue
                    .replace(/\b(Dr|Mr|Mrs|Ms|Lt|Col|Capt|Sgt|Gen|Prof|Fig|No|Spec|Model|v|vs)\.\s+/gi, '$1_DOT_ ')
                    .replace(/(\d+)\.(\d+)/g, '$1_DEC_$2')
                    .replace(/\.{3}/g, '_ELLIPSIS_');

                const rawSentences = maskedProse.split(/(?<=[.!?])\s+/).filter(Boolean);
                let shortSentencesCount = 0;
                let totalSentencesCount = 0;
                for (const s of rawSentences) {
                    const trimmed = s.trim();
                    const unmasked = trimmed
                        .replace(/_DOT_/g, '.')
                        .replace(/_DEC_/g, '.')
                        .replace(/_ELLIPSIS_/g, '...');
                    const sWords = unmasked.split(/\s+/).filter((w) => /[a-zA-Z0-9]/.test(w)).length;
                    if (sWords > 0) {
                        totalSentencesCount++;
                        if (sWords < 4) {
                            shortSentencesCount++;
                        }
                    }
                }
                const shortRatio =
                    totalSentencesCount > 0 ? shortSentencesCount / totalSentencesCount : 0;
                if (totalSentencesCount >= 10 && shortRatio > 0.2) {
                    warnings.push(
                        `Writing Agent: Excessive staccato cadence detected (${(shortRatio * 100).toFixed(1)}% of narrative sentences are under 4 words, threshold is 20.0%). Vary sentence lengths organically and combine short action fragments into compound, rhythmic sentences.`
                    );
                }

                const metaArtifactRegex =
                    /\b(the camera|camera pulls back|camera pans|camera cuts|cut to black|fade to black|wide shot|close-up shot|exterior shot|interior shot)\b/i;
                if (metaArtifactRegex.test(prose)) {
                    warnings.push(
                        'Writing Agent: Screenplay/cinematic meta-language detected (e.g., "camera pulls back", "cut to"). Narrate through character sensory perception, never cinematic stage directions.'
                    );
                }
            }

            if (context?.slopConfig?.enableSlopAudit !== false) {
                const slopCheck = scanTextForSlop(prose, {
                    slopConfig: (context?.slopConfig || DEFAULT_SLOP_CONFIG) as SlopConfig,
                    customBannedPhrases: context?.bannedPhrases || [],
                    story: (context?.story || null) as Story | null,
                    isAudioDrama: isAudioDramaMode
                });
                const advisoriesAdded: string[] = [];
                if (slopCheck.hardHits.length > 0) {
                    const sampleHard = Array.from(
                        new Set(slopCheck.hardHits.map((h) => `"${h.match}"`))
                    )
                        .slice(0, 4)
                        .join(', ');
                    advisoriesAdded.push(
                        `Writing Agent (Hard AI-Slop Defect): Detected ${slopCheck.hardHits.length} forbidden cliché/name/voice defect(s) (${sampleHard}). Must be replaced.`
                    );
                }
                if (slopCheck.closerHits.length > 0) {
                    const sampleClosers = Array.from(
                        new Set(slopCheck.closerHits.map((h) => `"${h.match}"`))
                    )
                        .slice(0, 3)
                        .join(', ');
                    advisoriesAdded.push(
                        `Writing Agent (Scene-Closing Tell — Final 2 Sentences): Scene ends on generic summary/closer (${sampleClosers}). Replace with concrete physical action, sensory detail, or unresolved tension.`
                    );
                }
                const nxbCount = slopCheck.patternHits.filter(
                    (p) => p.categoryId === 'not_x_but_y'
                ).length;
                const triCount = slopCheck.patternHits.filter((p) => p.categoryId === 'triad').length;
                if (nxbCount >= 2) {
                    advisoriesAdded.push(
                        `Writing Agent (Rhetorical Tic): Detected ${nxbCount} "Not X, but Y" / "It wasn't X, it was Y" antithesis constructions. Keep only if genuinely earned.`
                    );
                }
                if (triCount >= 1) {
                    advisoriesAdded.push(
                        `Writing Agent (Triad Rhythm): Detected ${triCount} repetitive 3-beat anaphora pattern(s). Vary sentence cadence.`
                    );
                }
                if (slopCheck.clusteredFlagHits.length > 0) {
                    const topCats = Array.from(
                        new Set(
                            slopCheck.clusteredFlagHits.map(
                                (h) => `${h.categoryTitle} ("${h.match}")`
                            )
                        )
                    )
                        .slice(0, 3)
                        .join('; ');
                    advisoriesAdded.push(
                        `Writing Agent (Clustered Slop Flags): Repeated AI-tic fallback(s) detected: ${topCats}.`
                    );
                }
                const otherDensityHits = slopCheck.densityHits.filter((dh) => !isDialogueShapeHit(dh));
                if (otherDensityHits.length > 0 && advisoriesAdded.length < 6) {
                    otherDensityHits.slice(0, 6 - advisoriesAdded.length).forEach((dh) => {
                        advisoriesAdded.push(
                            `Writing Agent (${dh.categoryTitle}): "${dh.match}" — verify pacing and punctuation variety.`
                        );
                    });
                }
                advisoriesAdded.slice(0, 6).forEach((w) => warnings.push(w));
                dialogueShapeAdvisories(slopCheck.densityHits).forEach((w) => warnings.push(`Writing Agent: ${w}`));
            }
        } else {
            errors.push('Writing Agent: Prose is too short or missing.');
        }
}
