/**
 * @module views/directive/DirectiveModificationDetails
 * Action-type dispatch box inside the exact-field editor: renders the six
 * field-editor groups (only the group matching the action type outputs DOM).
 */

import { DirectiveFieldsCast } from './DirectiveFieldsCast';
import { DirectiveFieldsKnowledge } from './DirectiveFieldsKnowledge';
import { DirectiveFieldsProse } from './DirectiveFieldsProse';
import { DirectiveFieldsScenes } from './DirectiveFieldsScenes';
import { DirectiveFieldsStoryState } from './DirectiveFieldsStoryState';
import { DirectiveFieldsStructure } from './DirectiveFieldsStructure';
import type { DirectiveFieldEditorProps } from './directiveTypes';

export function DirectiveModificationDetails(props: DirectiveFieldEditorProps) {
    return (
        <>
                        {/* Action Modification Details Box */}
                        <div className="bg-inset p-4 rounded-xl border border-edge-strong space-y-3">
            <DirectiveFieldsStoryState {...props} />
            <DirectiveFieldsCast {...props} />
            <DirectiveFieldsKnowledge {...props} />
            <DirectiveFieldsStructure {...props} />
            <DirectiveFieldsScenes {...props} />
            <DirectiveFieldsProse {...props} />
                        </div>
        </>
    );
}
