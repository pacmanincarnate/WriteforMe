/**
 * @module pipeline/storyFormChoice
 * The one short call that picks a story form from the bank, before the acts are planned, for a
 * story whose writer left the choice to the outline. See `docs/STORY_FORMS.md`.
 */
import { DEFAULT_STORY_FORM, STORY_FORM_TITLE } from '@/config';
import {
    formatFormBankXml,
    getAuthorNoteXml,
    parseFormChoice,
    wantsFormChoice
} from '@/domain/story';
import { STORY_FORM_PROMPTS } from '@/prompts';
import { isModelStop } from '@/services/llm';
import { storyStore } from '@/services/storage';
import type { StoryForm } from '@/types';
import { asString, type PipelineRuntimeContext, type PipelineStory } from './context';

/** What the chooser is told about the story. */
function buildChoiceContext(story: PipelineStory): string {
    const line = (tag: string, value: unknown) => {
        const text = asString(value).trim();
        return text ? `<${tag}>\n${text}\n</${tag}>\n` : '';
    };
    const kind = story.serial
        ? 'One arc of a serial released in episodes.'
        : story.series
          ? 'One book of a series.'
          : 'A single story, complete in itself.';
    return `${line('concept', story.concept)}${line('status_quo', story.status_quo)}${line('inciting_incident', story.inciting_incident)}${line('starting_value_state', story.starting_value_state)}${line('ending_value_state', story.ending_value_state)}${line('core_thematic_argument', story.core_thematic_argument)}<target_length>${Number(story.target_word_count) || 80000} words. ${kind}</target_length>
${getAuthorNoteXml(story)}

${formatFormBankXml()}`;
}

/**
 * Picks a form for a story that asked for one and stores it. Returns the form, or null when the
 * story did not ask, or the model named no form of the bank twice: the story then keeps the
 * default form.
 */
export async function chooseStoryForm(ctx: PipelineRuntimeContext): Promise<StoryForm | null> {
    const story = ctx.getStory();
    if (!wantsFormChoice(story)) return null;
    ctx.setLoadingStep('Choosing a story form...');
    try {
        const context = buildChoiceContext(story);
        let form: StoryForm | null = null;
        for (let attempt = 1; attempt <= 2 && !form; attempt += 1) {
            form = parseFormChoice(
                await ctx.callAI(
                    `${context}\n\nCHOOSE THE STORY FORM`,
                    STORY_FORM_PROMPTS.storyFormChooser,
                    false,
                    attempt === 1 ? 'Story Form Chooser' : 'Story Form Chooser (Retry)',
                    'dev'
                )
            );
        }
        if (!form) throw new Error('The reply named no form of the bank.');
        const picked = form;
        const updated = ctx.setStory((prev) => ({ ...prev, form: picked }));
        const id = asString(updated.id);
        if (id) await storyStore.saveStory(id, updated);
        ctx.showToast(`${STORY_FORM_TITLE}: ${picked.name}`, 'success');
        return picked;
    } catch (e) {
        if (isModelStop(e)) throw e;
        console.warn('[Story Form] No form was chosen; keeping the default form:', e);
        ctx.showToast(
            `Could not choose a story form. Using ${DEFAULT_STORY_FORM.name}.`,
            'warning'
        );
        return null;
    }
}
