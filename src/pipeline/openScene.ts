/**
 * @module pipeline/openScene
 * Keeps the author on the scene they have open when a step puts new scenes before it. Steps
 * that run by themselves never choose what is on the page; see docs/AUTOPILOT.md.
 */

import { useUiStore } from '@/stores';

/** After scenes were inserted in `seqIdx`, follows the open scene to its new place. */
export function keepSceneOpen(seqIdx: number, placeOf: (sceneIdx: number) => number): void {
    const { selectedSequence, selectedScene, setSelectedScene } = useUiStore.getState();
    if (selectedSequence !== seqIdx || selectedScene === null) return;
    const place = placeOf(selectedScene);
    if (place !== selectedScene) setSelectedScene(place);
}
