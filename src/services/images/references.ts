/**
 * @module services/images/references
 * Character portraits sent along with an image prompt, so a person looks the same on the cover
 * and in scene art as on their card. Providers that cannot take a picture ignore them.
 */

import { DEFAULT_IMAGE_MODELS } from '@/config';

/** One portrait and whose it is. */
export interface ImageReference {
    name: string;
    dataUrl: string;
}

/** More than a few faces and models start blending them. */
export const MAX_IMAGE_REFERENCES = 4;

const CORNER_ORDER = ['MAIN_CHARACTER', 'THE_CHALLENGER', 'THE_COMFORTER', 'THE_WARNING'];
const SENDABLE = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/s;

interface ReferenceCastMember {
    id?: string | number;
    name?: string;
    corner_role?: unknown;
}

const corner = (member: ReferenceCastMember): string => String(member.corner_role || '').trim().toUpperCase();

/** True when this provider and model can be handed pictures with the prompt. */
export function takesImageReferences(provider: string, model?: string): boolean {
    const id = (model || '').trim().toLowerCase();
    if (provider === 'openai') return !id.startsWith('dall-e');
    if (provider === 'openrouter') return true;
    // Imagen takes text only; Gemini's own image models take pictures.
    if (provider === 'gemini') return !(id || DEFAULT_IMAGE_MODELS.gemini).startsWith('imagen-');
    return false;
}

/** The character a cover is about: the story's main character. */
export function coverReferenceCast<T extends ReferenceCastMember>(cast: ReadonlyArray<T>): T[] {
    return cast.filter((member) => corner(member) === 'MAIN_CHARACTER').slice(0, 1);
}

/** The people in a shot, the main character first, then the other corners, then the rest. */
export function sceneReferenceCast<T extends ReferenceCastMember>(sceneCast: ReadonlyArray<T>): T[] {
    const rank = (member: T): number => {
        const at = CORNER_ORDER.indexOf(corner(member));
        return at >= 0 ? at : CORNER_ORDER.length;
    };
    return sceneCast
        .map((member, index) => ({ member, index }))
        .sort((a, b) => rank(a.member) - rank(b.member) || a.index - b.index)
        .map(({ member }) => member);
}

/** Loads the saved portraits of these characters, skipping anyone without one. */
export async function loadPortraitReferences(
    imageStore: { getImage: (id: string) => Promise<string | null> },
    storyId: string | number | null | undefined,
    members: ReadonlyArray<ReferenceCastMember>
): Promise<ImageReference[]> {
    if (!storyId) return [];
    const references: ImageReference[] = [];
    const seen = new Set<string>();
    for (const member of members) {
        if (references.length >= MAX_IMAGE_REFERENCES) break;
        const id = String(member.id ?? '');
        const name = String(member.name || '').trim();
        if (!id || !name || seen.has(id)) continue;
        seen.add(id);
        // A portrait that cannot be read is a reference we go without, never a failed picture.
        const dataUrl = await imageStore.getImage(`portrait_${storyId}_${id}`).catch(() => null);
        if (dataUrl && SENDABLE.test(dataUrl)) references.push({ name, dataUrl });
    }
    return references;
}

/** The prompt with a line saying whose face each attached picture is. */
export function withReferenceNote(prompt: string, references: ReadonlyArray<ImageReference>): string {
    if (references.length === 0) return prompt;
    const who = references.map((reference, index) => `image ${index + 1} is ${reference.name}`).join('; ');
    return `${prompt}\n\nThe attached pictures are character references: ${who}. Wherever one of these characters appears, keep their face, hair, build and age as in their reference. Use the references for likeness only: compose a new picture, in the setting and art style described above, and leave out anyone the description does not show.`;
}

/** Splits a stored data URL into what an upload needs. */
export function referenceParts(dataUrl: string): { mimeType: string; base64: string } | null {
    const match = SENDABLE.exec(dataUrl.trim());
    return match ? { mimeType: match[1], base64: match[2] } : null;
}

/** A stored data URL as a file for a multipart upload. */
export function referenceBlob(dataUrl: string): Blob | null {
    const parts = referenceParts(dataUrl);
    if (!parts) return null;
    const binary = atob(parts.base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: parts.mimeType });
}
