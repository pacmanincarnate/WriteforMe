/**
 * @module domain/audio/vocalEventVectorStore
 * In-browser hybrid TF-IDF + 12D acoustic vector store translating Drama-3 cues into Breeze 2 controls.
 */

import {
    CANONICAL_VOCAL_EVENTS,
    VOCAL_CONCEPT_LEXICON_12D,
    VOCAL_EVENT_PROTOTYPES,
    VOCAL_EVENT_SYNONYMS,
    type VocalEventPrototype
} from './vocalEventSynonyms';

interface SparseTfidfVec {
    vec: Map<string, number>;
    norm: number;
}

interface PrototypeIndexEntry {
    tag: string;
    sparse: SparseTfidfVec;
    dense: number[];
}

export interface CueResolutionResult {
    kind: 'vocal_event' | 'acting_direction';
    canonicalTags: string[];
    canonicalTag: string | null;
    instructStyle: string | null;
    score: number;
}

/**
 * In-browser Dual-Space Hybrid Vector Store + RAG Reverse-Translator mapping
 * Fish Audio Drama-3 cues and XML prosody tags into Breeze 2 canonical tags/styles.
 */
export class Drama3ToBreezeVectorStore {
    cache: Map<string, CueResolutionResult>;
    maxCacheEntries: number;
    prototypes: VocalEventPrototype[];
    conceptLexicon12D: Record<string, number[]>;
    paralinguisticHeadwordRe: RegExp;
    idf: Map<string, number>;
    protoIndex: PrototypeIndexEntry[];

    constructor() {
        this.cache = new Map();
        this.maxCacheEntries = 512;
        this.prototypes = VOCAL_EVENT_PROTOTYPES;
        this.conceptLexicon12D = VOCAL_CONCEPT_LEXICON_12D;

        this.paralinguisticHeadwordRe =
            /\b(?:breath(?:ing)?|sigh(?:s|ed|ing)?|laugh(?:s|ed|ing|ter)?|chuckl(?:e|es|ed|ing)|giggl(?:e|es|ed|ing)|sob(?:s|bed|bing)?|cry(?:ing|ies)?|whimper(?:s|ed|ing)?|groan(?:s|ed|ing)?|moan(?:s|ed|ing)?|gasp(?:s|ed|ing)?|inhal(?:e|es|ed|ing)|exhal(?:e|es|ed|ing)|pant(?:s|ed|ing)?|cough(?:s|ed|ing)?|sniff(?:s|ed|ing|l(?:e|es|ing))?|scoff(?:s|ed|ing)?|snort(?:s|ed|ing)?|grunt(?:s|ed|ing)?|gulp(?:s|ed|ing)?|swallow(?:s|ed|ing)?|gag(?:s|ged|ging)?|yawn(?:s|ed|ing)?|sneez(?:e|es|ed|ing)|hiccup(?:s|ped|ping)?|burp(?:s|ed|ing)?|pause(?:s|d)?|beat|hum(?:s|med|ming)?|sing(?:s|ing)?|stutter(?:s|ed|ing)?|stammer(?:s|ed|ing)?|throat|tongue|lips)\b/i;

        this.idf = new Map();
        this.protoIndex = [];
        this._buildIndex();
    }

    _stemWord(word: string): string {
        let w = String(word || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
        else if (w.length > 4 && w.endsWith('ies')) w = w.slice(0, -3) + 'y';
        else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2);
        else if (w.length > 3 && w.endsWith('es')) w = w.slice(0, -2);
        else if (w.length > 3 && w.endsWith('s')) w = w.slice(0, -1);
        return w;
    }

    _tokenizeFeatures(text: string): string[] {
        const feats: string[] = [];
        const words = String(text || '')
            .toLowerCase()
            .replace(/[^a-z0-9\s]/g, ' ')
            .split(/\s+/)
            .filter(Boolean);
        for (const rawW of words) {
            const stem = this._stemWord(rawW);
            if (stem) feats.push('w:' + stem);
            const padded = '^' + rawW + '$';
            for (let i = 0; i <= padded.length - 3; i++) {
                feats.push('g:' + padded.slice(i, i + 3));
            }
        }
        return feats;
    }

    _normalizeVec(arr: number[]): number[] {
        let norm = 0;
        for (let i = 0; i < arr.length; i++) norm += arr[i] * arr[i];
        norm = Math.sqrt(norm);
        if (norm <= 1e-8) return arr.slice();
        return arr.map((v) => v / norm);
    }

