/**
 * @module domain/audio/dramaStagingVerbs
 * Past-tense conjugation of staging verbs and narrator-sentence formatting for
 * physical-action bracket clauses.
 */

const _PAST_IRREGULAR_VERBS: Record<string, string> = {
    lean: 'leaned',
    slam: 'slammed',
    reach: 'reached',
    step: 'stepped',
    look: 'looked',
    glance: 'glanced',
    stare: 'stared',
    gaze: 'gazed',
    turn: 'turned',
    nod: 'nodded',
    shrug: 'shrugged',
    shake: 'shook',
    pull: 'pulled',
    push: 'pushed',
    grab: 'grabbed',
    clutch: 'clutched',
    set: 'set',
    sit: 'sat',
    stand: 'stood',
    walk: 'walked',
    run: 'ran',
    hold: 'held',
    draw: 'drew',
    point: 'pointed',
    drop: 'dropped',
    toss: 'tossed',
    wipe: 'wiped',
    pat: 'patted',
    cross: 'crossed',
    wave: 'waved',
    touch: 'touched',
    open: 'opened',
    close: 'closed',
    unlock: 'unlocked',
    lock: 'locked',
    frown: 'frowned',
    smirk: 'smirked',
    grin: 'grinned',
    blink: 'blinked',
    wink: 'winked',
    slump: 'slumped',
    collapse: 'collapsed',
    rub: 'rubbed',
    pace: 'paced',
    lunge: 'lunged',
    settle: 'settled',
    shift: 'shifted',
    raise: 'raised',
    adjust: 'adjusted',
    tap: 'tapped',
    button: 'buttoned',
    unbutton: 'unbuttoned',
    rise: 'rose',
    keep: 'kept',
    throw: 'threw',
    place: 'placed',
    pick: 'picked',
    tremble: 'trembled',
    quiver: 'quivered',
    tighten: 'tightened'
};

function _conjugateStagingVerbPast(rawVerb: string): string {
    const lower = String(rawVerb || '').toLowerCase();
    if (!lower) return '';
    const candidates = [lower];
    if (lower.endsWith('ing')) {
        const stem = lower.slice(0, -3);
        candidates.push(stem, stem + 'e');
        if (stem.length >= 2 && stem[stem.length - 1] === stem[stem.length - 2]) {
            candidates.push(stem.slice(0, -1));
        }
    } else if (lower.endsWith('ies')) {
        candidates.push(lower.slice(0, -3) + 'y');
    } else if (lower.endsWith('es')) {
        candidates.push(lower.slice(0, -2), lower.slice(0, -1));
    } else if (lower.endsWith('s')) {
        candidates.push(lower.slice(0, -1));
    } else if (lower.endsWith('ed')) {
        candidates.push(lower);
    }
    for (const c of candidates) {
        if (Object.prototype.hasOwnProperty.call(_PAST_IRREGULAR_VERBS, c)) {
            return _PAST_IRREGULAR_VERBS[c];
        }
    }
    if (lower.endsWith('ed')) return lower;
    if (lower.endsWith('ing')) {
        const stem = lower.slice(0, -3);
        if (stem.endsWith('c')) return stem + 'ked';
        if (Object.prototype.hasOwnProperty.call(_PAST_IRREGULAR_VERBS, stem + 'e')) {
            return _PAST_IRREGULAR_VERBS[stem + 'e'];
        }
        if (stem.length >= 2 && stem[stem.length - 1] === stem[stem.length - 2]) {
            return stem.slice(0, -1) + 'ed';
        }
        if (/(?:clos|gaz|smil|rac|pac|lung|plac|wip|shak|rais|settl)/.test(stem)) {
            return stem + 'ed';
        }
        return stem + 'ed';
    }
    if (lower.endsWith('es') && /(?:ch|sh|ss|x|z)es$/.test(lower)) {
        return lower.slice(0, -2) + 'ed';
    }
    if (lower.endsWith('s')) {
        const base = lower.slice(0, -1);
        return base.endsWith('e') ? base + 'd' : base + 'ed';
    }
    return lower;
}

export function _formatPhysicalClauseAsNarratorSentence(rawClause: string, speaker: string): string {
    const clause = String(rawClause || '').trim().replace(/^[,\s;]+|[,\s;.]+$/g, '');
    if (!clause) return '';
    const oneWordSubjMatch = clause.match(/^(his|her|their|the)\s+([a-z]+)\s+([a-z]+)$/i);
    const leadVerbMatch = clause.match(/^([A-Za-z]+)(?:\s+([\s\S]+))?$/);
    let sentence: string;
    if (oneWordSubjMatch) {
        const past = _conjugateStagingVerbPast(oneWordSubjMatch[3]);
        sentence = `${oneWordSubjMatch[1]} ${oneWordSubjMatch[2]} ${past}`;
    } else if (/^(?:his|her|their|the|a|an)\b/i.test(clause)) {
        sentence = clause.replace(
            /^((?:his|her|their|the|a|an)\s+[a-z]+)\s+([a-z]+(?:ing|s|es))\b/i,
            (_, pfx: string, vb: string) => `${pfx} ${_conjugateStagingVerbPast(vb)}`
        );
    } else if (/^(?:he|she|they)\b/i.test(clause)) {
        sentence = clause.replace(
            /^(he|she|they)\s+([a-z]+)\b/i,
            (_, pr: string, vb: string) => `${pr} ${_conjugateStagingVerbPast(vb)}`
        );
    } else if (leadVerbMatch) {
        const past = _conjugateStagingVerbPast(leadVerbMatch[1]);
        const tail = leadVerbMatch[2] ? ` ${leadVerbMatch[2]}` : '';
        const spk = speaker && speaker !== 'Narrator' ? speaker : '';
        sentence = spk ? `${spk} ${past}${tail}` : `${past}${tail}`;
    } else {
        sentence = speaker && speaker !== 'Narrator' ? `${speaker} ${clause}` : clause;
    }
    sentence = sentence.trim();
    if (!sentence) return '';
    sentence = sentence.charAt(0).toUpperCase() + sentence.slice(1);
    if (!/[.!?]$/.test(sentence)) sentence += '.';
    return sentence;
}
