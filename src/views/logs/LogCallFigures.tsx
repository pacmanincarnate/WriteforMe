/**
 * @module views/logs/LogCallFigures
 * What the log says about where a cost comes from, on one call and on the totals.
 */

import { PRICES_CHECKED_ON } from '@/config';

export const COST_BILLED = 'Charged by the provider for this call';
/** What the Cost column says for a step that ran only on this machine. */
export const COST_LOCAL = 'Local';
export const COST_ESTIMATED = `Tokens × list price (prices read ${PRICES_CHECKED_ON}). Your bill may differ.`;
