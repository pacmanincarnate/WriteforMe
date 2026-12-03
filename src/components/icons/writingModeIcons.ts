/**
 * @module components/icons/writingModeIcons
 * The one icon for each writing mode, wherever the mode is shown or chosen.
 */

import type { WritingModeId } from '@/config';
import { Book, Headphones, Users } from './index';

export const WRITING_MODE_ICONS: Record<WritingModeId, typeof Book> = {
    novel: Book,
    full_cast: Users,
    audio_drama: Headphones
};
