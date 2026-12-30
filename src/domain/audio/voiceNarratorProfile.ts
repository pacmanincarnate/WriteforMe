/**
 * @module domain/audio/voiceNarratorProfile
 * How the narrator sounds until the author says otherwise. The genre decides it.
 */

import type { AudioStoryLike } from './voiceProfileTypes';

export function narratorVoiceProfile(story: AudioStoryLike | null | undefined): string {
    const genreText = [story?.genre || '', story?.tone || '', story?.themes || '', story?.concept || ''].join(
        ' '
    );

    if (/\b(horror|gothic|occult|supernatural|grimdark|eldritch)\b/i.test(genreText)) {
        return 'A middle-aged male voice, late forties, low-pitched with dark resonance and a slightly hoarse, magnetic timbre. Slow, deliberate pace with pauses and a serious, intense delivery. Suitable for atmospheric horror audiobook narration or suspenseful audio drama.';
    }
    if (/\b(noir|mystery|detective|crime|thriller|espionage|suspense)\b/i.test(genreText)) {
        return 'A middle-aged male voice, mid-forties, deep baritone with a smoky, gravelly texture and crisp articulation. Moderate, measured pace with a calm, observant delivery. Suitable for investigative journalism, mystery voice-over, or noir audiobook narration.';
    }
    if (/\b(romance|romantic|cozy|heartwarming)\b/i.test(genreText)) {
        return 'A young adult female voice, late twenties, medium pitch with a warm, mellow smoothness and subtle breathiness. Moderate pace, gentle and soothing delivery. Suitable for intimate romance audiobook narration or heartfelt dramatic voice-over.';
    }
    if (/\b(sci-fi|science\s+fiction|cyberpunk|space\s+opera|dystopian|futuristic)\b/i.test(genreText)) {
        return 'A middle-aged female voice, early forties, medium-low pitch with crisp, magnetic clarity and a rich undertone. Moderate, poised pace with a calm, serious delivery. Suitable for documentary broadcast, speculative fiction narration, or cinematic voice-over.';
    }
    if (/\b(fantasy|medieval|mythology|epic|historical)\b/i.test(genreText)) {
        return 'An elderly male voice, early sixties, deep baritone with rich, weathered resonance and a mellow warmth. Slow, deliberate pace with pauses and a calm, authoritative delivery. Suitable for historical chronicle narration or epic audiobook storytelling.';
    }
    if (/\b(comedy|satire|humorous|lighthearted)\b/i.test(genreText)) {
        return 'A young adult male voice, late twenties, medium-high pitch with a crisp, bright timbre and lively energy. Fast, nimble pace with a cheerful, witty delivery. Suitable for comedic podcast hosting, animated ad voice-over, or upbeat audiobook narration.';
    }
    return 'A middle-aged male voice, early forties, deep baritone with a rich, magnetic tone and smooth resonance. Moderate, deliberate pace with a calm, composed delivery. Suitable for literary audiobook narration or documentary broadcast.';
}