    _buildSparseTfidf(text: string, useExistingIdf = true): SparseTfidfVec {
        const feats = this._tokenizeFeatures(text);
        const tf = new Map<string, number>();
        for (const f of feats) {
            const w = f.startsWith('w:') ? 2.2 : 1.0;
            tf.set(f, (tf.get(f) || 0) + w);
        }
        const vec = new Map<string, number>();
        let normSq = 0;
        for (const [f, cnt] of tf.entries()) {
            const idfVal = useExistingIdf ? this.idf.get(f) || 1.2 : 1.0;
            const val = cnt * idfVal;
            vec.set(f, val);
            normSq += val * val;
        }
        return { vec, norm: Math.sqrt(normSq) || 1 };
    }

    _buildDenseConceptVec(text: string): { vec: number[]; hits: number } {
        const words = String(text || '')
            .toLowerCase()
            .replace(/[^a-z0-9\s]/g, ' ')
            .split(/\s+/)
            .filter(Boolean);
        const accum = new Array<number>(12).fill(0);
        let hits = 0;
        for (const w of words) {
            const stem = this._stemWord(w);
            const entry = this.conceptLexicon12D[w] || this.conceptLexicon12D[stem];
            if (entry) {
                for (let d = 0; d < 12; d++) accum[d] += entry[d];
                hits++;
            }
        }
        return { vec: this._normalizeVec(accum), hits };
    }

    _cosineSparse(a: SparseTfidfVec, b: SparseTfidfVec): number {
        if (!a || !b || a.norm === 0 || b.norm === 0) return 0;
        let dot = 0;
        for (const [k, v] of a.vec.entries()) {
            const bv = b.vec.get(k);
            if (bv) dot += v * bv;
        }
        return Math.max(0, Math.min(1, dot / (a.norm * b.norm)));
    }

    _cosineDense(a: number[], b: number[]): number {
        if (!a || !b) return 0;
        let dot = 0;
        for (let d = 0; d < 12; d++) dot += a[d] * b[d];
        return Math.max(0, Math.min(1, dot));
    }

    _buildIndex(): void {
        const df = new Map<string, number>();
        for (const p of this.prototypes) {
            const feats = new Set(this._tokenizeFeatures(p.docs));
            for (const f of feats) df.set(f, (df.get(f) || 0) + 1);
        }
        const N = this.prototypes.length;
        for (const [f, count] of df.entries()) {
            this.idf.set(f, Math.log((N + 1) / (count + 1)) + 1.0);
        }
        this.protoIndex = this.prototypes.map((p) => ({
            tag: p.tag,
            sparse: this._buildSparseTfidf(p.docs, true),
            dense: this._normalizeVec(p.vec)
        }));
    }

    _retrieveTopMatch(clauseText: string): {
        tag: string | null;
        hybridScore: number;
        tfidfSim: number;
        denseSim: number;
        hasHeadword: boolean;
    } {
        const clean = String(clauseText || '').trim().toLowerCase();
        if (!clean) {
            return { tag: null, hybridScore: 0, tfidfSim: 0, denseSim: 0, hasHeadword: false };
        }

        if (VOCAL_EVENT_SYNONYMS[clean]) {
            return {
                tag: VOCAL_EVENT_SYNONYMS[clean],
                hybridScore: 1.0,
                tfidfSim: 1.0,
                denseSim: 1.0,
                hasHeadword: true
            };
        }
        const parenDirect = `(${clean})`;
        if (CANONICAL_VOCAL_EVENTS.has(parenDirect)) {
            const normalizedCanon = VOCAL_EVENT_SYNONYMS[clean] || parenDirect;
            return {
                tag: normalizedCanon,
                hybridScore: 1.0,
                tfidfSim: 1.0,
                denseSim: 1.0,
                hasHeadword: true
            };
        }

        const qSparse = this._buildSparseTfidf(clean, true);
        const qDenseInfo = this._buildDenseConceptVec(clean);
        const hasHeadword = this.paralinguisticHeadwordRe.test(clean);

        let best: {
            tag: string | null;
            hybridScore: number;
            tfidfSim: number;
            denseSim: number;
            hasHeadword: boolean;
        } = { tag: null, hybridScore: 0, tfidfSim: 0, denseSim: 0, hasHeadword };
        for (const proto of this.protoIndex) {
            const tfidfSim = this._cosineSparse(qSparse, proto.sparse);
            const denseSim = qDenseInfo.hits > 0 ? this._cosineDense(qDenseInfo.vec, proto.dense) : 0;
            const hybridScore = 0.58 * tfidfSim + 0.42 * denseSim;
            if (hybridScore > best.hybridScore) {
                best = { tag: proto.tag, hybridScore, tfidfSim, denseSim, hasHeadword };
            }
        }
        return best;
    }

