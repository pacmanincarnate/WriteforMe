/**
 * @module pipeline/storyFormChoice
 * The one short call that picks a story form from the bank, before the acts are planned, for a
 * story whose writer left the choice to the outline. See `docs/STORY_FORMS.md`.
 */
import { DEFAULT_STORY_FORM, STORY_FORM_TITLE } from '@/config';
import {
    buildGenreToneStyleBlocks,
    formatAudioDramaPlanningBlock,
    formatBookTypeLabel,
    formatFormBankXml,
    formsForLength,
    formatMacroContentLimitsXml,
    formatWritingModeLabel,
    humanizeCornerRoleLabel,
    parseFormChoice,
    storyTargetWords,
    wantsFormChoice
} from '@/domain/story';
import { STORY_FORM_PROMPTS } from '@/prompts';
import { isModelStop } from '@/services/llm';
import { storyStore } from '@/services/storage';
import type { StoryForm } from '@/types';
import { asArray, asRecord, asString, type PipelineRuntimeContext, type PipelineStory } from './context';

function hasStyleContext(style: Record<string, unknown>): boolean {
    return Boolean(
        asString(style.genre_raw) ||
            asString(style.genre) ||
            asString(style.tone_raw) ||
            asString(style.mood) ||
            asString(style.style_raw) ||
            asString(style.writing_guide) ||
            asString(style.primary_engine) ||
            asString(style.authorial_triangulation) ||
            asString(style.focalizer_bias)
    );
}

/** What the chooser is told about the story (never includes story.title). */
function buildChoiceContext(story: PipelineStory): string {
    const line = (tag: string, value: unknown) => {
        const text = asString(value).trim();
        return text ? `<${tag}>\n${text}\n</${tag}>` : '';
    };
    const kind = story.serial
        ? 'One arc of a serial released in episodes.'
        : story.series
          ? 'One book of a series.'
          : 'A single story, complete in itself.';
    const modeLabel = formatWritingModeLabel(story.writing_mode);
    const bookTypeLabel = formatBookTypeLabel(story.book_type);
    const words = storyTargetWords(story);
    const audioDramaBlock = formatAudioDramaPlanningBlock(story, 'form');

    const styleRec = asRecord(story.style);
    const styleBlocks = hasStyleContext(styleRec) ? buildGenreToneStyleBlocks(styleRec) : '';

    const cast = asArray<Record<string, unknown>>(story.cast);
    const castBlock =
        cast.length > 0
            ? `<cast_overview>\n${cast
                  .map((c) => {
                      const role = asString(c.role) || 'Character';
                      const corner = c.corner_role
                          ? ` [${humanizeCornerRoleLabel(c.corner_role)}]`
                          : '';
                      const summary = asString(c.summary) || asString(c.core_flaw);
                      return `- ${asString(c.name)} (${role}${corner})${summary ? `: ${summary}` : ''}`;
                  })
                  .join('\n')}\n</cast_overview>`
            : '';

    const arcLines = [
        line('inciting_incident', story.inciting_incident),
        line('starting_value_state', story.starting_value_state),
        line('ending_value_state', story.ending_value_state),
        line('core_thematic_argument', story.core_thematic_argument),
        line('counterforce_engine', story.counterforce_engine)
    ].filter(Boolean);
    const arcBlock = arcLines.length > 0 ? `<story_arc>\n${arcLines.join('\n')}\n</story_arc>` : '';

    const authorNote = asString(story.author_note).trim();
    const macroLimits = formatMacroContentLimitsXml(story.content_dial);
    const dirParts = [
        authorNote ? `<author_note>\n${authorNote}\n</author_note>` : '',
        macroLimits
    ].filter(Boolean);
    const authorDirection = dirParts.length > 0 ? `<author_direction>\n${dirParts.join('\n')}\n</author_direction>` : '';

    const sections = [
        line('concept', story.concept),
        line('premise_pillars', story.premise_pillars),
        line('heart_of_the_dilemma', story.heart_of_the_dilemma),
        line('status_quo', story.status_quo),
        styleBlocks,
        line('synthesized_authorial_persona', story.synthesized_authorial_persona),
        castBlock,
        arcBlock,
        `<story_scale>${words.toLocaleString()} words (${bookTypeLabel}), ${modeLabel}. ${kind}</story_scale>`,
        audioDramaBlock,
        authorDirection,
        formatFormBankXml(formsForLength(words))
    ].filter(Boolean);

    return sections.join('\n\n');
}

export interface ChooseStoryFormOptions {
    storyId?: string;
    story?: PipelineStory;
}

/**
 * Picks a form for a story that asked for one and stores it. Returns the form, or null when the
 * story did not ask, or the model named no form of the bank twice: the story then keeps the
 * default form.
 */
export async function chooseStoryForm(
    ctx: PipelineRuntimeContext,
    options: ChooseStoryFormOptions = {}
): Promise<StoryForm | null> {
    const story = options.story || ctx.getStory();
    if (!wantsFormChoice(story)) return null;
    ctx.setLoadingStep('Choosing a story form');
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
                ),
                formsForLength(storyTargetWords(story))
            );
        }
        if (!form) throw new Error('The reply named no form of the bank.');
        const picked = form;
        if (options.storyId && typeof ctx.updateStoryById === 'function') {
            await ctx.updateStoryById(options.storyId, (prev) => ({ ...prev, form: picked }));
        } else {
            const updated = ctx.setStory((prev) => ({ ...prev, form: picked }));
            const id = asString(updated.id);
            if (id) await storyStore.saveStory(id, updated);
        }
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
