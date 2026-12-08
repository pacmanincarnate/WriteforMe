/**
 * @module domain/audio/voiceProfileValidation
 * Voice description cleanup, usability/boilerplate validation, gender-register contradiction
 * detection, and deterministic variety hashing.
 */

/** Strips leading character names, honorific prefixes, and stale anchor text from a voice description. */
export function cleanCharacterNameFromVoiceProfile(
    rawDesc: unknown,
    namesToStrip: Array<string | undefined | null> = []
): string {
    if (!rawDesc) return '';
    let desc = String(rawDesc).trim();
    const fullNames: string[] = [];
    namesToStrip.filter(Boolean).forEach((n) => {
        const trimmed = String(n).trim();
        if (!trimmed || trimmed.toLowerCase() === 'narrator') return;
        fullNames.push(trimmed);
        const noHonorific = trimmed
            .replace(
                /^(?:Dr\.|Mr\.|Mrs\.|Ms\.|Miss|Capt\.|Captain|Det\.|Detective|Prof\.|Professor|Lord|Lady|Sir|Dame|General|Colonel|Major|Lieutenant|Sergeant|Inspector)\s+/i,
                ''
            )
            .trim();
        if (noHonorific && noHonorific !== trimmed) {
            fullNames.push(noHonorific);
        }
    });

    const sortedNames = Array.from(new Set(fullNames)).sort((a, b) => b.length - a.length);
    sortedNames.forEach((nameStr) => {
        const esc = nameStr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        desc = desc.replace(new RegExp(`^\\[?${esc}\\]?\\s*[:\\-–—]\\s*`, 'i'), '');
        desc = desc.replace(
            new RegExp(`^${esc}\\s+(?:is|has|speaks\\s+with)\\s+(an?\\s+|the\\s+)?`, 'i'),
            (_m, art: string | undefined) =>
                art ? art.charAt(0).toUpperCase() + art.slice(1) : 'A '
        );
        desc = desc.replace(new RegExp(`\\b${esc}'s\\s+voice\\s+is\\s+`, 'gi'), 'A ');
        desc = desc.replace(new RegExp(`\\b${esc}'s\\b`, 'gi'), 'their');
    });

    desc = desc.replace(
        /^A\s+(?:middle-aged|elderly|young adult|teenager|child(?:\s+around\s+\d+\s+years\s+old)?)\s+(?:male|female|neutral)\s+voice\.\s+(?=(?:nine|ten|eleven|twelve|twenty|thirty|forty|fifty|mid-\d\ds?|\d{1,2}\b|a\s+woman\s+in\s+her|a\s+man\s+in\s+his|[a-zA-Z\s]+,\s*(?:female|male)))/i,
        ''
    );

    desc = desc.replace(/^([A-Z][a-zA-Z0-9_\s]{1,25})\s*:\s*/, '');
    desc = desc
        .replace(/\s{2,}/g, ' ')
        .replace(/\s+([.,;])/g, '$1')
        .trim();
    return desc;
}

/** Checks whether a vocal description is a non-placeholder, non-action vocal description. */
export function isUsableVocalDescription(text: unknown): boolean {
    if (!text || typeof text !== 'string') return false;
    let trimmed = text.trim();
    trimmed = trimmed.replace(/^["“”']\s*|\s*["“”']$/g, '').trim();
    if (trimmed.length < 15 || trimmed.length > 2048) return false;
    if (/^(?:standard|standard rhythm and tone|distinct speech cadence|n\/a|none|default|unknown)$/i.test(trimmed)) {
        return false;
    }
    if (
        /\b(?:undefined|null)\b/i.test(trimmed) ||
        /\b(?:doesn't look up|shakes his head|shakes her head|laughs,\s+a|sets the|rubs his|reaches out)\b/i.test(
            trimmed
        )
    ) {
        return false;
    }
    return true;
}

/** Detects legacy template boilerplate voice descriptions slated for re-synthesis. */
export function isLegacyBoilerplateVoiceProfile(text: unknown): boolean {
    if (!text || typeof text !== 'string') return false;
    const trimmed = text.trim().replace(/^["“”']\s*|\s*["“”']$/g, '').trim();
    return /^A\s+[a-z-]+,\s+(?:child(?:\s+around\s+\d+\s+years\s+old)?|teenager|young adult|middle-aged|elderly)\s+(?:male|female|neutral)\s+voice,\s+with\s+a\s+(?:fast|medium|slow|measured)\s+pace,\s+(?:high|medium|low)\s+pitch,\s+and\s+a\s+(?:slightly\s+)?[a-z-]+(?:,\s+[a-z-]+)?\s+tone,\s+suitable\s+for\s+/i.test(
        trimmed
    );
}

/** Validates whether a vocal description specifies both voice gender/register and acoustic dimensions. */
export function isValidVoiceDesignProfile(text: unknown): boolean {
    if (!isUsableVocalDescription(text)) return false;
    if (isLegacyBoilerplateVoiceProfile(text)) return false;
    const trimmed = String(text).trim();
    const hasGender =
        /\b(male|female|neutral|man|woman|boy|girl|androgynous|baritone|tenor|bass|soprano|alto|contralto|mezzo)\b/i.test(
            trimmed
        );
    const hasAcousticDimension =
        /\b(pitch|pitched|pace|paced|slow|fast|moderate|medium|low|high|deep|crisp|hoarse|mellow|sweet|rich|powerful|magnetic|calm|gentle|serious|lively|composed|soothing|cheerful|intense|timbre|tone|voice|cadence|delivery|raspy|gravelly|velvety|warm|smooth|breathy|breathiness|deliberate|pauses|rapid-fire|years?\s+old|young|middle-aged|elderly|teenager|child|adult|twenties|thirties|forties|fifties|sixties|suitable\s+for|audiobook|narration|audio\s+drama|voice-over|broadcast|meditation)\b/i.test(
            trimmed
        );
    return hasGender && hasAcousticDimension;
}

/** Detects mismatched gender or age cues paired with incompatible vocal register terms. */
export function hasGenderRegisterContradiction(text: unknown): boolean {
    if (!text || typeof text !== 'string') return false;
    const trimmed = text.trim();
    if (!trimmed) return false;
    const hasFemale = /\b(female|woman|girl|mother|sister|lady|matron)\b/i.test(trimmed);
    const hasMale = /\b(male|man|boy|father|brother)\b/i.test(trimmed);
    const hasChild = /\bchild(?:\s+around\s+\d+\s+years?\s+old)?\b/i.test(trimmed);
    const hasMaleLowReg = /\b(baritone|bass)\b/i.test(trimmed);
    const hasFemaleReg = /\b(soprano|mezzo-soprano|contralto)\b/i.test(trimmed);
    const hasAdultLowReg = /\b(baritone|bass|contralto|deep\s+low)\b/i.test(trimmed);
    if (hasFemale && !hasMale && hasMaleLowReg) return true;
    if (hasMale && !hasFemale && hasFemaleReg) return true;
    if (hasChild && hasAdultLowReg) return true;
    return false;
}

/** Deterministic FNV-1a 32-bit unsigned hash used for differentiating ensemble voices. */
export function computeVoiceVarietyHash(rawText: unknown): number {
    const s = String(rawText || 'character')
        .toLowerCase()
        .trim();
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return Math.abs(h >>> 0);
}
