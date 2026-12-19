/**
 * @module domain/continuity/epistemicGraph
 * Generalized Epistemic State Machine (GESM): bi-temporal belief graph, focalized subgraph
 * projection, irony/asymmetry compilation, liar-cascade invalidation, neuro-symbolic
 * sleep-cycle consolidation, and scene delta commits.
 */

export * from './epistemicGraphTypes';
export * from './epistemicGraphUtils';
export * from './epistemicGraphSync';
export * from './epistemicPropositionSelection';
export * from './epistemicGraphTransitions';
export * from './epistemicFocalization';
export * from './epistemicSleepCycle';
export * from './epistemicCommit';

export {
    findCastMember,
    normalizeEntityId,
    resolveEntityId,
    resolveRelationshipEndpoints
} from './entityIds';
