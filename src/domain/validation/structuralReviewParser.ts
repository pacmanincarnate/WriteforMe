/**
 * @module domain/validation/structuralReviewParser
 * 3-tier reviewer PASS/FAIL verdict and structured issue/character-brief XML/text parsers.
 */

import { decodeXmlEntities, extractTag, extractTagList } from '@/utils';

export interface ReviewIssueItem {
    severity: string;
    category: string;
    description: string;
    location: string;
    fix_suggestion: string;
    fixSuggestion: string;
}

export interface ReviewCharacterBrief {
    id: string;
    name: string;
    role: string;
    core_flaw: string;
    core_desire: string;
    vocal_cadence: string;
}

export interface ExtractedReviewStatus {
    status: 'PASS' | 'FAIL' | string;
    reasons: string[];
    critique: string;
    briefs: ReviewCharacterBrief[];
    issues: ReviewIssueItem[];
    isValid: boolean;
}

/** Extracts reviewer PASS/FAIL verdict, deviation reasons, issues, and new character briefs using 3-tier parsing. */
export function extractReviewStatus(rawOutput: unknown): ExtractedReviewStatus {
    if (!rawOutput || typeof rawOutput !== 'string') {
        return {
            status: 'FAIL',
            reasons: ['Empty reviewer output'],
            critique: '',
            briefs: [],
            issues: [],
            isValid: false
        };
    }

    const cleanText = rawOutput.trim();

    try {
        const statusTag = extractTag(cleanText, 'status') || extractTag(cleanText, 'verdict');
        if (statusTag) {
            const rawStatus = statusTag.toUpperCase().trim();
            const status: 'PASS' | 'FAIL' =
                rawStatus.includes('PASS') && !rawStatus.includes('FAIL') ? 'PASS' : 'FAIL';
            const critique =
                extractTag(cleanText, 'critique_analysis') || extractTag(cleanText, 'critique') || '';

            let reasons: string[] = [];
            const deviationReasonsTag = extractTag(cleanText, 'deviation_reasons');
            if (deviationReasonsTag) {
                const reasonList = extractTagList(deviationReasonsTag, 'reason');
                if (reasonList && reasonList.length > 0) {
                    reasons = reasonList.map((r) => decodeXmlEntities(r.trim())).filter(Boolean);
                } else {
                    reasons = deviationReasonsTag
                        .split('\n')
                        .map((l) => l.replace(/^[-*]\s*/, '').trim())
                        .filter(Boolean);
                }
            }

            const issues: ReviewIssueItem[] = [];
            const issuesBlock = extractTag(cleanText, 'issues');
            if (issuesBlock) {
                const issueBlocks = extractTagList(issuesBlock, 'issue');
                for (const b of issueBlocks) {
                    const fixSugg = decodeXmlEntities(
                        extractTag(b, 'fix_suggestion') || extractTag(b, 'fixSuggestion') || ''
                    );
                    issues.push({
                        severity: (extractTag(b, 'severity') || 'CRITICAL').toUpperCase().trim(),
                        category: (extractTag(b, 'category') || 'CHOREOGRAPHY').toUpperCase().trim(),
                        description: decodeXmlEntities(extractTag(b, 'description') || ''),
                        location: decodeXmlEntities(extractTag(b, 'location') || ''),
                        fix_suggestion: fixSugg,
                        fixSuggestion: fixSugg
                    });
                }
            }

            if (reasons.length === 0 && issues.length > 0) {
                reasons = issues.map((iss) => iss.description).filter(Boolean);
            }

            const briefs: ReviewCharacterBrief[] = [];
            const briefsBlock = extractTag(cleanText, 'new_character_briefs');
            if (briefsBlock) {
                const briefBlocks = extractTagList(briefsBlock, 'brief');
                for (const b of briefBlocks) {
                    briefs.push({
                        id:
                            extractTag(b, 'id') ||
                            `C_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
                        name: decodeXmlEntities(extractTag(b, 'name') || ''),
                        role: decodeXmlEntities(extractTag(b, 'role') || ''),
                        core_flaw: decodeXmlEntities(extractTag(b, 'core_flaw') || ''),
                        core_desire: decodeXmlEntities(extractTag(b, 'core_desire') || ''),
                        vocal_cadence: decodeXmlEntities(extractTag(b, 'vocal_cadence') || '')
                    });
                }
            }

            return {
                status,
                reasons,
                critique: decodeXmlEntities(critique),
                briefs,
                issues,
                isValid: true
            };
        }
    } catch {
        // Fall back to pattern matching when XML extraction encounters malformed markup
    }

    const statusPatterns = [
        /^(?:status|verdict|review_status|decision)\s*:\s*['"]?(PASS|FAIL)['"]?/im,
        /\[(?:STATUS|VERDICT)\]\s*:\s*(PASS|FAIL)/i,
        /(?:STATUS|VERDICT)\s*=\s*(PASS|FAIL)/i,
        /^\s*Verdict\s*:\s*(PASS|FAIL)/im,
        /^\s*Status\s*:\s*(PASS|FAIL)/im
    ];

    let extractedStatus: string | null = null;
    for (const pattern of statusPatterns) {
        const match = cleanText.match(pattern);
        if (match) {
            extractedStatus = match[1].toUpperCase().trim();
            break;
        }
    }

    if (extractedStatus) {
        const reasons: string[] = [];
        const reasonMatch = cleanText.match(
            /(?:deviation_reasons|reasons|critical_issues)\s*:\s*([\s\S]*?)(?=\n[a-z_]+:|$)/i
        );
        if (reasonMatch) {
            const lines = reasonMatch[1].split('\n');
            for (const line of lines) {
                const trimmed = line.trim().replace(/^[-*]\s*/, '').trim();
                if (trimmed && trimmed !== '[]') reasons.push(trimmed);
            }
        }

        const critMatch = cleanText.match(
            /(?:critique_analysis|critique|analysis)\s*:\s*([\s\S]*?)(?=\n[a-z_]+:|$)/i
        );
        const critique = critMatch ? critMatch[1].trim() : cleanText;

        return { status: extractedStatus, reasons, critique, briefs: [], issues: [], isValid: true };
    }

    if (cleanText.length > 2000 && !cleanText.match(/status|verdict|review_status|decision/i)) {
        return {
            status: 'PASS',
            reasons: [],
            critique: 'Reviewer produced unstructured output; auto-passing.',
            briefs: [],
            issues: [],
            isValid: false
        };
    }

    const upper = cleanText.toUpperCase();
    const hasPass = upper.includes('PASS');
    const hasFail = upper.includes('FAIL');

    if (hasPass && !hasFail) {
        return { status: 'PASS', reasons: [], critique: cleanText, briefs: [], issues: [], isValid: true };
    }

    const reasons: string[] = [];
    const lines = cleanText.split('\n');
    for (const line of lines) {
        const t = line.trim();
        if ((t.startsWith('-') || t.startsWith('*')) && t.length > 5) {
            reasons.push(t.replace(/^[-*]\s*/, ''));
        }
    }

    return {
        status: 'FAIL',
        reasons: reasons.length > 0 ? reasons : ['Reviewer indicated failure or non-conformance'],
        critique: cleanText,
        briefs: [],
        issues: [],
        isValid: hasFail
    };
}

/** Extracts structured review issues from `<issue>`, `<deviation_reasons>`, or markdown bullets. */
export function parseIssuesFromReview(reviewText: unknown): ReviewIssueItem[] {
    if (!reviewText || typeof reviewText !== 'string') return [];

    try {
        const issues: ReviewIssueItem[] = [];
        const issueBlocks = extractTagList(reviewText, 'issue');
        if (issueBlocks && issueBlocks.length > 0) {
            for (const b of issueBlocks) {
                const fixSugg = decodeXmlEntities(
                    extractTag(b, 'fix_suggestion') || extractTag(b, 'fixSuggestion') || ''
                );
                issues.push({
                    severity: String(extractTag(b, 'severity') || 'MINOR').toUpperCase().trim(),
                    category: String(extractTag(b, 'category') || 'STYLE').toUpperCase().trim(),
                    description: decodeXmlEntities(extractTag(b, 'description') || ''),
                    location: decodeXmlEntities(extractTag(b, 'location') || ''),
                    fix_suggestion: fixSugg,
                    fixSuggestion: fixSugg
                });
            }
            if (issues.length > 0) return issues;
        }

        const devTag = extractTag(reviewText, 'deviation_reasons');
        if (devTag) {
            const reasonBlocks = extractTagList(devTag, 'reason');
            if (reasonBlocks && reasonBlocks.length > 0) {
                return reasonBlocks.map((r) => ({
                    severity: 'MAJOR',
                    category: 'STYLE',
                    description: decodeXmlEntities(r.trim()),
                    location: '',
                    fix_suggestion: '',
                    fixSuggestion: ''
                }));
            }
        }
    } catch (e) {
        console.warn('Failed to parse issues from review as XML:', e);
    }

    const lines = reviewText.split('\n');
    const issues: ReviewIssueItem[] = [];
    for (const line of lines) {
        if (issues.length >= 5) {
            console.warn('Regex fallback parsed >5 issues, likely hallucinated output. Capping at 5.');
            break;
        }
        const trimmed = line.trim();
        if (trimmed.startsWith('-') || trimmed.startsWith('*')) {
            const cleanDesc = trimmed
                .replace(/^[-*]\s*/, '')
                .replace(/['"[\]]/g, '')
                .trim();
            if (
                cleanDesc &&
                !cleanDesc.toLowerCase().includes('yaml') &&
                !cleanDesc.toLowerCase().includes('schema') &&
                !cleanDesc.toLowerCase().includes('xml')
            ) {
                issues.push({
                    severity: 'MAJOR',
                    category: 'STYLE',
                    description: cleanDesc,
                    location: '',
                    fix_suggestion: '',
                    fixSuggestion: ''
                });
            }
        }
    }
    return issues;
}
