import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PIPELINE_STEP_GROUPS, VIEW_LABELS, mapLogNameToStepId, pipelineStepTitle, tierWork } from '@/config';

const STEPS = PIPELINE_STEP_GROUPS.flatMap(({ steps }) => steps);
/** The steps and the checks that belong to some of them. */
const ALL = STEPS.flatMap((step) => (step.check ? [step, step.check] : [step]));
const JARGON = /\b(xml|yaml|json|rag|agent|model|prompt|vector|tier|gate|schema)\b/i;

/** Names the calls of today's pipeline are logged under. */
const CALLS: Record<string, string[]> = {
    'World notes': [
        'Lore Distiller (Fast Path)',
        'Lore Cluster Synthesizer L1.1',
        'World Primer Synthesizer',
        'World Builder: places'
    ],
    Concept: [
        'Conceptual Development (0.1)',
        'Conceptual Development (1/3 - Voice & Premise)',
        'Conceptual Development (2/3 - Core Ensemble)',
        'Conceptual Development (3/3 - World & Ties)',
        'Conceptual Development (2/3 - Series Lead Retry)',
        'Conceptual Development (0.1) - Cast Recovery',
        'Series Architect'
    ],
    'Story form': ['Story Form Chooser (Retry)'],
    Interviews: ['Character Developer (Mara)', 'Character Development Gate (Tier 0.2)'],
    'Story arc': ['Story Arc Agent (Attempt 1/3)'],
    'Story arc check': [
        'Story Arc Agent Reviewer (Attempt 1/3)',
        'Surgical Editor (Story Arc Agent) (Pass 1/2, Attempt 1/3)'
    ],
    Acts: ['Act Agent (Attempt 2/3)', 'Bookends Destination'],
    'Act check': ['Act Agent Reviewer (Attempt 1/3)', 'Surgical Editor (Act Agent) (Pass 1/2, Attempt 1/3)'],
    Sequences: ['Sequence Agent (Attempt 1/3)', 'Bookends Anchors (Sequence 1, 8)'],
    'Sequence check': [
        'Sequence Agent Reviewer (Attempt 1/3)',
        'Surgical Editor (Sequence Agent) (Pass 1/2, Attempt 1/3)'
    ],
    'Scene plans': ['Scene Agent (Attempt 1/3)', 'Scene Filler'],
    'Scene plan check': [
        'Scene Agent Reviewer (Attempt 1/3)',
        'Surgical Editor (Scene Agent) (Pass 1/2, Attempt 1/3)'
    ],
    Writing: [
        'Writing Agent (Agentic Loop)',
        'Character Lines: Mara (Scene 1.1)',
        'Passage Rewrite (Scene 1.1)'
    ],
    'Text check': [
        'Writing Agent Reviewer (Attempt 1/3)',
        'Writing Agent Repair Result (Pass 1/2, Attempt 1/3)',
        'Slop Check (Sequence 1, Scene 1)',
        'Slop Repair (Sequence 1, Scene 1)',
        'Continuity Check (Sequence 1, Scene 1)',
        'Writing Agent AI Slop Gate (Sequence 1, Scene 1)',
        'Continuity Auditor Gate (Sequence 1, Scene 1)',
        'Secret Leak Check (Sequence 1, Scene 1)',
        'Dead Character Check (Sequence 1, Scene 1)',
        'Style & Sensory Polish Agent (Phase 4B)'
    ],
    [VIEW_LABELS.inspector]: [
        'Archivist (1/2)',
        'Archivist Canon Gate',
        'Sequence Compressor Agent',
        'Epistemic Consolidation (Sleep Cycle)'
    ],
    [VIEW_LABELS.directive]: ['Directive Scoper', 'Directive Prose Reviewer'],
    [VIEW_LABELS.editorial]: [
        'Editorial Harness: Voice DNA Extractor',
        'Editorial Harness: Gate 4 Patch Arbiter (T1)'
    ],
    Pictures: ['Cover Image Prompt Agent', 'Scene Image Prompt Agent'],
    Audio: ['Performance Tagger (Scene 1.1)', 'Voice Director Surgical Editor (Drama-3)']
};

describe('the steps a story is made in', () => {
    it('each have a name of their own and one plain sentence', () => {
        for (const step of STEPS) {
            expect(step.summary, `step ${step.id}`).toMatch(/^[A-Z].+\.$/);
            expect(step.summary.length, `step ${step.id}`).toBeLessThanOrEqual(100);
            expect(`${step.title} ${step.summary}`, `step ${step.id}`).not.toMatch(JARGON);
        }
        expect(new Set(STEPS.map(({ summary }) => summary)).size).toBe(STEPS.length);
        expect(new Set(ALL.map(({ id }) => id)).size).toBe(ALL.length);
    });

    it('are all found by the names their calls are logged under', () => {
        expect(Object.keys(CALLS).sort()).toEqual(ALL.map(({ title }) => title).sort());
        for (const [title, names] of Object.entries(CALLS)) {
            for (const name of names) expect(pipelineStepTitle(mapLogNameToStepId(name)), name).toBe(title);
        }
        expect(mapLogNameToStepId('Autopilot Cooldown')).toBeNull();
        expect(mapLogNameToStepId(null)).toBeNull();
    });

    it('name what they make, wherever a version of it can be kept or written again', () => {
        const checked = readdirSync('src/pipeline')
            .map((file) => readFileSync(`src/pipeline/${file}`, 'utf8'))
            .filter((text) => /\brunAgentWithEscalation\b/.test(text))
            .flatMap((text) => [...text.matchAll(/tierName: '([^']+)'/g)].map(([, name]) => name));
        expect(checked).toContain('Scene Agent');
        for (const name of [...checked, 'Act Agent']) expect(tierWork(name), name).not.toBe('the text');
    });

    it('are listed in docs/STORY_STEPS.md under the same names', () => {
        const doc = readFileSync('docs/STORY_STEPS.md', 'utf8');
        for (const { id, title } of ALL) expect(doc).toContain(`| ${id} | ${title} |`);
    });
});
