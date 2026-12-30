/**
 * @module services/storage/logStore
 * Hybrid Disk-Vault + IndexedDB store for per-story verbose pipeline logs with
 * quota-aware compaction and automatic cleanup on story deletion.
 */

import { IDB_DATABASES, STORAGE_KEYS } from '@/config';
import { capLog } from '@/domain/story/logCap';
import { ResilientIdbStore, isQuotaExceededIdbError } from './idbBase';
import { studioCacheStore } from './studioCacheStore';
import { probeLocalVaultAvailability } from './vaultDetector';

const LOG_DB = IDB_DATABASES.log;
const LOGS_STORE = LOG_DB.stores.logs;

interface LogRecord {
    id: string;
    logs: unknown[];
    timestamp: number;
}

interface DiskLogFetchResult {
    ok: boolean;
    status: number;
    data: {
        record?: LogRecord;
        ok?: boolean;
        cleared?: number;
    } | null;
}

/** IndexedDB store for verbose generation logs keyed by story ID. */
export class LogStore extends ResilientIdbStore {
    private _quotaWarned?: boolean;

    constructor(dbName: string = LOG_DB.name) {
        super(dbName, LOG_DB.version);
    }

    override onUpgrade(db: IDBDatabase): void {
        if (!db.objectStoreNames.contains(LOGS_STORE)) {
            db.createObjectStore(LOGS_STORE, { keyPath: 'id' });
        }
    }

    _compactLogsForQuota(
        logsArray: unknown[],
        maxEntries = 30,
        maxFieldLen = 1500
    ): unknown[] {
        if (!Array.isArray(logsArray)) return [];
        return capLog(logsArray, maxEntries).map((entry) => {
            if (!entry || typeof entry !== 'object') return entry;
            const compact = { ...(entry as Record<string, unknown>) };
            for (const key of ['prompt', 'response', 'rawResponse', 'systemPrompt']) {
                const val = compact[key];
                if (typeof val === 'string' && val.length > maxFieldLen) {
                    compact[key] = val.slice(0, maxFieldLen) + '\n... [truncated for storage quota]';
                }
            }
            return compact;
        });
    }

    private async _fetchDiskJson(
        pathSuffix: string,
        options: RequestInit = {}
    ): Promise<DiskLogFetchResult | null> {
        if (!(await probeLocalVaultAvailability())) return null;
        try {
            const res = await fetch(`/api/storage${pathSuffix}`, options);
            let data: DiskLogFetchResult['data'] = null;
            try {
                data = (await res.json()) as DiskLogFetchResult['data'];
            } catch {
                data = null;
            }
            return { ok: res.ok, status: res.status, data };
        } catch {
            return null;
        }
    }

