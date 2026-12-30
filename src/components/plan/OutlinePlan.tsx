/**
 * @module components/plan/OutlinePlan
 * The rest of an act's or a sequence's plan, folded to one row that names what is in it.
 */

import { plannedParts, type PlanPart } from '@/domain/story';
import { PlanFold } from './PlanFold';
import { PlanParts, type PlanEditing } from './PlanParts';

export interface OutlinePlanProps<P> extends PlanEditing<P> {
    parts: ReadonlyArray<PlanPart<P>>;
}

export function OutlinePlan<P>(props: OutlinePlanProps<P>) {
    const { parts, plan, names } = props;
    // Nothing was ever planned here, as in a story made before there were plans.
    if (parts.every((part) => part.read(plan, names) === undefined)) return null;
    return (
        <PlanFold title="Details" line={plannedParts(parts, plan, names)}>
            <PlanParts {...props} />
        </PlanFold>
    );
}