    /** Resolves a Drama-3 `[cue]` or legacy `(cue)` into Breeze 2 sound tags and/or acting directions. */
    resolveCue(rawInner: unknown): CueResolutionResult {
        const raw = String(rawInner || '').replace(/^[[(]+|[\])]+$/g, '').trim();
        if (!raw) {
            return {
                kind: 'acting_direction',
                canonicalTags: [],
                canonicalTag: null,
                instructStyle: null,
                score: 0
            };
        }
        const cacheKey = raw.toLowerCase();
        if (this.cache.has(cacheKey)) {
            const cached = this.cache.get(cacheKey)!;
            this.cache.delete(cacheKey);
            this.cache.set(cacheKey, cached);
            return cached;
        }

        let result: CueResolutionResult;
        if (VOCAL_EVENT_SYNONYMS[cacheKey]) {
            result = {
                kind: 'vocal_event',
                canonicalTags: [VOCAL_EVENT_SYNONYMS[cacheKey]],
                canonicalTag: VOCAL_EVENT_SYNONYMS[cacheKey],
                instructStyle: null,
                score: 1.0
            };
        } else if (CANONICAL_VOCAL_EVENTS.has(`(${cacheKey})`)) {
            const canon = VOCAL_EVENT_SYNONYMS[cacheKey] || `(${cacheKey})`;
            result = {
                kind: 'vocal_event',
                canonicalTags: [canon],
                canonicalTag: canon,
                instructStyle: null,
                score: 1.0
            };
        } else {
            const clauses = raw
                .split(/\s*[,;]\s*/)
                .map((c) => c.trim())
                .filter(Boolean);
            const canonicalTags: string[] = [];
            const instructClauses: string[] = [];
            let maxScore = 0;

            for (const clause of clauses) {
                const wordCount = clause.split(/\s+/).filter(Boolean).length;
                const match = this._retrieveTopMatch(clause);
                maxScore = Math.max(maxScore, match.hybridScore);

                const promoteAsSoundEvent =
                    Boolean(match.tag) &&
                    (match.hybridScore >= 0.99 ||
                        (match.hasHeadword && match.hybridScore >= 0.36 && wordCount <= 5) ||
                        (!match.hasHeadword &&
                            wordCount <= 3 &&
                            match.tfidfSim >= 0.32 &&
                            match.hybridScore >= 0.48));

                if (promoteAsSoundEvent && match.tag) {
                    if (!canonicalTags.includes(match.tag)) {
                        canonicalTags.push(match.tag);
                    }
                    if (
                        wordCount >= 3 &&
                        match.hybridScore < 0.99 &&
                        !/^(?:pause|beat)$/i.test(clause)
                    ) {
                        instructClauses.push(clause);
                    }
                } else {
                    instructClauses.push(clause);
                }
            }

            const instructStyle = instructClauses.length > 0 ? instructClauses.join(', ') : null;
            result = {
                kind: canonicalTags.length > 0 ? 'vocal_event' : 'acting_direction',
                canonicalTags,
                canonicalTag: canonicalTags[0] || null,
                instructStyle,
                score: maxScore
            };
        }

        if (this.cache.size >= this.maxCacheEntries) {
            const oldestKey = this.cache.keys().next().value;
            if (oldestKey !== undefined) this.cache.delete(oldestKey);
        }
        this.cache.set(cacheKey, result);
        return result;
    }

    /** Translates Drama-3 paired XML prosody tags into Breeze 2 parenthetical tags and instruct directions. */
    translateXmlToBreeze(text: unknown): { text: string; xmlDirections: string[] } {
        const xmlDirections: string[] = [];
        if (!text) return { text: '', xmlDirections };
        const TAG_MAP: Record<string, { inject: string | null; dir: string }> = {
            whisper: { inject: '(whispers)', dir: 'hushed, close-mic whisper' },
            soft: { inject: null, dir: 'soft, gentle delivery' },
            fast: { inject: null, dir: 'rapid, urgent pace' },
            slow: { inject: null, dir: 'slow, deliberate cadence' },
            forceful: { inject: null, dir: 'forceful, emphatic projection' },
            emphasis: { inject: null, dir: 'emphasized key phrase' },
            stress: { inject: null, dir: 'pointed vocal stress' }
        };
        let hasWhisperTag = false;
        let out = String(text).replace(
            /<(\/?)(whisper|emphasis|stress|soft|fast|slow|forceful)\b[^>]*>/gi,
            (_m, slash: string, tagRaw: string) => {
                const tag = tagRaw.toLowerCase();
                const spec = TAG_MAP[tag];
                if (spec && !slash) {
                    if (!xmlDirections.includes(spec.dir)) xmlDirections.push(spec.dir);
                    if (spec.inject) {
                        hasWhisperTag = true;
                        return ` ${spec.inject} `;
                    }
                }
                return '';
            }
        );
        if (hasWhisperTag) {
            out = out.replace(/(?:\(whispers\)\s*){2,}/g, '(whispers) ');
        }
        return { text: out, xmlDirections };
    }
}

export const drama3ToBreezeStore = new Drama3ToBreezeVectorStore();
