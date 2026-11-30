import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    coverReferenceCast,
    generateImage,
    loadPortraitReferences,
    MAX_IMAGE_REFERENCES,
    sceneReferenceCast,
    takesImageReferences,
    withReferenceNote
} from '@/services/images';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const JPEG = 'data:image/jpeg;base64,/9j/4AAQ';
const references = [
    { name: 'Mara', dataUrl: PNG },
    { name: 'Ilya', dataUrl: JPEG }
];

type FetchMock = ReturnType<typeof vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>>;

function stubFetch(...responses: Array<() => Response>): FetchMock {
    const queue = [...responses];
    const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>(async () =>
        (queue.length > 1 ? queue.shift()! : queue[0])()
    );
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
}

const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('choosing portrait references', () => {
    const cast = [
        { id: 'c1', name: 'Ilya', corner_role: 'THE_COMFORTER' },
        { id: 'c2', name: 'Mara', corner_role: 'MAIN_CHARACTER' },
        { id: 'c3', name: 'Porter', corner_role: '' },
        { id: 'c4', name: 'Voss', corner_role: 'THE_CHALLENGER' }
    ];

    it('gives a cover the main character and a scene its cast, main character first', () => {
        expect(coverReferenceCast(cast).map((c) => c.name)).toEqual(['Mara']);
        expect(coverReferenceCast([cast[0]])).toEqual([]);
        expect(sceneReferenceCast(cast).map((c) => c.name)).toEqual(['Mara', 'Voss', 'Ilya', 'Porter']);
    });

    it('loads only the portraits that exist, in a format a provider takes, up to the limit', async () => {
        const stored: Record<string, string> = {
            portrait_s1_c1: PNG,
            portrait_s1_c3: 'data:image/svg+xml;base64,PHN2Zy8+',
            portrait_s1_c4: JPEG
        };
        const store = { getImage: vi.fn(async (id: string) => stored[id] || null) };
        expect(await loadPortraitReferences(store, 's1', cast)).toEqual([
            { name: 'Ilya', dataUrl: PNG },
            { name: 'Voss', dataUrl: JPEG }
        ]);
        expect(await loadPortraitReferences(store, '', cast)).toEqual([]);

        const crowd = Array.from({ length: 7 }, (_, i) => ({ id: `x${i}`, name: `Extra ${i}` }));
        const all = { getImage: async () => PNG };
        expect(await loadPortraitReferences(all, 's1', crowd)).toHaveLength(MAX_IMAGE_REFERENCES);

        const broken = { getImage: async () => Promise.reject(new Error('disk')) };
        expect(await loadPortraitReferences(broken, 's1', cast)).toEqual([]);
    });

    it('knows which providers can look at a picture', () => {
        expect(takesImageReferences('openai', 'gpt-image-2')).toBe(true);
        expect(takesImageReferences('openai', 'dall-e-3')).toBe(false);
        expect(takesImageReferences('openrouter', 'google/gemini-2.5-flash-image')).toBe(true);
        expect(takesImageReferences('gemini', 'gemini-2.5-flash-image')).toBe(true);
        expect(takesImageReferences('gemini', 'imagen-4.0-generate-001')).toBe(false);
        expect(takesImageReferences('comfyui', '')).toBe(false);
    });

    it('names each picture in the prompt, and leaves the prompt alone without any', () => {
        expect(withReferenceNote('A quay at dusk.', [])).toBe('A quay at dusk.');
        const noted = withReferenceNote('A quay at dusk.', references);
        expect(noted.startsWith('A quay at dusk.')).toBe(true);
        expect(noted).toContain('image 1 is Mara; image 2 is Ilya');
    });
});

