/**
 * @module services/audio/audioBase64Codec
 * Blob <-> base64 conversion helpers for audio payloads.
 */
export function blobToBase64(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
            const dataUrl = String(reader.result || '');
            const commaIdx = dataUrl.indexOf(',');
            resolve(commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl);
        };
        reader.onerror = () => reject(reader.error || new Error('Failed converting Blob to base64'));
        reader.readAsDataURL(blob);
    });
}

export function base64AudioToBlob(base64Str: string, mimeType = 'audio/wav'): Blob {
    const byteChars = atob(base64Str);
    const byteNumbers = new Uint8Array(byteChars.length);
    for (let i = 0; i < byteChars.length; i++) {
        byteNumbers[i] = byteChars.charCodeAt(i);
    }
    return new Blob([byteNumbers], { type: mimeType });
}
