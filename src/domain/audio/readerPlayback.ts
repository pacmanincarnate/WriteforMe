/**
 * @module domain/audio/readerPlayback
 * Pure rules for the Reading Room's audio player: the speed steps, which key does what,
 * and where the page should sit so the line being spoken stays in the middle.
 */

/** Speeds the speed button steps through, in the order it shows them. */
export const TTS_SPEED_STEPS = [1.0, 1.1, 1.25, 1.5, 0.8] as const;

/** The speed after `current`. A speed that is not a step (an old setting) restarts at 1×. */
export function nextTtsSpeed(current: number): number {
    const idx = TTS_SPEED_STEPS.findIndex((s) => Math.abs(s - current) < 0.001);
    if (idx < 0) return TTS_SPEED_STEPS[0];
    return TTS_SPEED_STEPS[(idx + 1) % TTS_SPEED_STEPS.length];
}

export type ReaderAudioAction = 'toggle' | 'back' | 'forward';

/** What each key is called in a tooltip. */
export const READER_AUDIO_KEY_LABELS: Record<ReaderAudioAction, string> = {
    toggle: 'Space',
    back: '←',
    forward: '→'
};

export interface KeyLike {
    key: string;
    code?: string;
    ctrlKey?: boolean;
    metaKey?: boolean;
    altKey?: boolean;
    shiftKey?: boolean;
}

/**
 * The audio action a key press means while the player is open, or null to leave the key
 * to the page (Shift+Space, Page Up/Down and the up/down arrows still move the page).
 */
export function readerAudioActionForKey(e: KeyLike): ReaderAudioAction | null {
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return null;
    if (e.key === ' ' || e.code === 'Space') return 'toggle';
    if (e.key === 'ArrowLeft') return 'back';
    if (e.key === 'ArrowRight') return 'forward';
    return null;
}

export interface FollowGeometry {
    /** Top of the readable area (viewport px). */
    viewTop: number;
    /** Bottom of the readable area, above the audio bar (viewport px). */
    viewBottom: number;
    /** Top and bottom of the spoken line (viewport px). */
    lineTop: number;
    lineBottom: number;
}

/** A spoken passage taller than this share of the screen is shown from its top instead. */
const TALL_PASSAGE_SHARE = 0.7;
const TALL_PASSAGE_TOP_SHARE = 0.15;
/** Moves smaller than this are not worth a scroll. */
const FOLLOW_DEAD_ZONE_PX = 6;
/**
 * How far from the middle (as a share of the screen) the spoken line may be scrolled by
 * hand before the page stops following, and how close it must come back to start again.
 * Leaving is easier than rejoining, so scrolling back a paragraph to reread is respected.
 */
const LEAVE_BAND_SHARE = 0.12;
const REJOIN_BAND_SHARE = 0.06;

/**
 * How far to scroll (px, positive is down) so the spoken line sits in the middle of the
 * readable area. Zero when it is already there.
 */
export function followScrollDelta(g: FollowGeometry): number {
    const viewHeight = g.viewBottom - g.viewTop;
    if (!(viewHeight > 0)) return 0;
    const lineHeight = Math.max(0, g.lineBottom - g.lineTop);
    const delta =
        lineHeight > viewHeight * TALL_PASSAGE_SHARE
            ? g.lineTop - (g.viewTop + viewHeight * TALL_PASSAGE_TOP_SHARE)
            : (g.lineTop + g.lineBottom) / 2 - (g.viewTop + g.viewBottom) / 2;
    return Math.abs(delta) < FOLLOW_DEAD_ZONE_PX ? 0 : Math.round(delta);
}

/**
 * Whether the page should follow the voice after the reader scrolled by hand. A small
 * nudge keeps it following; scrolling the line away stops it, and only bringing the line
 * back to the middle picks it up again.
 */
export function isWithSpokenLine(g: FollowGeometry, wasFollowing: boolean): boolean {
    const viewHeight = g.viewBottom - g.viewTop;
    if (!(viewHeight > 0)) return false;
    const lineMid = (g.lineTop + g.lineBottom) / 2;
    const viewMid = (g.viewTop + g.viewBottom) / 2;
    const band = wasFollowing ? LEAVE_BAND_SHARE : REJOIN_BAND_SHARE;
    return Math.abs(lineMid - viewMid) <= viewHeight * band;
}
