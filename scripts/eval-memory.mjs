#!/usr/bin/env node
/**
 * Read-only universal health & grounding evaluator for UnifiedStoryMemory snapshots.
 * Usage:
 *   node scripts/eval-memory.mjs                 # scans data/stories/*.json
 *   node scripts/eval-memory.mjs path/to/file.json [...]
 *   node scripts/eval-memory.mjs --json          # JSON output
 */

import fs from 'node:fs';
import path from 'node:path';

const LEADING_ARTICLE_RX = /^(?:the|a|an)\s+/i;
const LEADING_POSSESSIVE_RX = /^(?:[a-z0-9]+['’]s|his|her|their|its|my|our|your)\s+/i;
const DESCRIPTIVE_CLAUSE_RX = /\s+(?:with|in|at|on|from|behind|near|beside|under|parked|sitting)\b.*$/i;

const GENERIC_ALIAS_FILLER = new Set([
    'thing', 'stuff', 'item', 'object', 'piece', 'part', 'one', 'other',
    'that', 'this', 'it', 'spot', 'place', 'tab'
]);

const QUOTE_STOP_WORDS = new Set([
    'the', 'and', 'for', 'that', 'this', 'with', 'from', 'was', 'were', 'are',
    'his', 'her', 'its', 'their', 'she', 'him', 'has', 'had', 'have', 'not',
    'but', 'into', 'out', 'off', 'over', 'back', 'then', 'than'
]);

function normalizeText(text) {
    return String(text || '')
        .toLowerCase()
        .replace(/[‘’`]/g, "'")
        .replace(/[“”]/g, '"')
        .replace(/[—–]/g, ' ')
        .replace(/[^a-z0-9'\s]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function normalizeEntityTokens(raw) {
    const cleaned = String(raw || '')
        .toLowerCase()
        .replace(/[’`]/g, "'")
        .replace(LEADING_ARTICLE_RX, '')
        .replace(LEADING_POSSESSIVE_RX, '')
        .replace(DESCRIPTIVE_CLAUSE_RX, '')
        .replace(/[^a-z0-9\s]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    return cleaned ? cleaned.split(' ').filter(Boolean) : [];
}

function tokenJaccard(a, b) {
    if (a.length === 0 || b.length === 0) return 0;
    const sa = new Set(a);
    const sb = new Set(b);
    let shared = 0;
    for (const t of sa) {
        if (sb.has(t)) shared++;
    }
    return shared / (sa.size + sb.size - shared);
}

function textMatchesLabel(text, label) {
    const clean = String(label || '').trim().toLowerCase();
    if (!clean) return false;
    const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i');
    return rx.test(String(text || ''));
}

function isAcceptableAlias(alias, canonicalName) {
    const clean = String(alias || '').trim().replace(/\s+/g, ' ');
    if (clean.length < 3) return false;
    if (clean.toLowerCase() === String(canonicalName || '').trim().toLowerCase()) return false;
    const words = clean.split(' ').filter(Boolean);
    if (words.length > 4 || clean.length > 40) return false;
    const bare = clean.toLowerCase().replace(LEADING_ARTICLE_RX, '').trim();
    if (bare.length < 3 || GENERIC_ALIAS_FILLER.has(bare)) return false;
    return true;
}

function parseSeq(coord) {
    const m = /^(\d+)\./.exec(String(coord || ''));
    return m ? parseInt(m[1], 10) : 0;
}

function extractProseText(entry) {
    if (!entry) return '';
    if (typeof entry === 'string') return entry;
    if (typeof entry === 'object') {
        return String(entry.final || entry.prose || entry.draft || '');
    }
    return '';
}

function assessQuote(quote, proseText) {
    const raw = String(quote || '').trim();
    if (!raw) return 'empty';
    const normProse = normalizeText(proseText);
    if (!normProse) return 'ungrounded';

    const segments = raw
        .split(/\s*(?:\.{3}|…)\s*/)
        .map(normalizeText)
        .filter((s) => s.length >= 4);
    if (segments.length === 0) return 'empty';

    let searchFrom = 0;
    let allExact = true;
    for (const seg of segments) {
        const idx = normProse.indexOf(seg, searchFrom);
        if (idx === -1) {
            allExact = false;
            break;
        }
        searchFrom = idx + seg.length;
    }
    if (allExact) return 'grounded';

    const allTokens = normalizeText(raw).split(' ').filter((t) => t.length >= 3);
    const contentTokens = allTokens.filter((t) => !QUOTE_STOP_WORDS.has(t));
    const qTokens = contentTokens.length > 0 ? contentTokens : allTokens;
    if (qTokens.length === 0) return 'empty';

    const pTokens = normProse.split(' ');
    const qSet = new Set(qTokens);
    const windowSize = Math.max(allTokens.length * 3, 28);
    let bestHits = 0;

    if (pTokens.length <= windowSize) {
        const pSet = new Set(pTokens);
        for (const t of qSet) {
            if (pSet.has(t)) bestHits++;
        }
    } else {
        const counts = new Map();
        let matched = 0;
        for (let i = 0; i < pTokens.length; i++) {
            const addTok = pTokens[i];
            if (qSet.has(addTok)) {
                const c = counts.get(addTok) || 0;
                counts.set(addTok, c + 1);
                if (c === 0) matched++;
            }
            if (i >= windowSize) {
                const remTok = pTokens[i - windowSize];
                if (qSet.has(remTok)) {
                    const c = (counts.get(remTok) || 1) - 1;
                    counts.set(remTok, c);
                    if (c === 0) matched--;
                }
            }
            if (matched > bestHits) bestHits = matched;
        }
    }

    const ratio = bestHits / qSet.size;
    if (ratio >= 0.75) return 'grounded';
    if (ratio >= 0.4) return 'paraphrase';
    return 'ungrounded';
}

function collectJsonFiles(targets) {
    const out = [];
    for (const target of targets) {
        if (!fs.existsSync(target)) continue;
        const stat = fs.statSync(target);
        if (stat.isFile() && target.endsWith('.json')) {
            out.push(target);
        } else if (stat.isDirectory()) {
            for (const entry of fs.readdirSync(target)) {
                if (entry.endsWith('.json')) {
                    out.push(path.join(target, entry));
                }
            }
        }
    }
    return out.sort();
}

function evaluateStory(filePath, story) {
    const mem = story?.memory;
    if (!mem || mem.version !== 1 || !mem.entities) return null;

    const entities = Object.values(mem.entities).filter((e) => e && !e.merged_into_id);
    const nonChar = entities.filter((e) => e.primitive !== 'world' && e.primitive !== 'character_ref');
    const charIds = new Set(entities.filter((e) => e.primitive === 'character_ref').map((e) => e.id));

    // Duplicates
    let duplicates = 0;
    for (let i = 0; i < nonChar.length; i++) {
        const ta = normalizeEntityTokens(nonChar[i].canonical_name);
        for (let j = i + 1; j < nonChar.length; j++) {
            if (nonChar[i].primitive !== nonChar[j].primitive) continue;
            const tb = normalizeEntityTokens(nonChar[j].canonical_name);
            if (tokenJaccard(ta, tb) >= 0.85) duplicates++;
        }
    }

    // Low-signal aliases
    let lowSignalAliases = 0;
    for (const ent of nonChar) {
        for (const alias of ent.aliases || []) {
            if (!isAcceptableAlias(alias, ent.canonical_name)) lowSignalAliases++;
        }
    }

    // Orphan places (including parenthetical aliases on legacy stories)
    const places = entities.filter((e) => e.primitive === 'place');
    let orphanPlaces = 0;
    for (const child of places) {
        if (child.parent_place_id) continue;
        const hasMatch = places.some((parent) => {
            if (parent.id === child.id) return false;
            return [parent.canonical_name, ...(parent.aliases || [])].some((lbl) => {
                const raw = String(lbl || '').trim();
                const candidates = [raw];
                const parenMatch = /^([^()]+?)\s*\(([^()]+)\)\s*$/.exec(raw);
                if (parenMatch) {
                    candidates.push(parenMatch[1].trim(), parenMatch[2].trim());
                }
                return candidates.some(
                    (clean) => clean.length >= 6 && clean.length < child.canonical_name.length && textMatchesLabel(child.canonical_name, clean)
                );
            });
        });
        if (hasMatch) orphanPlaces++;
    }

    // Custody mismatches
    const slots = Array.isArray(mem.state_slots) ? mem.state_slots : [];
    let custodyMismatches = 0;
    for (const slot of slots) {
        if (slot.valid_until_coord !== null || slot.slot_key !== 'custody_state' || slot.value !== 'carried') continue;
        const ent = mem.entities[slot.entity_id];
        const holder = ent?.attached_to ? mem.entities[ent.attached_to] : null;
        if (holder?.primitive === 'place') custodyMismatches++;
    }

    // Flags
    const flags = (Array.isArray(mem.pinned_flags) ? mem.pinned_flags : []).filter((f) => f.resolved_at_coord === null);
    const currentDay = Number.isFinite(mem.world_clock?.story_day) ? mem.world_clock.story_day : 0;
    const currentSeq = parseSeq(mem.world_clock?.last_coord);
    let overdueFlags = 0;
    for (const flag of flags) {
        const isPastDue = typeof flag.due_day === 'number' && flag.due_day < currentDay;
        const ageSeq = currentSeq > 0 ? currentSeq - parseSeq(flag.created_coord) : 0;
        if (isPastDue || (flag.flag_kind !== 'hazard' && ageSeq >= 3)) overdueFlags++;
    }

    // Canon metrics
    const activeCanon = (Array.isArray(mem.canon_entries) ? mem.canon_entries : []).filter((c) => c.status === 'active');
    const sqCanon = activeCanon.filter((c) => c.topic === 'Status Quo Setting' || c.topic === 'World Bible Setting');
    let statusQuoDup = false;
    if (sqCanon.length >= 2) {
        const firstNorm = sqCanon[0].statement.replace(/\s+/g, ' ').trim();
        statusQuoDup = sqCanon.slice(1).some((later) => {
            const laterNorm = later.statement.replace(/\s+/g, ' ').trim();
            return laterNorm.length >= 60 && firstNorm.includes(laterNorm);
        });
    }
    const charLinkedCanon = activeCanon.filter(
        (c) => Array.isArray(c.entity_ids) && c.entity_ids.some((id) => charIds.has(id))
    ).length;

    const proseDerived = activeCanon.filter((c) => c.authority === 'prose_derived');
    const injectedCanon = proseDerived.filter((c) => (c.times_injected || 0) > 0).length;
    const referencedCanon = proseDerived.filter((c) => (c.times_referenced || 0) > 0).length;

    // Quote grounding across active prose_derived canon & active slots with source prose
    const proseMap = story?.prose && typeof story.prose === 'object' ? story.prose : {};
    const resolveProse = (coord) => {
        if (!coord) return '';
        if (proseMap[coord]) return extractProseText(proseMap[coord]);
        const m = /^(\d+)\.(\d+)$/.exec(String(coord).trim());
        if (m) {
            const zeroKey = `${parseInt(m[1], 10) - 1}-${parseInt(m[2], 10) - 1}`;
            if (proseMap[zeroKey]) return extractProseText(proseMap[zeroKey]);
        }
        return '';
    };
    const grounding = { grounded: 0, paraphrase: 0, ungrounded: 0, empty: 0, noProse: 0 };
    const checkRecord = (quote, coord) => {
        if (!String(quote || '').trim()) {
            grounding.empty++;
            return;
        }
        const proseText = resolveProse(coord);
        if (!proseText) {
            grounding.noProse++;
            return;
        }
        grounding[assessQuote(quote, proseText)]++;
    };
    for (const c of proseDerived) checkRecord(c.quote_evidence, c.created_coord || c.valid_from_coord);
    for (const s of slots) {
        const sCoord = s.created_coord || s.valid_from_coord;
        if (s.valid_until_coord === null && sCoord && sCoord !== '0.0') {
            checkRecord(s.quote_evidence, sCoord);
        }
    }
    const checkedQuotes = grounding.grounded + grounding.paraphrase + grounding.ungrounded;
    const groundingPct = checkedQuotes > 0
        ? Math.round(((grounding.grounded + grounding.paraphrase) / checkedQuotes) * 100)
        : null;

    return {
        file: path.basename(filePath),
        title: String(story.title || path.basename(filePath, '.json')).slice(0, 32),
        day: currentDay,
        entities: entities.length,
        duplicates,
        lowSignalAliases,
        orphanPlaces,
        custodyMismatches,
        activeFlags: flags.length,
        overdueFlags,
        activeCanon: activeCanon.length,
        statusQuoPct: activeCanon.length > 0 ? Math.round((sqCanon.length / activeCanon.length) * 100) : 0,
        statusQuoDup,
        charLinkedCanon,
        injectedCanon,
        referencedCanon,
        grounding,
        groundingPct
    };
}

const args = process.argv.slice(2);
const asJson = args.includes('--json');
const targets = args.filter((a) => !a.startsWith('--'));
const files = collectJsonFiles(targets.length > 0 ? targets : [path.join('data', 'stories')]);

const results = [];
for (const file of files) {
    try {
        const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
        const story = parsed?.memory?.version === 1
            ? parsed
            : parsed?.data?.memory?.version === 1
                ? parsed.data
                : parsed;
        const row = evaluateStory(file, story);
        if (row) results.push(row);
    } catch {
        // Ignore unreadable or non-story JSON files
    }
}

if (asJson) {
    console.log(JSON.stringify(results, null, 2));
    process.exit(0);
}

if (results.length === 0) {
    console.log('No stories with UnifiedStoryMemory v1 found.');
    process.exit(0);
}

console.log(
    [
        'Story'.padEnd(28),
        'Ent'.padStart(4),
        'Dup'.padStart(4),
        'Als'.padStart(4),
        'Orp'.padStart(4),
        'Cus'.padStart(4),
        'Flg'.padStart(7),
        'SQ%'.padStart(5),
        'SQd'.padStart(4),
        'Chr'.padStart(4),
        'QGrnd'.padStart(7)
    ].join(' ')
);
console.log('-'.repeat(85));

const totals = {
    entities: 0,
    duplicates: 0,
    lowSignalAliases: 0,
    orphanPlaces: 0,
    custodyMismatches: 0,
    activeFlags: 0,
    overdueFlags: 0,
    activeCanon: 0,
    charLinkedCanon: 0,
    groundedOk: 0,
    groundedChecked: 0
};

for (const r of results) {
    const flgStr = `${r.overdueFlags}/${r.activeFlags}`;
    const qStr = r.groundingPct === null ? 'n/a' : `${r.groundingPct}%`;
    console.log(
        [
            r.title.slice(0, 28).padEnd(28),
            String(r.entities).padStart(4),
            String(r.duplicates).padStart(4),
            String(r.lowSignalAliases).padStart(4),
            String(r.orphanPlaces).padStart(4),
            String(r.custodyMismatches).padStart(4),
            flgStr.padStart(7),
            `${r.statusQuoPct}%`.padStart(5),
            (r.statusQuoDup ? 'YES' : 'no').padStart(4),
            String(r.charLinkedCanon).padStart(4),
            qStr.padStart(7)
        ].join(' ')
    );
    totals.entities += r.entities;
    totals.duplicates += r.duplicates;
    totals.lowSignalAliases += r.lowSignalAliases;
    totals.orphanPlaces += r.orphanPlaces;
    totals.custodyMismatches += r.custodyMismatches;
    totals.activeFlags += r.activeFlags;
    totals.overdueFlags += r.overdueFlags;
    totals.activeCanon += r.activeCanon;
    totals.charLinkedCanon += r.charLinkedCanon;
    totals.groundedOk += r.grounding.grounded + r.grounding.paraphrase;
    totals.groundedChecked += r.grounding.grounded + r.grounding.paraphrase + r.grounding.ungrounded;
}

console.log('-'.repeat(85));
const totalQ = totals.groundedChecked > 0 ? `${Math.round((totals.groundedOk / totals.groundedChecked) * 100)}%` : 'n/a';
console.log(
    `Totals (${results.length} stories): entities=${totals.entities}, dup=${totals.duplicates}, ` +
    `lowAlias=${totals.lowSignalAliases}, orphanPlaces=${totals.orphanPlaces}, custodyMismatch=${totals.custodyMismatches}, ` +
    `overdueFlags=${totals.overdueFlags}/${totals.activeFlags}, charCanon=${totals.charLinkedCanon}, quoteGrounded=${totalQ}`
);
