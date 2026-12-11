/**
 * @module components/cover/coverStyleTypes
 * Shared dispatch context for the eight cover style compositions.
 */

import type React from 'react';
import type { AdaptiveCoverTypography } from '@/domain/story';

export interface CoverStyleContext {
    typo: AdaptiveCoverTypography;
    title: string;
    isDark: boolean;
    cycleBtn: React.ReactElement | null;
}

export interface CoverStyleLargeContext extends CoverStyleContext {
    isLarge: boolean;
}
