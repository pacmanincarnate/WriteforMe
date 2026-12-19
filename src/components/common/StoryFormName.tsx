/**
 * @module components/common/StoryFormName
 * The name of the story's form, for the head of a page that shows its outline. A form that was
 * picked automatically is followed by the reason it was picked.
 */
import { formOf } from '@/domain/story/form';

export function StoryFormName({ story }: { story: object | null | undefined }) {
    const form = formOf(story);
    const reason = form.chosen_by === 'model' ? form.reason : undefined;
    return (
        <p
            data-testid="story-form-name"
            className="mt-1 text-xs text-ink-500 break-words text-pretty max-w-prose"
        >
            {form.name}
            {reason ? `. ${reason}` : ''}
        </p>
    );
}
