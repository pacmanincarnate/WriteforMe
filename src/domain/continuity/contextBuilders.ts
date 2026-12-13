/**
 * @module domain/continuity/contextBuilders
 * Scene/sequence context formatters, boundary guards, and Archivist blueprint context.
 */

/** Formats hard facts, state changes, and relationship shifts planned inside a scene blueprint. */
export function formatArchivistBlueprintContext(
    scene: Record<string, unknown> | null | undefined = {}
): string {
    if (!scene) return '';

    const facts = ((scene.hard_facts_introduced ||
        scene.continuity_facts ||
        scene.facts ||
        []) as Array<Record<string, unknown>>).map(
        (f) => `- Continuity Fact [${f.category || 'Fact'}]: ${f.key} -> "${f.detail || f.value || f.fact}"`
    );

    const stateChanges = ((scene.state_changes ||
        scene.state_changes_introduced ||
        []) as Array<Record<string, unknown>>).map(
        (sc) => `- State Change: Entity "${sc.entity_id}" -> Relation [${sc.relation}] -> Target "${sc.target}"`
    );

    const relShifts = ((scene.relationship_shifts || []) as Array<Record<string, unknown>>)
        .map((rs) => {
            const feeling = String(rs.feeling || rs.new_feeling || rs.new_dynamic || '').trim();
            if (!feeling) return '';
            const trigger = String(rs.trigger || '').trim();
            return `- Relationship Shift: "${rs.from || rs.source_id}" -> "${rs.to || rs.target_id}" changed to "${feeling}"${trigger ? ` (trigger: ${trigger})` : ''}`;
        })
        .filter(Boolean);

    const allMandates = [...facts, ...stateChanges, ...relShifts];
    if (allMandates.length === 0) return '';

    return `<scene_blueprint>\n${allMandates.join('\n')}\n</scene_blueprint>`;
}

export * from './sceneTextHelpers';
export * from './sequenceContextBuilder';
export * from './scenePlannerContext';
export * from './boundaryGuardContext';
