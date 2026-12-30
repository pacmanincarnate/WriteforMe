/**
 * @module components/common/EditorialSubNav
 * Literary horizontal sub-navigation for Story Folio and Manuscript Studio view groups.
 */

import { VIEW_LABELS } from '@/config';
import { sceneAt, sceneNumber, sceneToOpen } from '@/domain/story';
import {
    Activity,
    Columns3,
    Edit3,
    Feather,
    Globe,
    Share2,
    Layers,
    Scale,
    Search,
    Users,
    type LucideIcon
} from '@/components/icons';

export interface EditorialSubNavProps {
    activeView: string;
    onSelectView: (viewId: string) => void;
    story?: {
        cast?: unknown[];
        lore?: unknown[];
        sequences?: Array<{ number?: number }>;
        scenes?: Record<string, Array<{ number?: unknown }>>;
        prose?: Record<string, unknown>;
    } | null;
    isInspectorMode?: boolean;
    selectedSequence: number | null;
    selectedScene: number | null;
}

interface SubNavItem {
    id: string;
    isDisabled?: boolean;
    label: string;
    icon: LucideIcon;
    badge: number | null;
    /** Only what the label does not say. */
    tooltip?: string;
}

export function EditorialSubNav({
    activeView,
    onSelectView,
    story,
    selectedSequence,
    selectedScene
}: EditorialSubNavProps) {
    const isFolioGroup = ['dashboard', 'cast', 'relationships', 'lore', 'inspector'].includes(
        activeView
    );
    const isManuscriptGroup = [
        'structure',
        'board',
        'sequence_dashboard',
        'chapter_dashboard',
        'writer',
        'directive',
        'editorial'
    ].includes(activeView);

    if (!isFolioGroup && !isManuscriptGroup) return null;

    const castCount = Array.isArray(story?.cast) ? story.cast.length : 0;
    const subMem = (story as { memory?: import('@/types').UnifiedStoryMemory } | null | undefined)?.memory;
    const loreCount =
        subMem?.version === 1
            ? subMem.canon_entries.filter((c) => c.status === 'active').length
            : Array.isArray(story?.lore)
              ? story.lore.length
              : 0;

    let items: SubNavItem[] = [];
    if (isFolioGroup) {
        items = [
            {
                id: 'dashboard',
                label: VIEW_LABELS.dashboard,
                icon: Activity,
                badge: null
            },
            {
                id: 'cast',
                label: VIEW_LABELS.cast,
                icon: Users,
                badge: castCount > 0 ? castCount : null
            },
            {
                id: 'relationships',
                label: VIEW_LABELS.relationships,
                icon: Share2,
                badge: null
            },
            {
                id: 'lore',
                label: VIEW_LABELS.lore,
                icon: Globe,
                badge: loreCount > 0 ? loreCount : null
            },
            {
                id: 'inspector',
                label: VIEW_LABELS.inspector,
                icon: Search,
                badge: null
            }
        ];
    } else if (isManuscriptGroup) {
        // The same scene that Scene Studio itself falls back on: see useSceneToShow.
        const place = !story
            ? null
            : sceneAt(story, selectedSequence, selectedScene)
              ? { sequence: selectedSequence ?? 0, scene: selectedScene ?? 0 }
              : sceneToOpen(story);
        items = [
            {
                id: 'structure',
                label: VIEW_LABELS.structure,
                icon: Layers,
                badge: null
            },
            {
                id: 'board',
                label: VIEW_LABELS.board,
                icon: Columns3,
                badge: null
            },
            {
                id: 'writer',
                isDisabled: !place,
                label: VIEW_LABELS.writer,
                icon: Feather,
                badge: null,
                tooltip: story && place ? `Open Scene ${sceneNumber(story, place)}` : 'No scenes yet'
            },
            {
                id: 'directive',
                label: VIEW_LABELS.directive,
                icon: Edit3,
                badge: null
            },
            {
                id: 'editorial',
                label: VIEW_LABELS.editorial,
                icon: Scale,
                badge: null
            }
        ];
    }

    return (
        // Stays at the top of the page while it scrolls. The negative margins undo <main>'s padding so
        // the strip reaches its edges, and the negative top (that padding, plus most of the bar's own) lets the space above the tabs scroll away.
        <nav
            className="editorial-subnav sticky z-20 -top-5 md:-top-[3.25rem] -mx-4 md:-mx-8 px-4 md:px-8 -mt-4 md:-mt-8 pt-4 md:pt-8 mb-5 pb-2 bg-[var(--bg-void)] border-b border-edge flex items-center justify-between gap-3"
            aria-label="Editorial Section Navigation"
        >
            {/* Every tab gets an equal share of a narrow row, icon over name, so none is off the edge.
                From lg up icon and name stand side by side. */}
            <div className="grid grid-flow-col auto-cols-fr lg:flex lg:flex-nowrap items-center gap-0.5 lg:gap-1.5 p-1 bg-surface/90 backdrop-blur-md rounded-2xl border border-edge shadow-2xs w-full lg:w-auto">
                {items.map((item) => {
                    const IconComponent = item.icon;
                    const isActive =
                        item.id === activeView ||
                        (item.id === 'writer' &&
                            ['writer', 'sequence_dashboard', 'chapter_dashboard'].includes(
                                activeView
                            ));
                    return (
                        <button
                            key={item.id}
                            type="button"
                            disabled={item.isDisabled && !isActive}
                            onClick={() => onSelectView(item.id)}
                            className={`min-w-0 px-0.5 lg:px-3 py-1.5 rounded-xl text-xs font-medium flex flex-col lg:flex-row items-center justify-center lg:justify-start gap-0.5 lg:gap-2 transition-all cursor-pointer whitespace-nowrap active:scale-95 disabled:opacity-40 disabled:cursor-default ${
                                isActive
                                    ? 'bg-gold-tint text-gold-ink font-bold shadow-2xs border border-gold-edge'
                                    : 'text-ink-600 hover:text-ink-900 hover:bg-wash border border-transparent'
                            }`}
                            title={item.tooltip}
                        >
                            <IconComponent
                                size={13}
                                className={`w-3.5 h-3.5 shrink-0 ${
                                    isActive ? 'text-gold-ink' : 'text-ink-400'
                                }`}
                            />
                            <span className="max-w-full truncate">{item.label}</span>
                            {item.badge != null && (
                                <span
                                    className={`hidden lg:inline text-xs tabular-nums px-1.5 py-0.2 rounded-full ${
                                        isActive
                                            ? 'text-gold-ink font-bold'
                                            : 'bg-mist-200 text-ink-500'
                                    }`}
                                >
                                    {item.badge}
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>
        </nav>
    );
}
