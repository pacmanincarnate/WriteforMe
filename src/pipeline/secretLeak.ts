/**
 * Leak judge & per-paragraph redaction:
 * 1. Sends unrevealed truths (with `public_belief` cover story, planted clues, and POV context)
 *    to the review model to find candidate spoilers, dropping minor `clue_or_prop` hits.
 * 2. Optionally verifies each candidate with a blind-reader pass that never sees `<truth>`,
 *    eliminating hindsight bias on props and subtle foreshadowing.
 * 3. Rewrites only offending paragraphs via `SAFEGUARD_PROMPTS.secretRedaction` (accepting each
 *    paragraph independently, scaling limits per paragraph, and re-verifying once before keeping).
 *
 * Fails open: failed calls or unusable rewrites leave unfixed paragraphs untouched and report them
 * in `remainingLeaks` so the UI can offer inline actions.
 */
import type { SecretEntry, SecretLeakRecord } from '@/types';
import { splitScene, withParagraphsReplaced } from '@/domain/continuity/deadCharacters';
import { scrubSecretFromText } from '@/domain/continuity/secretScrub';
import { computeChangeRatio } from '@/domain/editing';
import { bookendsShape, formOf, getRevealSeq, secretCoverStoryText } from '@/domain/story';
import { SAFEGUARD_PROMPTS } from '@/prompts';
import { isModelStop } from '@/services/llm';
import { getFeatureOptions } from '@/stores';
import { escapeXml, extractTag, extractTagList } from '@/utils';
import type { PipelineRuntimeContext, PipelineStory } from './context';
import { asArray, asString } from './context';
import { unrevealedSecretsAt as sharedUnrevealedSecretsAt } from './proseCastSanitization';

/** Per-paragraph change ratio limit (much safer than a whole-scene 25% cap on short scenes). */
const MAX_PARAGRAPH_CHANGE_RATIO = 0.75;

export type SecretLeakSeverity = 'spoiler' | 'near_spoiler' | 'clue_or_prop';

export interface SecretLeak {
    secretId: string;
    secretTitle?: string;
    quote: string;
    why: string;
    severity: SecretLeakSeverity;
}

export interface SecretLeakCheckResult {
    /** The scene, with every accepted paragraph rewrite applied (partial fixes are kept). */
    prose: string;
    /** Confirmed leaks whose quoted words are really in the scene. */
    leaks: SecretLeak[];
    /** Leaks that could not be rewritten cleanly (empty when fixed or when none were confirmed). */
    remainingLeaks: SecretLeak[];
    /** True when at least one leak was fixed and zero leaks remain. */
    fixed: boolean;
    /** Count of paragraphs whose leak rewrite was accepted. */
    fixedCount: number;
    /** Count of candidate hits dropped as `clue_or_prop` or by the blind-reader check. */
    droppedHints: number;
    /** False when there was nothing to check or the check is off. */
    checked: boolean;
    /** True when the check is set to Flag: leaks are named and the scene is left as written. */
    flagOnly: boolean;
}

/** Secrets the reader must not know yet at this sequence (with a meaningful truth string). */
export function unrevealedSecretsAt(story: PipelineStory, sequenceNumber: number): SecretEntry[] {
    return (sharedUnrevealedSecretsAt(story as never, sequenceNumber) as SecretEntry[]).filter(
        (sec) => sec && asString(sec.truth).trim().length > 5
    );
}

const squash = (text: string): string => text.replace(/\s+/g, ' ').trim().toLowerCase();

function normalizeSeverity(raw: string): SecretLeakSeverity {
    const clean = raw.trim().toLowerCase();
    if (clean === 'clue_or_prop' || clean === 'clue' || clean === 'prop' || clean === 'hint') {
        return 'clue_or_prop';
    }
    if (clean === 'near_spoiler' || clean === 'near-spoiler' || clean === 'strong_hint') {
        return 'near_spoiler';
    }
    return 'spoiler';
}

