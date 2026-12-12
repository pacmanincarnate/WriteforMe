import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UpdateModal } from '@/components/modals/UpdateModal';
import {
    performHardReloadUpdate,
    type DesktopUpdaterState,
    type UpdateInfo
} from '@/services/updates';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mountedRoots: Root[] = [];

function mountElement(node: React.ReactElement): { container: HTMLDivElement; unmount: () => void } {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    mountedRoots.push(root);
    act(() => {
        root.render(node);
    });
    return {
        container,
        unmount: () => {
            act(() => root.unmount());
            container.remove();
        }
    };
}

afterEach(() => {
    while (mountedRoots.length) {
        const root = mountedRoots.pop();
        act(() => root?.unmount());
    }
    document.body.innerHTML = '';
    vi.restoreAllMocks();
});

describe('performHardReloadUpdate', () => {
    it('deletes only EllipsisProse/Workbox caches, activates waiting SW, and navigates cleanly', async () => {
        const deleted: string[] = [];
        const postMessage = vi.fn();
        const update = vi.fn(async () => {});
        const replaceSpy = vi.fn();
        const fetchSpy = vi.fn(async () => new Response('ok', { status: 200 }));

        Object.defineProperty(window, 'caches', {
            configurable: true,
            value: {
                keys: vi.fn(async () => [
                    'workbox-precache-v2-http://localhost/',
                    'ellipsisprose-runtime-v1',
                    'unrelated-user-cache'
                ]),
                delete: vi.fn(async (name: string) => {
                    deleted.push(name);
                    return true;
                })
            }
        });

        Object.defineProperty(navigator, 'serviceWorker', {
            configurable: true,
            value: {
                getRegistrations: vi.fn(async () => [
                    {
                        update,
                        waiting: { postMessage }
                    }
                ])
            }
        });

        const originalLocation = window.location;
        Object.defineProperty(window, 'location', {
            configurable: true,
            value: {
                href: 'https://pacmanincarnate.github.io/WriteforMe/?_ep_updated=1',
                replace: replaceSpy
            }
        });
        vi.stubGlobal('fetch', fetchSpy);

        try {
            await performHardReloadUpdate();
        } finally {
            Object.defineProperty(window, 'location', {
                configurable: true,
                value: originalLocation
            });
            vi.unstubAllGlobals();
        }

        expect(deleted).toEqual([
            'workbox-precache-v2-http://localhost/',
            'ellipsisprose-runtime-v1'
        ]);
        expect(update).toHaveBeenCalledTimes(1);
        expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
        expect(fetchSpy).toHaveBeenCalledTimes(1);
        expect(replaceSpy).toHaveBeenCalledTimes(1);
        expect(String(replaceSpy.mock.calls[0][0])).toContain('_ep_updated=');
    });
});

describe('UpdateModal component', () => {
    it('renders changelog, version transition, and environment-appropriate actions', () => {
        const webInfo: UpdateInfo = {
            environment: 'web',
            currentVersion: '2.2.0',
            latestVersion: '2.3.0',
            releaseName: 'EllipsisProse v2.3.0',
            changelog: '## Highlights\n* Faster story generation',
            releaseUrl: 'https://github.com/pacmanincarnate/WriteforMe/releases/tag/v2.3.0',
            publishedAt: '2026-11-26T18:00:00Z',
            updateKey: '2.3.0:abc'
        };

        const onConfirm = vi.fn();
        const onSkip = vi.fn();
        const onClose = vi.fn();

        const view = mountElement(
            <UpdateModal
                isOpen={true}
                updateInfo={webInfo}
                desktopState={null}
                isApplying={false}
                error={null}
                onConfirm={onConfirm}
                onCancelDownload={vi.fn()}
                onSkip={onSkip}
                onClose={onClose}
                onOpenReleaseNotes={vi.fn()}
            />
        );

        expect(view.container.textContent).toContain('Update Available');
        expect(view.container.textContent).toContain('v2.2.0');
        expect(view.container.textContent).toContain('v2.3.0');
        expect(view.container.textContent).toContain('Faster story generation');
        expect(view.container.textContent).toContain('Hard Reload & Update');

        const buttons = Array.from(view.container.querySelectorAll('button'));
        const confirmBtn = buttons.find((b) => b.textContent?.includes('Hard Reload & Update'));
        expect(confirmBtn).toBeDefined();
        act(() => {
            confirmBtn?.click();
        });
        expect(onConfirm).toHaveBeenCalledTimes(1);

        view.unmount();
    });

    it('renders desktop download progress and cancel action while downloading', () => {
        const desktopInfo: UpdateInfo = {
            environment: 'desktop',
            installMode: 'nsis',
            currentVersion: '2.2.0',
            latestVersion: '2.3.0',
            releaseName: 'EllipsisProse v2.3.0',
            changelog: '* Desktop installer improvements',
            releaseUrl: 'https://github.com/pacmanincarnate/WriteforMe/releases/tag/v2.3.0',
            publishedAt: null,
            updateKey: '2.3.0:desktop:nsis',
            assetName: 'EllipsisProse-Setup-2.3.0.exe'
        };

        const desktopState: DesktopUpdaterState = {
            status: 'downloading',
            manual: false,
            currentVersion: '2.2.0',
            latestVersion: '2.3.0',
            releaseName: 'EllipsisProse v2.3.0',
            changelog: '* Desktop installer improvements',
            releaseUrl: desktopInfo.releaseUrl,
            publishedAt: null,
            installMode: 'nsis',
            asset: {
                name: 'EllipsisProse-Setup-2.3.0.exe',
                size: 100 * 1024 * 1024,
                downloadUrl: 'https://example.com/setup.exe',
                sha256: null
            },
            progress: {
                phase: 'downloading',
                file: 'EllipsisProse-Setup-2.3.0.exe',
                received: 50 * 1024 * 1024,
                total: 100 * 1024 * 1024,
                percent: 50
            },
            error: null,
            filePath: null,
            skippedVersion: '',
            isSkipped: false,
            checkedAt: null
        };

        const onCancel = vi.fn();
        const view = mountElement(
            <UpdateModal
                isOpen={true}
                updateInfo={desktopInfo}
                desktopState={desktopState}
                isApplying={false}
                error={null}
                onConfirm={vi.fn()}
                onCancelDownload={onCancel}
                onSkip={vi.fn()}
                onClose={vi.fn()}
                onOpenReleaseNotes={vi.fn()}
            />
        );

        expect(view.container.textContent).toContain('Desktop Installer');
        expect(view.container.textContent).toContain('50%');
        const cancelBtn = Array.from(view.container.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('Cancel Download')
        );
        expect(cancelBtn).toBeDefined();
        act(() => {
            cancelBtn?.click();
        });
        expect(onCancel).toHaveBeenCalledTimes(1);

        view.unmount();
    });
});