    private async _saveLogsToDisk(
        storyId: string,
        logsArray: unknown[],
        timestamp: number
    ): Promise<boolean> {
        const res = await this._fetchDiskJson(`/logs/${encodeURIComponent(storyId)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ logs: logsArray, timestamp })
        });
        return Boolean(res && res.ok);
    }

    private async _loadRecordFromIdb(storyId: string): Promise<LogRecord | null> {
        return this.runTransaction<LogRecord | null>(
            LOGS_STORE,
            'readonly',
            (tx, _db, resolve, reject) => {
                const request = tx.objectStore(LOGS_STORE).get(storyId);
                request.onsuccess = () => {
                    const result = request.result as LogRecord | undefined;
                    resolve(result && Array.isArray(result.logs) ? result : null);
                };
                request.onerror = () => reject(request.error);
            }
        );
    }

    private async _putLogsToIdb(
        storyId: string,
        logsArray: unknown[],
        timestamp: number
    ): Promise<void> {
        const writeOnce = (payload: unknown[]): Promise<void> =>
            this.runTransaction<void>(LOGS_STORE, 'readwrite', (tx, _db, resolve) => {
                tx.objectStore(LOGS_STORE).put({ id: storyId, logs: payload, timestamp });
                tx.oncomplete = () => resolve();
            });
        try {
            return await writeOnce(logsArray);
        } catch (err) {
            if (!isQuotaExceededIdbError(err)) throw err;
            try {
                console.warn(
                    '[LogStore] QuotaExceededError while saving logs — clearing disposable segment cache and retrying...'
                );
                await studioCacheStore.clearAllRenders();
                return await writeOnce(logsArray);
            } catch (retryErr) {
                if (!isQuotaExceededIdbError(retryErr)) throw retryErr;
            }
            try {
                const compact = this._compactLogsForQuota(logsArray, 30, 1500);
                return await writeOnce(compact);
            } catch (compactErr) {
                if (isQuotaExceededIdbError(compactErr)) {
                    if (!this._quotaWarned) {
                        this._quotaWarned = true;
                        console.warn(
                            '[LogStore] Browser IndexedDB quota is full; skipping IndexedDB log persistence for this session to protect story and audio data.'
                        );
                    }
                    return;
                }
                throw compactErr;
            }
        }
    }

    async saveLogs(storyId: string, logsArray: unknown[]): Promise<void> {
        const timestamp = Date.now();
        const diskPromise = this._saveLogsToDisk(storyId, logsArray, timestamp).catch((err) => {
            console.warn('[LogStore] Local Disk Vault save failed:', err);
            return false;
        });
        await Promise.all([this._putLogsToIdb(storyId, logsArray, timestamp), diskPromise]);
    }

    async loadLogs(storyId: string): Promise<unknown[]> {
        const [diskRes, idbRecord] = await Promise.all([
            this._fetchDiskJson(`/logs/${encodeURIComponent(storyId)}`).catch(() => null),
            this._loadRecordFromIdb(storyId).catch(() => null)
        ]);

        const diskRecord =
            diskRes && diskRes.ok && diskRes.data?.record && Array.isArray(diskRes.data.record.logs)
                ? diskRes.data.record
                : null;

        if (diskRecord && idbRecord) {
            const idbHasMoreThanEmptyDisk = idbRecord.logs.length > 0 && diskRecord.logs.length === 0;
            const idbIsNewer =
                idbRecord.logs.length > 0 &&
                (idbRecord.timestamp || 0) > (diskRecord.timestamp || 0);
            if (idbHasMoreThanEmptyDisk || idbIsNewer) {
                this._saveLogsToDisk(storyId, idbRecord.logs, idbRecord.timestamp || Date.now()).catch(() => {});
                return idbRecord.logs;
            }
            return diskRecord.logs;
        }

        if (diskRecord) {
            // Backfill IndexedDB cache in the background for offline resilience.
            this._putLogsToIdb(storyId, diskRecord.logs, diskRecord.timestamp || Date.now()).catch(() => {});
            return diskRecord.logs;
        }

        if (idbRecord) {
            // Opportunistically migrate existing IndexedDB-only logs into the Local Disk Vault.
            if (idbRecord.logs.length > 0) {
                this._saveLogsToDisk(storyId, idbRecord.logs, idbRecord.timestamp || Date.now()).catch(() => {});
            }
            return idbRecord.logs;
        }

        return [];
    }

    async clearLogs(storyId: string): Promise<void> {
        const idbClear = this.runTransaction<void>(LOGS_STORE, 'readwrite', (tx, _db, resolve) => {
            tx.objectStore(LOGS_STORE).delete(storyId);
            tx.oncomplete = () => resolve();
        });
        const diskClear = this._fetchDiskJson(`/logs/${encodeURIComponent(storyId)}`, {
            method: 'DELETE'
        }).catch(() => null);
        await Promise.all([idbClear, diskClear]);
    }

    async clear(): Promise<void> {
        const idbClear = this.runTransaction<void>(LOGS_STORE, 'readwrite', (tx, _db, resolve) => {
            tx.objectStore(LOGS_STORE).clear();
            tx.oncomplete = () => resolve();
        });
        const diskClear = this._fetchDiskJson('/logs', { method: 'DELETE' }).catch(() => null);
        await Promise.all([idbClear, diskClear]);
    }
}

export const logStore = new LogStore();

export interface RecoverableLogEntry {
    id?: string | number;
    function?: string;
    [key: string]: unknown;
}

export interface RecoverOrphanedLogsResult {
    recovered: number;
    message?: string;
    logs?: RecoverableLogEntry[];
    error?: string;
}

/**
 * Recovers orphaned Character Developer / Conceptual Development logs saved under
 * `'story_default'` during setup into the active/target story's log store.
 */
export async function recoverOrphanedLogs(
    targetStoryId: string | null = null
): Promise<RecoverOrphanedLogsResult> {
    let fallbackId = 'story_default';
    try {
        fallbackId = localStorage.getItem(STORAGE_KEYS.activeStoryId) || 'story_default';
    } catch {
        // Ignore restricted storage access
    }
    const destId = targetStoryId || fallbackId;
    try {
        const defaultLogs = (await logStore.loadLogs('story_default')) as RecoverableLogEntry[];
        if (!defaultLogs || defaultLogs.length === 0) {
            console.log("[recoverOrphanedLogs] No logs found in 'story_default'.");
            return { recovered: 0, message: "No logs found in 'story_default'." };
        }
        const currentLogs = (await logStore.loadLogs(destId)) as RecoverableLogEntry[];
        const existingIds = new Set((currentLogs || []).map((l) => l?.id));
        const earlyOrphans = defaultLogs.filter(
            (l) =>
                l &&
                typeof l.function === 'string' &&
                (l.function.includes('Character Developer') ||
                    l.function.includes('Conceptual Development'))
        );
        const toRecover = earlyOrphans.filter((l) => !existingIds.has(l.id));
        if (toRecover.length === 0) {
            console.log(
                `[recoverOrphanedLogs] All early setup logs in 'story_default' already exist in story '${destId}'.`
            );
            return { recovered: 0, message: `All logs already present in '${destId}'.` };
        }
        const merged = [...(currentLogs || []), ...toRecover];
        await logStore.saveLogs(destId, merged);
        console.log(
            `[recoverOrphanedLogs] Successfully recovered ${toRecover.length} orphaned logs into '${destId}'. Reload page or switch stories to view.`
        );
        return { recovered: toRecover.length, logs: toRecover };
    } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error('[recoverOrphanedLogs] Failed:', err);
        return { recovered: 0, error: message };
    }
}
