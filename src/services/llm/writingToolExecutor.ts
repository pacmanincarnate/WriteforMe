/**
 * @module services/llm/writingToolExecutor
 * Sandboxed local execution of Author's-Desk function tools (`executeLocalTool`),
 * dispatching to the 6 lookup/complication handlers with epistemic secret masking.
 */

import {
    buildLocalToolExecContext,
    type LocalToolExecContext
} from './writingToolExecContext';
import type { LocalToolContext } from './writingToolDefinitions';
import {
    handleCheckUpcomingScene,
    handleDrawSceneComplication,
    handleLookupCharacterDossier,
    handleLookupWorldBible,
    handleReadEarlierScene,
    handleSearchStoryRecord
} from './writingToolLookupCases';

export async function executeLocalTool(
    name: string,
    args: Record<string, unknown> = {},
    context: LocalToolContext = {}
): Promise<Record<string, unknown>> {
    const ctx: LocalToolExecContext = buildLocalToolExecContext(context);

    switch (name) {
        case 'lookup_world_bible':
            return handleLookupWorldBible(args, ctx);
        case 'read_earlier_scene':
            return handleReadEarlierScene(args, ctx);
        case 'lookup_character_dossier':
            return handleLookupCharacterDossier(args, ctx);
        case 'search_story_record':
            return handleSearchStoryRecord(args, ctx);
        case 'check_upcoming_scene':
            return handleCheckUpcomingScene(args, ctx);
        case 'draw_scene_complication':
            return handleDrawSceneComplication(args, ctx);
        default:
            return { ok: false, error: `Unknown tool "${name}".` };
    }
}
