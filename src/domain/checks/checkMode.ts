/**
 * @module domain/checks/checkMode
 * What a check does with what it finds: nothing ('off'), report it and leave the text alone
 * ('flag'), or put it right ('fix'). One scale for every check, shown in that order everywhere.
 * See `docs/CHECK_MODES.md`.
 */

export type CheckMode = 'off' | 'flag' | 'fix';

export const CHECK_MODE_CHOICES: ReadonlyArray<{ value: CheckMode; label: string }> = [
    { value: 'off', label: 'Off' },
    { value: 'flag', label: 'Flag' },
    { value: 'fix', label: 'Auto-fix' }
];

export function isCheckMode(value: unknown): value is CheckMode {
    return CHECK_MODE_CHOICES.some((choice) => choice.value === value);
}

/** A stored value as a mode. These checks were on/off switches once: on fixed, off did nothing. */
export function checkModeFromStored(value: unknown, fallback: CheckMode): CheckMode {
    if (isCheckMode(value)) return value;
    if (value === true) return 'fix';
    if (value === false) return 'off';
    return fallback;
}

/** The slop audit stores its severities as 'hard' | 'flag' | 'off'; 'hard' is Auto-fix. Same labels, same order. */
export const SLOP_SEVERITY_CHOICES: ReadonlyArray<{ value: 'off' | 'flag' | 'hard'; label: string }> =
    CHECK_MODE_CHOICES.map((choice) => ({ value: choice.value === 'fix' ? 'hard' : choice.value, label: choice.label }));

/** For a rule that can only point at what it finds. */
export const SLOP_MARK_CHOICES = SLOP_SEVERITY_CHOICES.filter(({ value }) => value !== 'hard');

/** The two stored switches behind the stock name audit, which is older than the scale. */
export interface NameAuditSwitches {
    enableUpstreamNameAudit?: boolean;
    upstreamNameAuditFlagOnly?: boolean;
}

export function nameAuditMode(config: NameAuditSwitches | null | undefined): CheckMode {
    if (config?.enableUpstreamNameAudit === false) return 'off';
    return config?.upstreamNameAuditFlagOnly ? 'flag' : 'fix';
}

export function nameAuditSwitches(mode: CheckMode): Required<NameAuditSwitches> {
    return { enableUpstreamNameAudit: mode !== 'off', upstreamNameAuditFlagOnly: mode === 'flag' };
}

/**
 * The Reviewer is older than the scale too: an on/off switch owned by the shell, plus
 * `featureOptions.reviewFlagOnly`. Read and write the pair through these.
 */
export function reviewMode(enableReview: boolean, flagOnly: boolean): CheckMode {
    if (!enableReview) return 'off';
    return flagOnly ? 'flag' : 'fix';
}

export function reviewSwitches(mode: CheckMode): { enableReview: boolean; reviewFlagOnly: boolean } {
    return { enableReview: mode !== 'off', reviewFlagOnly: mode === 'flag' };
}
