/**
 * @module domain/cast/newCastMember
 * A character the author adds by hand. What is not typed stays empty, so that nothing the author
 * did not say is taken for theirs.
 */

import { CORNER_DEFAULT_STORY_ROLE } from '@/config/castPresets';
import { splitCharacterRole } from './role';

export type NewCastMember = {
    id: string;
    name: string;
    role: string;
    corner_role: string;
    summary: string;
    core_desire: string;
    core_flaw: string;
    details: { history: string; story_events: string };
};

export function newCastMember(typed: Record<string, string | undefined>, id: string): NewCastMember | null {
    const said = (field: string) => (typed[field] || '').trim();
    if (!said('name')) return null;
    const corner_role = said('corner_role') || 'SUPPORTING';
    const { role, summary } = splitCharacterRole(
        said('role') || CORNER_DEFAULT_STORY_ROLE[corner_role] || 'Supporting',
        corner_role
    );
    return {
        id,
        name: said('name'),
        role,
        corner_role,
        summary: said('summary') || summary,
        core_desire: said('core_desire'),
        core_flaw: said('core_flaw'),
        // Names them as part of the cast from the start, so a reset of the plan keeps them.
        details: { history: '', story_events: 'Newly added to cast.' }
    };
}