describe('sending portrait references', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('OpenAI: uploads the portraits to the edits endpoint', async () => {
        const fetchMock = stubFetch(() => json({ data: [{ b64_json: 'QUJD' }], output_format: 'jpeg' }));
        const result = await generateImage('A quay at dusk.', '16:9', {
            provider: 'openai',
            model: 'gpt-image-2',
            apiKey: 'sk-test',
            references
        });
        expect(result).toBe('data:image/jpeg;base64,QUJD');
        expect(fetchMock).toHaveBeenCalledTimes(1);
        const [url, init] = fetchMock.mock.calls[0];
        expect(String(url)).toBe('https://api.openai.com/v1/images/edits');
        expect(init?.headers).toEqual({ Authorization: 'Bearer sk-test' });
        const form = init?.body as FormData;
        expect(form.get('model')).toBe('gpt-image-2');
        expect(form.get('size')).toBe('1536x1024');
        expect(form.get('output_format')).toBe('jpeg');
        expect(String(form.get('prompt'))).toContain('image 1 is Mara');
        const files = form.getAll('image[]') as File[];
        expect(files.map((file) => [file.name, file.type])).toEqual([
            ['reference-1.png', 'image/png'],
            ['reference-2.jpeg', 'image/jpeg']
        ]);
    });

    it('OpenAI: a model that refuses the portraits still gets the plain request', async () => {
        const fetchMock = stubFetch(
            () => json({ error: { message: 'This model does not support edits.' } }, 400),
            () => json({ data: [{ b64_json: 'QUJD' }] })
        );
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        await generateImage('A quay at dusk.', '1:1', { provider: 'openai', apiKey: 'sk-test', references });
        expect(String(fetchMock.mock.calls[1][0])).toBe('https://api.openai.com/v1/images/generations');
        expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body)).prompt).toBe('A quay at dusk.');
    });

    it('OpenAI: no portraits means the request is what it always was', async () => {
        const fetchMock = stubFetch(() => json({ data: [{ b64_json: 'QUJD' }] }));
        await generateImage('A quay at dusk.', '1:1', { provider: 'openai', apiKey: 'sk-test', references: [] });
        expect(String(fetchMock.mock.calls[0][0])).toBe('https://api.openai.com/v1/images/generations');
    });

    it('OpenRouter: sends the portraits through chat', async () => {
        const fetchMock = stubFetch(() =>
            json({ choices: [{ message: { images: [{ image_url: { url: PNG } }] } }], usage: { cost: 0.04 } })
        );
        const onUsage = vi.fn();
        const result = await generateImage('A quay at dusk.', '16:9', {
            provider: 'openrouter',
            model: 'google/gemini-2.5-flash-image',
            apiKey: 'or-test',
            references,
            onUsage
        });
        expect(result).toBe(PNG);
        expect(String(fetchMock.mock.calls[0][0])).toBe('https://openrouter.ai/api/v1/chat/completions');
        const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
        expect(body.image_config).toEqual({ aspect_ratio: '16:9' });
        expect(body.messages[0].content.map((part: { type: string }) => part.type)).toEqual([
            'text',
            'image_url',
            'image_url'
        ]);
        expect(body.messages[0].content[1].image_url.url).toBe(PNG);
        expect(onUsage).toHaveBeenCalledWith(expect.objectContaining({ reportedCost: 0.04 }));
    });

    it('OpenRouter: a model that refuses the portraits still gets the plain request', async () => {
        const fetchMock = stubFetch(
            () => json({ error: { message: 'No endpoints found that support image input' } }, 404),
            () => json({ data: [{ b64_json: 'QUJD', media_type: 'image/png' }] })
        );
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const result = await generateImage('A quay at dusk.', '16:9', {
            provider: 'openrouter',
            model: 'some/text-only-image-model',
            apiKey: 'or-test',
            references
        });
        expect(result).toBe('data:image/png;base64,QUJD');
        expect(String(fetchMock.mock.calls[1][0])).toBe('https://openrouter.ai/api/v1/images');
        expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body)).prompt).toBe('A quay at dusk.');
    });

    it('Gemini: attaches the portraits as inline data, and Imagen gets none', async () => {
        const fetchMock = stubFetch(() =>
            json({ candidates: [{ content: { parts: [{ inlineData: { data: 'QUJD', mimeType: 'image/png' } }] } }] })
        );
        await generateImage('A quay at dusk.', '16:9', {
            provider: 'gemini',
            model: 'gemini-2.5-flash-image',
            apiKey: 'gem',
            references
        });
        const parts = JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).contents[0].parts;
        expect(parts[0].text).toContain('image 2 is Ilya');
        expect(parts.slice(1)).toEqual([
            { inlineData: { mimeType: 'image/png', data: 'iVBORw0KGgo=' } },
            { inlineData: { mimeType: 'image/jpeg', data: '/9j/4AAQ' } }
        ]);

        const imagen = stubFetch(() => json({ predictions: [{ bytesBase64Encoded: 'QUJD' }] }));
        await generateImage('A quay at dusk.', '16:9', {
            provider: 'gemini',
            model: 'imagen-4.0-generate-001',
            apiKey: 'gem',
            references
        });
        expect(JSON.parse(String(imagen.mock.calls[0][1]?.body)).instances).toEqual([{ prompt: 'A quay at dusk.' }]);
    });
});