/** The judge's reply as leaks, keeping only quotes really in the scene and known secret IDs. */
export function parseSecretLeaks(
    raw: string,
    prose: string,
    secretIds: readonly string[],
    secretTitles: ReadonlyMap<string, string> = new Map()
): SecretLeak[] {
    const body = extractTag(raw, 'leaks') || raw || '';
    const haystack = squash(prose);
    const seen = new Set<string>();
    const found: SecretLeak[] = [];
    extractTagList(body, 'leak').forEach((block) => {
        const quote = extractTag(block, 'quote').replace(/^["“”']+|["“”']+$/g, '').trim();
        const secretId = extractTag(block, 'secret_id').trim();
        const severity = normalizeSeverity(extractTag(block, 'severity'));
        const key = squash(quote);
        if (key.length < 8 || seen.has(key) || !haystack.includes(key)) return;
        if (secretIds.length > 0 && secretId && !secretIds.includes(secretId)) return;
        const resolvedId = secretId || secretIds[0] || '';
        seen.add(key);
        found.push({
            secretId: resolvedId,
            secretTitle: secretTitles.get(resolvedId) || undefined,
            quote,
            why: extractTag(block, 'why').trim(),
            severity
        });
    });
    return found;
}

function parseRewrites(answer: string): Map<number, string> {
    const found = new Map<number, string>();
    const pattern = /<passage\s+n="(\d+)"[^>]*>([\s\S]*?)<\/passage>/gi;
    let match = pattern.exec(answer);
    while (match) {
        found.set(Number(match[1]), match[2].trim());
        match = pattern.exec(answer);
    }
    return found;
}

function isBlindNone(reply: string): boolean {
    const clean = reply.trim().replace(/^[`"'\s.]+|[`"'\s.]+$/g, '').toUpperCase();
    return clean === 'NONE' || clean.startsWith('NONE ') || clean.startsWith('NONE\n') || clean.startsWith('NONE:');
}

function secretsBlock(
    secrets: SecretEntry[],
    story: PipelineStory
): { xml: string; ids: string[]; titles: Map<string, string>; coverById: Map<string, string> } {
    const ids: string[] = [];
    const titles = new Map<string, string>();
    const coverById = new Map<string, string>();
    const form = formOf(story as never);
    const xml = secrets
        .map((sec, index) => {
            const id = asString(sec.id) || `S${index + 1}`;
            ids.push(id);
            const title = asString(sec.title);
            if (title) titles.set(id, title);
            const cover = secretCoverStoryText(sec);
            if (cover) coverById.set(id, cover);
            const revealSeq = getRevealSeq(sec as Record<string, unknown>, form);
            return `<secret id="${escapeXml(id)}">
<truth>${asString(sec.truth)}</truth>${cover ? `\n<cover_story>${cover}</cover_story>` : ''}
<planned_reveal>Sequence ${revealSeq}</planned_reveal>
</secret>`;
        })
        .join('\n');
    return { xml, ids, titles, coverById };
}

function plannedCluesBlock(secrets: SecretEntry[], sequenceNumber: number): string {
    const lines: string[] = [];
    for (const sec of secrets) {
        const id = asString(sec.id);
        const schedule = asArray<Record<string, unknown>>(sec.clue_schedule);
        for (const clue of schedule) {
            const clueSeq = Number(clue?.sequence_number || 0);
            if (clueSeq > 0 && clueSeq <= sequenceNumber) {
                const directive = asString(clue?.behavioral_directive);
                const benign = asString(clue?.benign_reason);
                if (directive) {
                    lines.push(
                        `- [${id || 'secret'}] Seq ${clueSeq}: ${directive}${benign ? ` (benign explanation: ${benign})` : ''}`
                    );
                }
            }
        }
    }
    return lines.length > 0 ? `<planned_clues>\n${lines.join('\n')}\n</planned_clues>\n\n` : '';
}

function scenePovBlock(
    secrets: SecretEntry[],
    scene?: Record<string, unknown>,
    story?: PipelineStory,
    sequenceNumber = 1
): string {
    const pov = asString(scene?.pov_character);
    const povLower = pov.toLowerCase();
    const knows = pov
        ? secrets
              .filter((sec) => {
                  const knowers = asArray<unknown>(sec.known_by_characters || sec.known_by);
                  return knowers.some((k) => asString(k).toLowerCase().includes(povLower));
              })
              .map((sec) => asString(sec.id))
              .filter(Boolean)
        : [];

    const castNames = story
        ? asArray<Record<string, unknown>>(story.cast).map((c) => asString(c.name)).filter(Boolean)
        : [];
    const scrubVisible = (raw: string): string => {
        let out = raw.trim();
        if (!out) return '';
        for (const sec of secrets) {
            out = scrubSecretFromText(out, { truth: asString(sec.truth) }, {
                placeholder: '',
                titlePlaceholder: '',
                ignoreWords: castNames
            });
        }
        return out.replace(/\s{2,}/g, ' ').trim();
    };
    const visibleParts: string[] = [];
    if (story) {
        const conceptSurface = scrubVisible(asString(story.concept));
        if (conceptSurface) visibleParts.push(`Premise: ${conceptSurface}`);
        const shape = bookendsShape(formOf(story as never));
        if (sequenceNumber >= shape.first) {
            const incitingSurface = scrubVisible(asString(story.inciting_incident));
            if (incitingSurface) visibleParts.push(`Already-staged inciting surface event: ${incitingSurface}`);
        }
    }
    const sceneGoalSurface = scrubVisible(asString(scene?.objective || scene?.goal));
    if (sceneGoalSurface) visibleParts.push(`Current scene surface focus: ${sceneGoalSurface}`);

    if (!pov && visibleParts.length === 0) return '';
    const lines = [
        pov ? `POV: ${pov}` : '',
        knows.length > 0
            ? `Secrets POV character personally knows (subtext allowed, still do not state truth to the reader): ${knows.join(', ')}`
            : '',
        visibleParts.length > 0
            ? `Already-visible public premise/surface facts (legitimate story texture, NOT secret leaks unless prose reveals the concealed cause in <truth>): ${visibleParts.join(' | ')}`
            : ''
    ].filter(Boolean);
    return `<scene_pov>\n${lines.join('\n')}\n</scene_pov>\n\n`;
}

interface ParagraphLeakGroup {
    index: number;
    text: string;
    leaks: SecretLeak[];
}

function groupLeaksByParagraph(prose: string, leaks: SecretLeak[]): {
    groups: ParagraphLeakGroup[];
    unmatched: SecretLeak[];
} {
    const { paragraphs } = splitScene(prose);
    const byIndex = new Map<number, SecretLeak[]>();
    const unmatched: SecretLeak[] = [];
    for (const leak of leaks) {
        const needle = squash(leak.quote);
        const matchIdx = paragraphs.findIndex((p) => squash(p).includes(needle));
        if (matchIdx === -1) {
            unmatched.push(leak);
            continue;
        }
        const bucket = byIndex.get(matchIdx) || [];
        bucket.push(leak);
        byIndex.set(matchIdx, bucket);
    }
    const groups = Array.from(byIndex.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([index, groupLeaks]) => ({ index, text: paragraphs[index], leaks: groupLeaks }));
    return { groups, unmatched };
}

function acceptableSecretRewrite(original: string, rewrite: string, quotes: readonly string[]): string | null {
    const clean = rewrite.trim();
    if (!clean || clean.toUpperCase() === 'UNCHANGED' || clean === original.trim()) {
        return 'rewrite did not change the passage';
    }
    if (/\n[ \t]*\n/.test(clean)) {
        return 'rewrite split the paragraph into multiple paragraphs';
    }
    const lengthRatio = clean.length / Math.max(1, original.trim().length);
    if (lengthRatio < 0.4 || lengthRatio > 1.8) {
        return 'rewrite changed paragraph length too drastically';
    }
    const squashed = squash(clean);
    if (quotes.some((q) => squash(q).length >= 8 && squashed.includes(squash(q)))) {
        return 'rewrite left the quoted spoiler words intact';
    }
    if (computeChangeRatio(original, clean) > MAX_PARAGRAPH_CHANGE_RATIO) {
        return 'rewrite altered too much of the paragraph';
    }
    return null;
}

async function runBlindCheck(
    ctx: PipelineRuntimeContext,
    paragraphText: string,
    label: string
): Promise<{ confirmed: boolean; summary: string }> {
    try {
        const reply = asString(
            await ctx.callAI(
                `<passage>\n${paragraphText}\n</passage>`,
                SAFEGUARD_PROMPTS.secretBlindCheck,
                false,
                label,
                'review'
            )
        );
        if (!reply.trim()) return { confirmed: true, summary: '' };
        if (isBlindNone(reply)) return { confirmed: false, summary: '' };
        return { confirmed: true, summary: reply.trim() };
    } catch (err) {
        if (isModelStop(err)) throw err;
        console.warn(`[${label}] Blind verification failed; keeping candidate leak:`, err);
        return { confirmed: true, summary: '' };
    }
}

export function toSecretLeakRecords(leaks: readonly SecretLeak[]): SecretLeakRecord[] {
    return leaks.map((leak) => ({
        secretId: leak.secretId,
        secretTitle: leak.secretTitle,
        quote: leak.quote,
        why: leak.why || undefined,
        severity: leak.severity === 'near_spoiler' ? 'near_spoiler' : 'spoiler'
    }));
}

export interface SecretLeakCheckParams {
    story: PipelineStory;
    /** 1-based number of the sequence the scene is in. */
    sequenceNumber: number;
    prose: string;
    scene?: Record<string, unknown>;
    isAudioDrama?: boolean;
    label?: string;
    /** Run the truth-blind second pass on candidate leaks to cut hindsight false positives. */
    verifyBlind?: boolean;
}

export async function checkSceneForSecretLeaks(
    ctx: PipelineRuntimeContext,
    {
        story,
        sequenceNumber,
        prose,
        scene,
        label = 'Secret Leak Check',
        verifyBlind = true
    }: SecretLeakCheckParams
): Promise<SecretLeakCheckResult> {
    const mode = getFeatureOptions().secretLeakCheck;
    const flagOnly = mode === 'flag';
    const untouched: SecretLeakCheckResult = {
        prose,
        leaks: [],
        remainingLeaks: [],
        fixed: false,
        fixedCount: 0,
        droppedHints: 0,
        checked: false,
        flagOnly
    };
    if (mode === 'off' || !prose || prose.trim().length < 200) return untouched;
    const secrets = unrevealedSecretsAt(story, sequenceNumber);
    if (secrets.length === 0) return untouched;

    const { xml, ids, titles, coverById } = secretsBlock(secrets, story);
    const cluesXml = plannedCluesBlock(secrets, sequenceNumber);
    const povXml = scenePovBlock(secrets, scene, story, sequenceNumber);

    let candidates: SecretLeak[];
    let droppedHints = 0;
    try {
        const raw = await ctx.callAI(
            `<unrevealed_secrets>\n${xml}\n</unrevealed_secrets>\n\n${cluesXml}${povXml}<scene_prose>\n${prose}\n</scene_prose>\n\nName every passage that gives a core secret away, or return <leaks></leaks>.`,
            SAFEGUARD_PROMPTS.secretLeakJudge,
            false,
            label,
            'review'
        );
        const parsed = parseSecretLeaks(raw, prose, ids, titles);
        candidates = parsed.filter((leak) => leak.severity !== 'clue_or_prop');
        droppedHints += parsed.length - candidates.length;
    } catch (err) {
        if (isModelStop(err)) throw err;
        console.warn(`[${label}] The leak check could not run; the scene is kept as written:`, err);
        return { ...untouched, checked: true };
    }
    if (candidates.length === 0) return { ...untouched, droppedHints, checked: true };

    const grouped = groupLeaksByParagraph(prose, candidates);
    let groups = grouped.groups;
    const { unmatched } = grouped;

    // Blind verification: confirm each flagged paragraph actually reveals a secret without `<truth>`.
    if (verifyBlind && groups.length > 0) {
        const verifiedGroups: ParagraphLeakGroup[] = [];
        for (const group of groups) {
            const verdict = await runBlindCheck(ctx, group.text, `${label}: Verify`);
            if (verdict.confirmed) {
                verifiedGroups.push(group);
            } else {
                droppedHints += group.leaks.length;
            }
        }
        groups = verifiedGroups;
    }

    const leaks = [...groups.flatMap((g) => g.leaks), ...unmatched];
    if (leaks.length === 0) return { ...untouched, droppedHints, checked: true };
    if (flagOnly) return { ...untouched, leaks, remainingLeaks: leaks, droppedHints, checked: true };

    const coverXml = Array.from(coverById.entries())
        .map(([id, text]) => `- [${id}] ${text}`)
        .join('\n');
    const sharedRedactionContext =
        (coverXml ? `<cover_story>\n${coverXml}\n</cover_story>\n\n` : '') + cluesXml;

    const acceptedReplacements = new Map<number, string>();
    const pendingFeedback = new Map<number, string>();
    let pending = [...groups];

    for (let attempt = 1; attempt <= 2 && pending.length > 0; attempt++) {
        const passLabel = attempt === 1 ? `${label}: Fix` : `${label}: Fix Retry`;
        const passagesPrompt = pending
            .map((group, idx) => {
                const quoteSummary = group.leaks.map((l) => l.quote).join(' | ');
                const whySummary = group.leaks
                    .map((l) => l.why)
                    .filter(Boolean)
                    .join(' ');
                const feedback = pendingFeedback.get(group.index);
                const note = feedback ? ` reason_previous_attempt_failed="${escapeXml(feedback)}"` : '';
                return `<passage n="${idx + 1}" quote="${escapeXml(quoteSummary)}" why="${escapeXml(whySummary)}"${note}>\n${group.text}\n</passage>`;
            })
            .join('\n\n');

        let rewrites: Map<number, string>;
        try {
            const rawFix = asString(
                await ctx.callAI(
                    `${sharedRedactionContext}${passagesPrompt}`,
                    SAFEGUARD_PROMPTS.secretRedaction,
                    false,
                    passLabel,
                    'review'
                )
            );
            rewrites = parseRewrites(rawFix);
        } catch (err) {
            if (isModelStop(err)) throw err;
            console.warn(`[${passLabel}] The leak fix could not run:`, err);
            break;
        }

        const nextPending: ParagraphLeakGroup[] = [];
        for (let idx = 0; idx < pending.length; idx++) {
            const group = pending[idx];
            const rewrite = rewrites.get(idx + 1) || '';
            const problem = acceptableSecretRewrite(
                group.text,
                rewrite,
                group.leaks.map((l) => l.quote)
            );
            if (problem) {
                pendingFeedback.set(group.index, problem);
                nextPending.push(group);
                continue;
            }
            if (verifyBlind) {
                const recheck = await runBlindCheck(ctx, rewrite.trim(), `${label}: Recheck`);
                if (recheck.confirmed) {
                    pendingFeedback.set(
                        group.index,
                        recheck.summary
                            ? `Still gives away: ${recheck.summary}`
                            : 'Rewrite still confirms the secret.'
                    );
                    nextPending.push(group);
                    continue;
                }
            }
            acceptedReplacements.set(group.index, rewrite.trim());
        }
        pending = nextPending;
    }

    const updatedProse =
        acceptedReplacements.size > 0 ? withParagraphsReplaced(prose, acceptedReplacements) : prose;
    const remainingLeaks = [...pending.flatMap((g) => g.leaks), ...unmatched];
    const fixedCount = acceptedReplacements.size;
    return {
        prose: updatedProse,
        leaks,
        remainingLeaks,
        fixed: fixedCount > 0 && remainingLeaks.length === 0,
        fixedCount,
        droppedHints,
        checked: true,
        flagOnly
    };
}
