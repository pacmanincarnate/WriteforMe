/**
 * @module services/llm/writingToolDraftDiagnostics
 * Automatic deterministic `<author_self_check>` diagnostics run after `<draft_prose>`
 * in the Two-Stage XML Writing Agent loop.
 */

import { analyzeAudioDramaScriptFormatting, extractDialogueStats } from '@/domain/audio';
import { DEFAULT_SLOP_CONFIG, detectOverusedSingleWords, scanTextForSlop } from '@/domain/slop';
import type { SlopConfig, Story } from '@/types';
import type { LocalToolContext } from './writingToolDefinitions';

/**
 * Runs fast, deterministic craft diagnostics on a `<draft_prose>` submission and returns
 * an `<author_self_check>` XML message for the Writing Agent's self-revision turn.
 */
export function runDraftDiagnostics(
    draftProse: string,
    context: LocalToolContext = {},
    isFinalTurnNext = false
): string {
    const prose = String(draftProse || '').trim();
    const words = prose.split(/\s+/).filter(Boolean);
    const wordCount = words.length;
    const isAudioDrama =
        context.writing_mode === 'audio_drama' ||
        context.story?.writing_mode === 'audio_drama';

    const notes: string[] = [];

    // 1. Word count vs target band
    const target = context.targetWordCount;
    if (typeof target === 'number' && target > 0) {
        const low = Math.round(target * 0.65);
        const high = Math.round(target * 1.45);
        if (wordCount < low) {
            notes.push(
                `- Length: Draft is ${wordCount} words (target ~${target} words). Check if any beat in <scene_brief> was summarized instead of dramatized.`
            );
        } else if (wordCount > high) {
            notes.push(
                `- Length: Draft is ${wordCount} words (target ~${target} words). Check for padded transitions or trailing past the Ending Target.`
            );
        } else {
            notes.push(`- Length: ${wordCount} words (within target range ~${target} words).`);
        }
    } else {
        notes.push(`- Length: ${wordCount} words.`);
    }

    // 2. Dialogue presence vs scene-first profile (never penalizes SOLO or SPARSE 0%)
    const dStats = extractDialogueStats(prose, { isAudioDrama });
    const profile = context.dialogueProfile;
    if (profile) {
        if (profile.kind === 'SOLO') {
            notes.push(
                `- Dialogue: Solo scene (${Math.round(dStats.dialogueRatio * 100)}% spoken) — looks natural.`
            );
        } else if (dStats.dialogueRatio < profile.minRatio && wordCount >= 200) {
            notes.push(
                `- Dialogue: Spoken lines are light (${Math.round(dStats.dialogueRatio * 100)}%) for a ${profile.kind.toLowerCase()} scene. Consider whether an exchange or sharp spoken beat belongs here.`
            );
        } else {
            notes.push(
                `- Dialogue: ${Math.round(dStats.dialogueRatio * 100)}% spoken (${dStats.dialogueWords} words).`
            );
        }
    }

    // 3. Audio Drama syntax validation
    if (isAudioDrama) {
        const fmt = analyzeAudioDramaScriptFormatting(prose);
        const audioIssues: string[] = [];
        if (fmt.rawLines.length >= 3 && fmt.speakerLineCount < Math.floor(fmt.rawLines.length * 0.5)) {
            audioIssues.push("Missing 'SpeakerName: ' or 'Narrator: ' line prefixes");
        }
        if (fmt.physicalBracketTags.length > 0) {
            audioIssues.push(`Move physical staging out of [...] into 'Narrator: ' lines`);
        }
        if (fmt.invalidXmlTags.length > 0) {
            audioIssues.push(`Unsupported XML prosody tag(s): ${fmt.invalidXmlTags.slice(0, 3).join(', ')}`);
        }
        if (fmt.invalidParenTags.length > 0) {
            audioIssues.push(`Use [...] instead of (...) for vocal cues`);
        }
        if (audioIssues.length > 0) {
            notes.push(`- Audio Drama Format: ${audioIssues.join('; ')}`);
        }
    }

    // 4. Slop & overused wording check
    const customBanned = [
        ...(context.customBannedPhrases || []),
        ...(context.bannedPhrases || [])
    ].filter(Boolean);
    const slopAudit = scanTextForSlop(prose, {
        slopConfig: (context.slopConfig || DEFAULT_SLOP_CONFIG) as SlopConfig,
        customBannedPhrases: customBanned,
        story: (context.story || null) as Story | null,
        scene: (context.currentScene as Record<string, unknown> | undefined) || null,
        isAudioDrama
    });
    const clinicalMatches =
        prose.match(
            /\b(?:adrenaline|cortisol|dopamine|serotonin|oxytocin|amygdala|synapses|fight-or-flight|micro-expressions?)\b/gi
        ) || [];
    const slopHits = [
        ...(slopAudit.hardHits || []),
        ...(slopAudit.closerHits || []),
        ...(slopAudit.clusteredFlagHits || []),
        ...(slopAudit.flagHits || [])
    ]
        .filter((h) => h.categoryId !== 'smart_quotes')
        .map((h) => String(h.match || '').trim())
        .concat(clinicalMatches.map((m) => m.trim()))
        .filter(Boolean);

    const recentAndDraft = [...(context.recentSceneTexts || []), prose];
    const overusedWords = detectOverusedSingleWords(recentAndDraft, {
        ignoreWords: context.ignoreWords
    })
        .filter((w) => prose.toLowerCase().includes(w.word))
        .slice(0, 5)
        .map((w) => w.word);

    if (slopHits.length > 0) {
        notes.push(
            `- Stock / Banned Phrasing Found: ${Array.from(new Set(slopHits))
                .slice(0, 6)
                .map((s) => `"${s}"`)
                .join(', ')}`
        );
    }
    if (overusedWords.length > 0) {
        notes.push(
            `- Repeated Crutch Words in Draft: ${overusedWords.map((w) => `"${w}"`).join(', ')}`
        );
    }

    const pendingVerifyHints = Array.isArray(context.verifyViaToolHints)
        ? context.verifyViaToolHints.filter((h) => typeof h === 'string' && h.trim().length > 0)
        : [];
    const verificationLines: string[] = [];
    if (pendingVerifyHints.length > 0) {
        for (const hint of pendingVerifyHints) {
            verificationLines.push(`- Pending lookup: ${hint.trim()}`);
        }
    }
    if (!isFinalTurnNext) {
        verificationLines.push(
            '- Check your draft for any opening-world details (layouts, schedules, routines), earlier scene callbacks, or off-screen character facts that were not printed in <story_state> or <relevant_lore>. Call `lookup_world_bible`, `search_story_record`, `read_earlier_scene`, or `lookup_character_dossier` now to verify them before finalizing.'
        );
    }

    const verificationBlock =
        verificationLines.length > 0
            ? `\n<continuity_verification>\n${verificationLines.join('\n')}\n</continuity_verification>`
            : '';

    return `<author_self_check>
<craft_diagnostics>
${notes.join('\n')}
</craft_diagnostics>${verificationBlock}
<next_action>
${
    isFinalTurnNext
        ? '- FINAL TURN: Tool calls are disabled on your next turn. Respond directly now with <publish_draft/>, targeted <edits><edit><search>exact quote from draft</search><replace>revised wording</replace></edit></edits>, or a revised <prose_text>...</prose_text>.'
        : "- You may also call an Author's-Desk tool first to verify any ungrounded detail or draw a complication.\n- For targeted craft or continuity fixes, reply with <edits><edit><search>exact quote from draft</search><replace>revised wording</replace></edit></edits>.\n- For a broader rewrite, reply with <prose_text>...</prose_text>.\n- If every beat and detail is grounded and ready, reply with <publish_draft/>."
}
</next_action>
</author_self_check>`;
}
