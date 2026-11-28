// @vitest-environment node
import { createRequire } from 'node:module';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const setup = require('../../scripts/setup-audiocpp.cjs') as {
    ensureAudioCpp: (o: Record<string, unknown>) => Promise<{
        status: string;
        variant?: string;
        tag?: string;
        binDir?: string;
        configDir?: string | null;
    }>;
    variantOrder: (o?: { requested?: string | null; hasNvidia?: boolean }) => string[];
    localInstall: (root: string) => { binDir: string } | null;
};

const servers: http.Server[] = [];
const tmpDirs: string[] = [];

/** A folder laid out like the app's: the wave presets, and nothing installed. */
function makeRoot(): string {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ep-setup-'));
    tmpDirs.push(root);
    fs.mkdirSync(path.join(root, 'audiocpp'));
    fs.writeFileSync(
        path.join(root, 'audiocpp', 'config_wave1_breeze.json'),
        JSON.stringify({
            backend: 'cuda',
            models: [{ id: 'breeze-tts', path: 'D:/AI_Projects/Audiocpp/audio.cpp/models/x/breeze-tts-2-q8_0.gguf' }]
        })
    );
    return root;
}

/** Plays GitHub: one release whose assets all download as the same bytes. */
async function fakeRelease(assetNames: string[]) {
    const server = http.createServer((_req, res) => res.end('zip-bytes'));
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as { port: number };
    return async () => ({
        tag_name: 'v9.9.9',
        assets: assetNames.map((name) => ({ name, browser_download_url: `http://127.0.0.1:${port}/${name}` }))
    });
}

/** Stands in for unzip: every archive unpacks to a folder holding the server program. */
const fakeExtract = async (_archive: string, destDir: string) => {
    fs.mkdirSync(path.join(destDir, 'bin'), { recursive: true });
    fs.writeFileSync(path.join(destDir, 'bin', 'audiocpp_server.exe'), 'exe');
};

describe('scripts/setup-audiocpp', () => {
    afterEach(() => {
        servers.splice(0).forEach((s) => s.close());
        tmpDirs.splice(0).forEach((d) => fs.rmSync(d, { recursive: true, force: true }));
    });

    it('installs the server and points the presets at this folder', async () => {
        const root = makeRoot();
        const fetchRelease = await fakeRelease([
            'audio-v9.9.9-bin-windows-x64-cpu.zip',
            'audio-v9.9.9-bin-windows-x64-cuda12.4.zip',
            'audio-v9.9.9-bin-windows-x64-cudart12.4.zip'
        ]);

        const res = await setup.ensureAudioCpp({ root, env: {}, hasNvidia: true, fetchRelease, extractArchive: fakeExtract });

        expect(res.status).toBe('installed');
        expect(res.variant).toBe('cuda');
        expect(res.tag).toBe('v9.9.9');
        expect(fs.existsSync(path.join(res.binDir as string, 'audiocpp_server.exe'))).toBe(true);
        expect(res.binDir).toBe(path.join(root, 'backends', 'audiocpp', 'bin'));

        const cfg = JSON.parse(
            fs.readFileSync(path.join(root, 'backends', 'audiocpp-configs', 'config_wave1_breeze.json'), 'utf8')
        ) as { models: Array<{ path: string }> };
        expect(cfg.models[0].path).toBe(path.join(root, 'audiocpp', 'models', 'Breeze-TTS-2-GGUF', 'breeze-tts-2-q8_0.gguf'));

        const again = await setup.ensureAudioCpp({ root, env: {}, hasNvidia: true, fetchRelease: () => Promise.reject(new Error('no network')) });
        expect(again.status).toBe('present');
    });

    it('falls back to a build the release does have', async () => {
        const root = makeRoot();
        const fetchRelease = await fakeRelease(['audio-v9.9.9-bin-windows-x64-cpu.zip']);
        const notes: string[] = [];

        const res = await setup.ensureAudioCpp({
            root,
            env: {},
            hasNvidia: true,
            fetchRelease,
            extractArchive: fakeExtract,
            log: (m: string) => notes.push(m)
        });

        expect(res.variant).toBe('cpu');
        expect(notes).toHaveLength(2);
    });

    it('leaves a server the user set up alone', async () => {
        const root = makeRoot();
        fs.writeFileSync(path.join(root, 'audiocpp', 'audiocpp_server.exe'), 'mine');

        const res = await setup.ensureAudioCpp({
            root,
            env: {},
            fetchRelease: () => Promise.reject(new Error('should not download'))
        });

        expect(res.status).toBe('user-managed');
        expect(setup.localInstall(root)).toBeNull();
    });

    it('tries CUDA only when there is an NVIDIA card', () => {
        expect(setup.variantOrder({ hasNvidia: true })).toEqual(['cuda', 'vulkan', 'cpu']);
        expect(setup.variantOrder({ hasNvidia: false })).toEqual(['vulkan', 'cpu']);
        expect(setup.variantOrder({ requested: 'cpu', hasNvidia: true })).toEqual(['cpu']);
    });
});
