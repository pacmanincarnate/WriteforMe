import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    checkForWebUpdate,
    compareSemver,
    formatChangelogMarkdown,
    isNewerSemver,
    parseSemver,
    renderChangelogHtml
} from '@/services/updates';

afterEach(() => {
    vi.restoreAllMocks();
});

function jsonResponse(data: unknown, status = 200): Response {
    return new Response(JSON.stringify(data), {
        status,
        headers: { 'content-type': 'application/json' }
    });
}

describe('SemVer utilities', () => {
    it('parses and compares standard and prerelease versions accurately', () => {
        expect(parseSemver('v2.3.1')).toEqual({
            major: 2,
            minor: 3,
            patch: 1,
            prerelease: []
        });
        expect(compareSemver('2.3.0', '2.2.0')).toBe(1);
        expect(compareSemver('v2.2.0', '2.2.0')).toBe(0);
        expect(compareSemver('2.2.0-beta.1', '2.2.0')).toBe(-1);
        expect(compareSemver('2.2.0-beta.10', '2.2.0-beta.2')).toBe(1);
        expect(isNewerSemver('v2.2.1', '2.2.0')).toBe(true);
        expect(isNewerSemver('2.2.0', '2.2.0')).toBe(false);
        expect(isNewerSemver('2.2.0', '0.0.0-dev')).toBe(true);
    });
});

describe('Changelog formatting and sanitization', () => {
    it('links bare GitHub PR, compare, and commit URLs while preserving XSS safety', () => {
        const raw = [
            '## What\'s Changed',
            '* Add seamless updater by @alice in https://github.com/pacmanincarnate/WriteforMe/pull/42',
            '* Existing [link](https://github.com/pacmanincarnate/WriteforMe/pull/43)',
            '<script>alert("xss")</script>',
            '**Full Changelog**: https://github.com/pacmanincarnate/WriteforMe/compare/v2.2.0...v2.3.0'
        ].join('\n');

        const formatted = formatChangelogMarkdown(raw);
        expect(formatted).toContain('[#42](https://github.com/pacmanincarnate/WriteforMe/pull/42)');
        expect(formatted).toContain('[link](https://github.com/pacmanincarnate/WriteforMe/pull/43)');
        expect(formatted).toContain(
            '[v2.2.0...v2.3.0](https://github.com/pacmanincarnate/WriteforMe/compare/v2.2.0...v2.3.0)'
        );

        const html = renderChangelogHtml(raw);
        expect(html).not.toContain('<script');
        expect(html).toContain('target="_blank"');
        expect(html).toContain('rel="noopener noreferrer"');
        expect(html).toContain('>#42</a>');
    });
});

