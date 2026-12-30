import { describe, expect, it } from 'vitest';
import { nameAuditMode } from '@/domain/checks/checkMode';
import { DEFAULT_SLOP_CONFIG } from '@/domain/slop';
import type { PipelineRuntimeContext } from '@/pipeline/context';
import { isNameBankEnabled } from '@/pipeline/nameBank';

const source = import.meta.glob('../../src/pipeline/*.ts', { query: '?raw', import: 'default', eager: true });

describe('names and the slop audit are separate settings', () => {
    it('so switching the slop audit off leaves both name settings as they show', () => {
        const slopConfig = { ...DEFAULT_SLOP_CONFIG, enableSlopAudit: false };
        const ctx = { getSlopConfig: () => slopConfig } as unknown as PipelineRuntimeContext;
        expect(isNameBankEnabled(ctx)).toBe(true);
        expect(nameAuditMode(slopConfig)).toBe('fix');
    });

    it('and every step asks for the name check in the same way', () => {
        const own = Object.entries(source as Record<string, string>)
            .filter(([, text]) => text.includes('enableUpstreamNameAudit'))
            .map(([path]) => path);
        expect(own).toEqual([]);
    });
});
