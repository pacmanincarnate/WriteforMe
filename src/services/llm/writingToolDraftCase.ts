/**
 * @module services/llm/writingToolDraftCase
 * Local tool runner for `evaluate_draft`: AI-slop audit, dialogue-shape advisories, and
 * Audio Drama formatting/expressiveness verification of a scene draft.
 */

import {
    analyzeAudioDramaExpressiveness,
    analyzeAudioDramaScriptFormatting,
    extractDialogueStats,
    isAudioDramaScriptText
} from '@/domain/audio';
import {
    DEFAULT_SLOP_CONFIG,
    dialogueShapeAdvisories,
    scanTextForSlop
} from '@/domain/slop';
import type { Story } from '@/types';
import type { LocalToolExecContext } from './writingToolExecContext';

export function runEvaluateDraft(
    args: Record<string, unknown>,
    ctx: LocalToolExecContext
): Record<string, unknown> {
    const { story, activeCast, context } = ctx;
    const draft = String(args?.draft_text || '');
    const wordCount = draft.trim().split(/\s+/).filter(Boolean).length;

    const isAudioDrama =
        story?.writing_mode === 'audio_drama' ||
        context?.writing_mode === 'audio_drama' ||
        isAudioDramaScriptText(draft);

    const bannedPatterns = [
        /\b(adrenaline|cortisol|dopamine|neurochemical|synapse|amygdala|hypothalamus)\b/gi,
        /\b(predator|prey|apex|calculated with mathematical|calculated precisely)\b/gi,
        /\b(counted the cracks|counting cracks|spun the ring|spinning the ring|twirled the ring|fiddling with (?:his|her|their) ring)\b/gi,
        /\b(pupils dilated|heart rate spiked|pulse hammered against (?:his|her) ribs|took three measured breaths)\b/gi,
        /\b(fight or flight|muscle memory engaged|pure instinct took over|clinical precision|clinical detachment|micro-expressions?)\b/gi,
        /\b(testing a hypothesis|test (?:a|the) hypothesis|ran an experiment|as an experiment|gauge (?:his|her|their) reaction|gather data|observing (?:his|her|their) behavior)\b/gi,
        /\b(three steps ahead|three moves ahead|puppet master|pawns? on a (?:chess)?board|playing chess while)\b/gi
    ];

    const flags: string[] = [];
    for (const pattern of bannedPatterns) {
        const matches = draft.match(pattern);
        if (matches) {
            flags.push(
                ...matches.map(
                    (m) =>
                        `Overly clinical/neurochemical, experimental, mastermind, or repetitive trope detected: "${m}"`
                )
            );
        }
    }

    const labeledEmotionPatterns = [
        /\b(felt (?:a wave of|a surge of|a sudden|overwhelmed|terrified|furious|confused|hopeless))\b/gi,
        /\b(realized (?:he|she|they) (?:was|were) (?:afraid|terrified|in love|panicking))\b/gi,
        /\b(an overwhelming sense of (?:dread|longing|anger|sadness))\b/gi
    ];
    for (const pattern of labeledEmotionPatterns) {
        const matches = draft.match(pattern);
        if (matches) {
            flags.push(
                ...matches.map(
                    (m) =>
                        `Labeled emotion shortcut detected: "${m}". Dramatize through visceral physical action, sensory detail, or somatic response.`
                )
            );
        }
    }

    let slopSummary: Record<string, number> | null = null;
    if (context?.slopConfig?.enableSlopAudit !== false) {
        const draftSlop = scanTextForSlop(draft, {
            slopConfig: context?.slopConfig || DEFAULT_SLOP_CONFIG,
            customBannedPhrases: context?.bannedPhrases || [],
            story: story as Partial<Story>,
            isAudioDrama
        });
        const seenToolFlags = new Set<string>();
        (draftSlop.hardHits || []).forEach((h) => {
            const msg = `Hard AI-slop defect (${h.categoryTitle}): "${h.match}" — replace immediately.`;
            if (!seenToolFlags.has(msg)) {
                seenToolFlags.add(msg);
                flags.push(msg);
            }
        });
        (draftSlop.closerHits || []).forEach((h) => {
            const msg = `Scene-closing cliché in final 2 sentences: "${h.match}". End on concrete physical action, sensory detail, or unanswered tension instead.`;
            if (!seenToolFlags.has(msg)) {
                seenToolFlags.add(msg);
                flags.push(msg);
            }
        });
        (draftSlop.clusteredFlagHits || []).slice(0, 6).forEach((h) => {
            const msg = `Repeated AI-slop tic (${h.categoryTitle}): "${h.match}" appeared multiple times. Rework repeated fallbacks.`;
            if (!seenToolFlags.has(msg)) {
                seenToolFlags.add(msg);
                flags.push(msg);
            }
        });
        const nxbHits = (draftSlop.patternHits || []).filter(
            (p) => p.categoryId === 'not_x_but_y'
        );
        if (nxbHits.length >= 2) {
            flags.push(
                `Rhetorical crutch: "${nxbHits[0].categoryTitle}" appeared ${nxbHits.length} times — vary sentence structure.`
            );
        }
        const triHits = (draftSlop.patternHits || []).filter(
            (p) => p.categoryId === 'triad'
        );
        if (triHits.length >= 1) {
            flags.push(
                `Triad anaphora rhythm detected ("${triHits[0].match}") — break up repetitive triple phrasing.`
            );
        }
        (draftSlop.densityHits || []).forEach((dh) => {
            if (
                dh.categoryId === 'punctuation_collapse' ||
                dh.categoryId === 'question_free_dialogue'
            ) {
                flags.push(`${dh.categoryTitle}: ${dh.match}.`);
            }
        });
        dialogueShapeAdvisories(draftSlop.densityHits).forEach((advice) => {
            flags.push(advice);
        });
        slopSummary = {
            hard_count: draftSlop.summary.hardCount,
            closer_count: draftSlop.summary.closerCount,
            clustered_flag_count: draftSlop.summary.clusteredFlagCount,
            pattern_count: draftSlop.summary.patternCount,
            density_count: draftSlop.summary.densityCount
        };
    }

    let dialogueWords: number;
    let dialogueRatio: number;
    let audioDramaFmt: ReturnType<typeof analyzeAudioDramaScriptFormatting> | null = null;

    if (isAudioDrama) {
        const dStats = extractDialogueStats(draft, { isAudioDrama: true });
        dialogueWords = dStats.dialogueWords;
        dialogueRatio = dStats.dialogueRatio;
        const spokenWordsForBalance = dStats.spokenTotalWords || wordCount;
        const speakingCastCount = activeCast.filter(
            (c) => c && String(c.name || c).trim().toLowerCase() !== 'narrator'
        ).length;

        const fmt = analyzeAudioDramaScriptFormatting(draft);
        audioDramaFmt = fmt;

        if (fmt.rawLines.length >= 3 && fmt.speakerLineCount < Math.floor(fmt.rawLines.length * 0.75)) {
            flags.push(
                "Audio Drama Formatting: Inconsistent speaker prefixes. Begin every line with 'CharacterName: ' or 'Narrator: '."
            );
        }
        if (fmt.foleyOrStageViolations > 0) {
            flags.push(
                `Audio Drama Formatting: Detected ${fmt.foleyOrStageViolations} unvoiced SFX label or standalone stage cue(s). Voice physical events aloud on 'Narrator: ' lines.`
            );
        }
        if (fmt.physicalBracketTags.length > 0) {
            flags.push(
                `Audio Drama Formatting: Detected ${
                    fmt.physicalBracketTags.length
                } bracketed instruction(s) [...] with physical movement or props (${fmt.physicalBracketTags
                    .slice(0, 3)
                    .join(
                        ', '
                    )}). Keep [...] focused on vocal delivery/sound and voice physical blocking on 'Narrator: ' lines.`
            );
        }
        if (fmt.invalidXmlTags && fmt.invalidXmlTags.length > 0) {
            flags.push(
                `Audio Drama Formatting: Detected ${
                    fmt.invalidXmlTags.length
                } unsupported or unclosed inline prosody XML tag(s) (${fmt.invalidXmlTags
                    .slice(0, 3)
                    .join(
                        ', '
                    )}). Use only balanced pairs from <whisper>, <emphasis>, <stress>, <soft>, <fast>, <slow>, <forceful>.`
            );
        }
        if (fmt.invalidParenTags.length > 0) {
            flags.push(
                `Audio Drama Formatting: Detected ${
                    fmt.invalidParenTags.length
                } legacy parenthetical tag(s) (...) (${fmt.invalidParenTags
                    .slice(0, 3)
                    .join(
                        ', '
                    )}). In Drama-3 syntax, write all delivery cues and vocal events inside square brackets [...] instead of parentheses (...).`
            );
        }
        if (speakingCastCount > 1 && dialogueRatio < 0.65 && spokenWordsForBalance > 200) {
            flags.push(
                `Audio Drama Dialogue Balance: Spoken character dialogue is ${Math.round(
                    dialogueRatio * 100
                )}% (${Math.round(
                    (1 - dialogueRatio) * 100
                )}% Narrator; target 75%–90% character speech, <=25% Narrator). Convert descriptive staging and interpersonal beats into active multi-turn character dialogue exchanges.`
            );
        }
        if (fmt.consecutiveNarratorRuns > 0) {
            flags.push(
                `Audio Drama Unified Narration: Found ${fmt.consecutiveNarratorRuns} spot(s) with consecutive 'Narrator:' turns. Combine contiguous Narrator sentences into one unified 'Narrator:' paragraph so each narration beat lands in a single cohesive chunk.`
            );
        }

        const expr = analyzeAudioDramaExpressiveness(draft);
        if (expr && expr.needsDirectionPass && wordCount > 120) {
            const topDeficits = expr.deficits.slice(0, 2).join(' ');
            flags.push(
                `Drama-3 Expressiveness (${expr.score}/100): ${
                    topDeficits || 'Dialogue lacks layered vocal direction.'
                } Enrich key character turns with vocal physics + subtext [...], listener context, mid-line [pivots], causal [sigh]/[breath]/[small laugh]/[pause], and varied paired XML tags (<whisper>, <emphasis>, <stress>, <soft>, <fast>, <slow>, <forceful>).`
            );
        }
    } else {
        const sentences = draft.split(/(?<=[.!?])\s+/).filter((s) => s.trim().length > 10);
        let consecutiveSubjectCount = 0;
        let lastSubject = '';
        for (const s of sentences) {
            const clean = s.trim();
            const match = clean.match(
                /^(He|She|They|It|[A-Z][a-z]+)\s+(walked|looked|turned|felt|saw|took|grabbed|said|stepped|nodded|pulled|pushed|moved|reached)\b/i
            );
            if (match) {
                const subj = match[1].toLowerCase();
                if (subj === lastSubject) {
                    consecutiveSubjectCount++;
                    if (consecutiveSubjectCount >= 4) {
                        flags.push(
                            `Repetitive sentence cadence: 4+ consecutive sentences open with subject-verb pattern ("${match[0]}..."). Vary sentence melody and rhythm.`
                        );
                        break;
                    }
                } else {
                    consecutiveSubjectCount = 1;
                    lastSubject = subj;
                }
            } else {
                consecutiveSubjectCount = 0;
                lastSubject = '';
            }
        }

        const dStats = extractDialogueStats(draft, { isAudioDrama: false });
        dialogueWords = dStats.dialogueWords;
        dialogueRatio = dStats.dialogueRatio;

        if (wordCount >= 40 && dialogueWords === 0) {
            flags.push(
                'Scene has 0% spoken dialogue. Every scene requires spoken interaction or vocalization (the dialogue target is a mandatory minimum; 0% dialogue is strictly forbidden).'
            );
        } else if (activeCast.length > 1 && dialogueRatio < 0.15 && wordCount > 300) {
            flags.push(
                `Multi-character scene has low dialogue ratio (${Math.round(
                    dialogueRatio * 100
                )}%). Characters should actively converse, react, and process stakes out loud (minimum 15% required).`
            );
        }
    }

    const exprInfo = isAudioDrama ? analyzeAudioDramaExpressiveness(draft) : null;

    return {
        draft_word_count: wordCount,
        dialogue_percentage: `${Math.round(dialogueRatio * 100)}%`,
        dialogue_word_count: dialogueWords,
        format: isAudioDrama ? 'audio_drama_script' : 'narrative_prose',
        ...(isAudioDrama
            ? {
                  narrator_percentage: `${Math.round((1 - dialogueRatio) * 100)}%`,
                  consecutive_narrator_runs: audioDramaFmt
                      ? audioDramaFmt.consecutiveNarratorRuns
                      : 0
              }
            : {}),
        ...(exprInfo
            ? {
                  expressiveness_score: exprInfo.score,
                  expressiveness_summary: exprInfo.summary
              }
            : {}),
        ...(slopSummary ? { slop_summary: slopSummary } : {}),
        anti_pattern_flags: flags,
        critique_summary:
            flags.length === 0
                ? isAudioDrama
                    ? 'Audio drama script conforms to multi-voice acoustic standards with clean speaker formatting and active character dialogue.'
                    : 'Draft is stylistically clean, avoids clinical tropes, and maintains narrative momentum.'
                : `Found ${flags.length} stylistic/formatting concerns. Please revise before calling commit_scene_prose.`,
        ready_to_commit: flags.length === 0
    };

}