describe('Web update checker', () => {
    it('detects a newer deployed version and attaches matching GitHub release notes', async () => {
        const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
            const url = String(input);
            if (url.startsWith('./version.json')) {
                return jsonResponse({
                    version: '2.3.0',
                    buildId: 'def5678',
                    builtAt: '2026-11-26T18:00:00Z'
                });
            }
            if (url.includes('/releases/latest')) {
                return jsonResponse({
                    tag_name: 'v2.3.0',
                    name: 'EllipsisProse v2.3.0',
                    body: '## What\'s Changed\n* Added auto-updater',
                    html_url: 'https://github.com/pacmanincarnate/WriteforMe/releases/tag/v2.3.0',
                    published_at: '2026-11-26T18:05:00Z'
                });
            }
            return new Response('Not found', { status: 404 });
        }) as unknown as typeof fetch;

        const res = await checkForWebUpdate({
            currentVersion: '2.2.0',
            currentBuildId: 'abc1234',
            environment: 'web',
            fetchImpl: mockFetch
        });

        expect(res.status).toBe('available');
        expect(res.update?.latestVersion).toBe('2.3.0');
        expect(res.update?.changelog).toContain('Added auto-updater');
        expect(res.update?.environment).toBe('web');
    });

    it('detects a same-version Pages rebuild via buildId and falls back to commit comparison', async () => {
        const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
            const url = String(input);
            if (url.startsWith('./version.json')) {
                return jsonResponse({
                    version: '2.2.0',
                    buildId: '9999999',
                    builtAt: '2026-11-26T18:00:00Z'
                });
            }
            if (url.includes('/releases/latest')) {
                return jsonResponse({
                    tag_name: 'v2.2.0',
                    name: 'EllipsisProse v2.2.0',
                    body: 'Initial v2.2.0 notes',
                    html_url: 'https://github.com/pacmanincarnate/WriteforMe/releases/tag/v2.2.0'
                });
            }
            if (url.includes('/compare/1111111...9999999')) {
                return jsonResponse({
                    commits: [{ sha: '9999999abcdef', commit: { message: 'fix: hotfix reader scroll\n\ndetails' } }]
                });
            }
            return new Response('Not found', { status: 404 });
        }) as unknown as typeof fetch;

        const res = await checkForWebUpdate({
            currentVersion: '2.2.0',
            currentBuildId: '1111111',
            environment: 'web',
            fetchImpl: mockFetch
        });

        expect(res.status).toBe('available');
        expect(res.update?.isSameVersionHotfix).toBe(true);
        expect(res.update?.changelog).toContain('fix: hotfix reader scroll');
        expect(res.update?.changelog).toContain('Initial v2.2.0 notes');
    });

    it('returns up-to-date when deployed version and buildId match, even if offline/404 in dev', async () => {
        const sameFetch = vi.fn(async (input: RequestInfo | URL) => {
            if (String(input).startsWith('./version.json')) {
                return jsonResponse({ version: '2.2.0', buildId: '28175fc' });
            }
            return new Response('Not found', { status: 404 });
        }) as unknown as typeof fetch;

        const upToDate = await checkForWebUpdate({
            currentVersion: '2.2.0',
            currentBuildId: '28175fc',
            environment: 'web',
            fetchImpl: sameFetch
        });
        expect(upToDate.status).toBe('up-to-date');

        const failingFetch = vi.fn(async () => {
            throw new Error('Network down');
        }) as unknown as typeof fetch;
        const silent = await checkForWebUpdate({
            currentVersion: '2.2.0',
            currentBuildId: '28175fc',
            environment: 'web',
            fetchImpl: failingFetch
        });
        expect(silent.status).toBe('up-to-date');
    });

    it('checks GitHub releases directly in singlefile portable mode', async () => {
        const mockFetch = vi.fn(async () =>
            jsonResponse({
                tag_name: 'v2.4.0',
                name: 'EllipsisProse v2.4.0',
                body: '* New feature',
                html_url: 'https://github.com/pacmanincarnate/WriteforMe/releases/tag/v2.4.0'
            })
        ) as unknown as typeof fetch;

        const res = await checkForWebUpdate({
            currentVersion: '2.2.0',
            environment: 'singlefile',
            fetchImpl: mockFetch
        });

        expect(res.status).toBe('available');
        expect(res.update?.environment).toBe('singlefile');
        expect(res.update?.downloadUrl).toContain('EllipsisProse-portable.html');
    });

    it('returns up-to-date when version.json matches even if a waiting SW exists, and activates it quietly', async () => {
        const postMessage = vi.fn();
        const update = vi.fn(async () => {});
        const originalSwDescriptor = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');

        Object.defineProperty(navigator, 'serviceWorker', {
            configurable: true,
            value: {
                controller: { state: 'activated' },
                getRegistration: vi.fn(async () => ({
                    update,
                    waiting: { postMessage }
                }))
            }
        });

        const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
            const url = String(input);
            if (url.startsWith('./version.json')) {
                return jsonResponse({ version: '2.2.0', buildId: 'd2c90fb' });
            }
            return new Response('Should not hit GitHub', { status: 500 });
        }) as unknown as typeof fetch;

        try {
            const res = await checkForWebUpdate({
                currentVersion: '2.2.0',
                currentBuildId: 'd2c90fb',
                environment: 'web',
                fetchImpl: mockFetch
            });

            expect(res.status).toBe('up-to-date');
            expect(res.update).toBeNull();
            expect(update).toHaveBeenCalledTimes(1);
            expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
            expect(mockFetch).toHaveBeenCalledTimes(1);
        } finally {
            if (originalSwDescriptor) {
                Object.defineProperty(navigator, 'serviceWorker', originalSwDescriptor);
            } else {
                Reflect.deleteProperty(navigator, 'serviceWorker');
            }
        }
    });

    it('treats matching short and full/uppercase commit SHAs as identical', async () => {
        const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
            if (String(input).startsWith('./version.json')) {
                return jsonResponse({ version: '2.2.0', buildId: 'D2C90FB2F353' });
            }
            return new Response('Not found', { status: 404 });
        }) as unknown as typeof fetch;

        const res = await checkForWebUpdate({
            currentVersion: '2.2.0',
            currentBuildId: 'd2c90fb',
            environment: 'web',
            fetchImpl: mockFetch
        });

        expect(res.status).toBe('up-to-date');
        expect(res.update).toBeNull();
    });

    it('returns up-to-date when running version is newer than version.json even with a waiting SW', async () => {
        const postMessage = vi.fn();
        const originalSwDescriptor = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');

        Object.defineProperty(navigator, 'serviceWorker', {
            configurable: true,
            value: {
                controller: { state: 'activated' },
                getRegistration: vi.fn(async () => ({
                    update: vi.fn(async () => {}),
                    waiting: { postMessage }
                }))
            }
        });

        const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
            if (String(input).startsWith('./version.json')) {
                return jsonResponse({ version: '2.1.0', buildId: 'oldsha1' });
            }
            return new Response('Not found', { status: 404 });
        }) as unknown as typeof fetch;

        try {
            const res = await checkForWebUpdate({
                currentVersion: '2.2.0',
                currentBuildId: 'd2c90fb',
                environment: 'web',
                fetchImpl: mockFetch
            });

            expect(res.status).toBe('up-to-date');
            expect(res.update).toBeNull();
            expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
        } finally {
            if (originalSwDescriptor) {
                Object.defineProperty(navigator, 'serviceWorker', originalSwDescriptor);
            } else {
                Reflect.deleteProperty(navigator, 'serviceWorker');
            }
        }
    });

    it('falls back to waiting SW when version.json is missing only if a controller is already active', async () => {
        const originalSwDescriptor = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');
        const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
            if (String(input).startsWith('./version.json')) {
                return new Response('Not found', { status: 404 });
            }
            return new Response('Not found', { status: 404 });
        }) as unknown as typeof fetch;

        try {
            Object.defineProperty(navigator, 'serviceWorker', {
                configurable: true,
                value: {
                    controller: null,
                    getRegistration: vi.fn(async () => ({
                        update: vi.fn(async () => {}),
                        waiting: { postMessage: vi.fn() }
                    }))
                }
            });

            const firstInstall = await checkForWebUpdate({
                currentVersion: '2.2.0',
                currentBuildId: 'd2c90fb',
                environment: 'web',
                fetchImpl: mockFetch
            });
            expect(firstInstall.status).toBe('up-to-date');

            Object.defineProperty(navigator, 'serviceWorker', {
                configurable: true,
                value: {
                    controller: { state: 'activated' },
                    getRegistration: vi.fn(async () => ({
                        update: vi.fn(async () => {}),
                        waiting: { postMessage: vi.fn() }
                    }))
                }
            });

            const fallbackAvailable = await checkForWebUpdate({
                currentVersion: '2.2.0',
                currentBuildId: 'd2c90fb',
                environment: 'web',
                fetchImpl: mockFetch
            });
            expect(fallbackAvailable.status).toBe('available');
            expect(fallbackAvailable.update?.latestBuildId).toBe('sw-pending');
            expect(fallbackAvailable.update?.isSameVersionHotfix).toBe(true);
        } finally {
            if (originalSwDescriptor) {
                Object.defineProperty(navigator, 'serviceWorker', originalSwDescriptor);
            } else {
                Reflect.deleteProperty(navigator, 'serviceWorker');
            }
        }
    });
});
