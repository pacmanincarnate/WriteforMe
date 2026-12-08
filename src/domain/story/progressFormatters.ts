/**
 * @module domain/story/progressFormatters
 * Human-readable pipeline step translators and audio duration/size/stage formatters.
 */

export const AUDIO_PRODUCTION_STAGE_ORDER: readonly string[] = [
    'parsing',
    'casting',
    'synthesis',
    'mastering',
    'archiving'
];

export interface HumanLoadingStepStatus {
    phaseNumber: number;
    phaseLabel: string;
    humanHeadline: string;
    subtext: string;
    progressPct: number;
    isEditorial: boolean;
    audioStageId?: string;
}

/** Formats seconds cleanly as `0s`, `45s`, `3m 05s`, or `1h 04m`. */
export function formatAudioDuration(seconds: number | string | null | undefined): string {
    const total = Math.max(0, Math.round(Number(seconds) || 0));
    if (total <= 0) return '0s';
    const hrs = Math.floor(total / 3600);
    const mins = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    if (hrs > 0) return `${hrs}h ${String(mins).padStart(2, '0')}m`;
    if (mins > 0) return `${mins}m ${String(secs).padStart(2, '0')}s`;
    return `${secs}s`;
}

/** Formats a byte count cleanly in KB or MB. */
export function formatBytesCompact(bytes: number | string | null | undefined): string {
    const b = Math.max(0, Number(bytes) || 0);
    if (b < 1024 * 1024) return `${Math.round(b / 1024)} KB`;
    return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

/** Maps raw audio job stage keys/messages onto the canonical 5-stage pipeline labels. */
export function mapAudioStageToCanonical(rawStage = '', rawMessage = ''): string {
    const st = String(rawStage || '').toLowerCase();
    const msg = String(rawMessage || '').toLowerCase();
    if (st === 'done') return 'done';
    if (
        st === 'saving' ||
        st === 'archiving' ||
        msg.includes('offline store') ||
        msg.includes('offline audio library') ||
        msg.includes('indexeddb')
    ) {
        return 'archiving';
    }
    if (
        st === 'encoding' ||
        st === 'audiomastering' ||
        st === 'audio_mastering' ||
        msg.includes('mastering') ||
        msg.includes('encoding') ||
        msg.includes('128kbps') ||
        msg.includes('lufs')
    ) {
        return 'mastering';
    }
    if (st === 'synthesizing' || st === 'chunk_synthesis' || msg.includes('synthesizing') || msg.includes('chunk')) {
        return 'synthesis';
    }
    if (
        st === 'voice_tournaments' ||
        st === 'voice_alignment' ||
        msg.includes('voice') ||
        msg.includes('master voice') ||
        msg.includes('calibrat')
    ) {
        return 'casting';
    }
    if (st === 'parsing_turns' || st === 'rendering' || msg.includes('parsing') || msg.includes('script')) {
        return 'parsing';
    }
    return 'synthesis';
}

/** Translates raw pipeline log strings into human-readable phase labels and progress estimates. */
export function translateLoadingStepToHuman(
    rawStep: string | null | undefined,
    _story?: unknown,
    activeWork: { sceneLabel?: string; characterName?: string } | null = null
): HumanLoadingStepStatus {
    void _story;
    const stepStr = String(rawStep || '').trim();
    if (!stepStr) {
        return {
            phaseNumber: 0,
            phaseLabel: 'Creation Stage Idle',
            humanHeadline: 'Narrative Pipeline Ready',
            subtext: 'Commission a new story or continue drafting',
            progressPct: 0,
            isEditorial: false
        };
    }

    const lower = stepStr.toLowerCase();

    if (
        lower.includes('audio') ||
        lower.includes('tts') ||
        lower.includes('voice') ||
        lower.includes('synthesiz') ||
        lower.includes('parsing_turns') ||
        lower.includes('voice_tournaments') ||
        lower.includes('voice_alignment') ||
        lower.includes('chunk_synthesis') ||
        lower.includes('audiomastering') ||
        lower.includes('audio_mastering') ||
        lower.includes('encoding') ||
        lower.includes('master mp3') ||
        lower.includes('offline store') ||
        lower.includes('offline audio')
    ) {
        let audioStageId = 'synthesis';
        let headline = 'Synthesizing Multi-Voice Audio Drama';
        let progressPct = 55;
        if (lower.includes('parsing') || lower.includes('script') || lower.includes('dialogue cue')) {
            audioStageId = 'parsing';
            headline = 'Parsing Audio Script & Dialogue Cues';
            progressPct = 12;
        } else if (
            lower.includes('voice_tournaments') ||
            lower.includes('voice_alignment') ||
            lower.includes('calibrat') ||
            lower.includes('master voice') ||
            lower.includes('voice profiles')
        ) {
            audioStageId = 'casting';
            headline = 'Calibrating Character Master Voices';
            progressPct = 28;
        } else if (
            lower.includes('encoding') ||
            lower.includes('mastering') ||
            lower.includes('128kbps') ||
            lower.includes('audiomastering') ||
            lower.includes('audio_mastering')
        ) {
            audioStageId = 'mastering';
            headline = 'Mastering Broadcast Audio Timeline';
            progressPct = 86;
        } else if (
            lower.includes('saving') ||
            lower.includes('archiving') ||
            lower.includes('offline store') ||
            lower.includes('offline audio')
        ) {
            audioStageId = 'archiving';
            headline = 'Archiving Offline Scene Audio';
            progressPct = 96;
        } else if (lower.includes('synthesiz') || lower.includes('chunk')) {
            audioStageId = 'synthesis';
            headline = 'Synthesizing Multi-Voice Performance';
            progressPct = 60;
        }

        return {
            phaseNumber: 6,
            phaseLabel: 'Audio Drama Production',
            humanHeadline: headline,
            subtext: stepStr.replace(/^audio\s*(?:autopilot|drama)?\s*(?:\[[^\]]+\])?\s*:?\s*/i, ''),
            progressPct,
            isEditorial: false,
            audioStageId
        };
    }

    if (
        lower.includes('editorial') ||
        lower.includes('surgical') ||
        lower.includes('banned') ||
        lower.includes('polish') ||
        lower.includes('reviewing') ||
        lower.includes('tribunal') ||
        lower.includes('blind reader') ||
        lower.includes('continuity auditor') ||
        lower.includes('voice dna')
    ) {
        let headline = 'Editorial Quality & Polish';
        if (lower.includes('surgical')) headline = 'Surgical Editor: Word Choice & Rhythm';
        else if (lower.includes('continuity auditor') || lower.includes('active state')) {
            headline = 'Continuity Audit: Facts & Timeline';
        } else if (lower.includes('sensory') || lower.includes('melody')) {
            headline = 'Sensory & Melodic Refinement';
        } else if (lower.includes('tribunal')) headline = 'Tribunal: Multi-Angle Quality Review';
        else if (lower.includes('blind reader')) headline = 'Layer 0: First-Impression Read';

        return {
            phaseNumber: 5,
            phaseLabel: 'Phase 5 of 5 · Editorial Polish',
            humanHeadline: headline,
            subtext: stepStr.replace(/^(?:editorial\s*harness|surgical\s*editor|tier\s*\d+\.\d+)\s*:?\s*/i, ''),
            progressPct: 85,
            isEditorial: true
        };
    }

    if (
        lower.includes('drafting') ||
        lower.includes('writing') ||
        lower.includes('prose') ||
        lower.includes('scene') ||
        lower.includes('beat') ||
        lower.includes('bridge') ||
        lower.includes('agentic writer') ||
        lower.includes('swain') ||
        lower.includes('handoff')
    ) {
        let headline = activeWork?.sceneLabel
            ? `Drafting Scene ${activeWork.sceneLabel}`
            : 'Drafting Manuscript Scene';
        if (lower.includes('beat')) headline = 'Choreographing Scene Beats';
        else if (lower.includes('bridge')) headline = 'Drafting Seamless Bridge Scene';
        else if (lower.includes('agentic')) {
            headline = activeWork?.sceneLabel
                ? `Composing Scene ${activeWork.sceneLabel}`
                : 'Authorial Prose Composition';
        } else if (lower.includes('archiving scene') || lower.includes('6.4')) {
            headline = 'Archiving Scene Memory';
        }

        return {
            phaseNumber: 4,
            phaseLabel: 'Phase 4 of 5 · Drafting Manuscript',
            humanHeadline: headline,
            subtext: stepStr.replace(/^(?:tier\s*\d+\.\d+|agentic writer|autopilot)\s*:?\s*/i, ''),
            progressPct: 65,
            isEditorial: false
        };
    }

    if (
        lower.includes('act') ||
        lower.includes('sequence') ||
        lower.includes('weaving') ||
        lower.includes('blueprint') ||
        lower.includes('structure') ||
        lower.includes('structuring') ||
        lower.includes('planning scenes')
    ) {
        let headline = 'Architecting Narrative Structure';
        if (lower.includes('weaving') || lower.includes('sequence')) headline = 'Weaving Dramatic Sequences';
        else if (lower.includes('act planner') || lower.includes('2.1')) headline = 'Structuring Act Milestones';
        else if (lower.includes('planning scenes')) headline = 'Planning Scene Blueprints';
        else if (lower.includes('compressor')) headline = 'Act Compressor: Distilling Lore';

        return {
            phaseNumber: 3,
            phaseLabel: 'Phase 3 of 5 · Story Architecture',
            humanHeadline: headline,
            subtext: stepStr.replace(/^(?:tier\s*\d+\.\d+|autopilot)\s*:?\s*/i, ''),
            progressPct: 45,
            isEditorial: false
        };
    }

    if (
        lower.includes('cast') ||
        lower.includes('character') ||
        lower.includes('interview') ||
        lower.includes('lore') ||
        lower.includes('world') ||
        lower.includes('rag') ||
        lower.includes('rsi')
    ) {
        let headline = 'Developing Cast & World Bible';
        if (lower.includes('interview')) {
            headline = activeWork?.characterName
                ? `Interviewing ${activeWork.characterName}`
                : 'Conducting Deep Character Interview';
        } else if (lower.includes('rag') || lower.includes('indexing')) headline = 'Indexing World Lore Memory';
        else if (lower.includes('rsi')) headline = 'Retroactive Lore Integration';

        return {
            phaseNumber: 2,
            phaseLabel: 'Phase 2 of 5 · Cast & World',
            humanHeadline: headline,
            subtext: stepStr.replace(/^(?:tier\s*\d+\.\d+|autopilot)\s*:?\s*/i, ''),
            progressPct: 25,
            isEditorial: false
        };
    }

    if (
        lower.includes('concept') ||
        lower.includes('arc') ||
        lower.includes('premise') ||
        lower.includes('thesis') ||
        lower.includes('bible') ||
        lower.includes('macro') ||
        lower.includes('theme') ||
        lower.includes('initializing')
    ) {
        return {
            phaseNumber: 1,
            phaseLabel: 'Phase 1 of 5 · Concept & Arc',
            humanHeadline: 'Forging Concept & Thematic Arc',
            subtext: stepStr.replace(/^(?:tier\s*\d+\.\d+|autopilot)\s*:?\s*/i, ''),
            progressPct: 12,
            isEditorial: false
        };
    }

    return {
        phaseNumber: 3,
        phaseLabel: 'Autonomous Story Generation',
        humanHeadline: 'Developing Story Elements',
        subtext: stepStr,
        progressPct: 50,
        isEditorial: false
    };
}
