/**
 * @module components/common/EditorialSubNav
 * Literary horizontal sub-navigation for Story Folio and Manuscript Studio view groups.
 */

import { VIEW_LABELS } from '@/config';
import {
    Activity,
    Columns3,
    Feather,
    Globe,
    Heart,
    Layers,
    Scale,
    Search,
    Users,
    Wand2,
    type LucideIcon
} from '@/components/icons';

export interface EditorialSubNavProps {
    activeView: string;
    onSelectView: (viewId: string) => void;
    story?: {
        cast?: unknown[];
        lore?: unknown[];
        sequences?: Array<{ number?: number }>;
    } | null;
    isInspectorMode?: boolean;
    selectedSequence: number | null;
    selectedScene: number | null;
}

interface SubNavItem {
    id: string;
    targetView?: string;
    label: string;
    shortLabel?: string;
    icon: LucideIcon;
    badge: number | null;
    tooltip: string;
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
                shortLabel: 'Overview',
                icon: Activity,
                badge: null,
                tooltip: 'Story overview, premise, core thesis, and metrics'
            },
            {
                id: 'cast',
                label: VIEW_LABELS.cast,
                shortLabel: 'Cast',
                icon: Users,
                badge: castCount > 0 ? castCount : null,
                tooltip: 'Dramatis personae, voice profiles, and character arcs'
            },
            {
                id: 'relationships',
                label: VIEW_LABELS.relationships,
                shortLabel: 'Dynamics',
                icon: Heart,
                badge: null,
                tooltip: 'Interpersonal tensions, alliances, and relational axes'
            },
            {
                id: 'lore',
                label: VIEW_LABELS.lore,
                shortLabel: 'World',
                icon: Globe,
                badge: loreCount > 0 ? loreCount : null,
                tooltip: 'World bible, canon knowledge, and historical archives'
            },
            {
                id: 'inspector',
                label: VIEW_LABELS.inspector,
                shortLabel: 'Memory',
                icon: Search,
                badge: null,
                tooltip: 'Vector database semantic memory search'
            }
        ];
    } else if (isManuscriptGroup) {
        const hasSelectedScene = selectedSequence !== null && selectedScene !== null;
        const seqNum = hasSelectedScene
            ? story?.sequences?.[selectedSequence]?.number || selectedSequence + 1
            : null;
        const scnNum = hasSelectedScene ? selectedScene + 1 : null;
        items = [
            {
                id: 'structure',
                label: VIEW_LABELS.structure,
                shortLabel: 'Outline',
                icon: Layers,
                badge: null,
                tooltip: 'Acts, sequence architecture, and pacing outline'
            },
            {
                id: 'board',
                label: VIEW_LABELS.board,
                shortLabel: 'Board',
                icon: Columns3,
                badge: null,
                tooltip: 'Every scene as a card, by sequence and plot thread'
            },
            {
                id: 'writer',
                targetView: hasSelectedScene ? 'writer' : 'structure',
                label: VIEW_LABELS.sequence_dashboard,
                shortLabel: 'Scenes',
                icon: Feather,
                badge: null,
                tooltip: hasSelectedScene
                    ? `Write and inspect Scene ${seqNum}.${scnNum}`
                    : 'Select a scene from outline or manuscript tree'
            },
            {
                id: 'directive',
                label: VIEW_LABELS.directive,
                shortLabel: 'Change',
                icon: Wand2,
                badge: null,
                tooltip:
                    'Request a change and the AI will evaluate how to implement that change into the novel'
            },
            {
                id: 'editorial',
                label: VIEW_LABELS.editorial,
                shortLabel: 'Polish',
                icon: Scale,
                badge: null,
                tooltip: 'Autonomous editorial review, surgical edits, and prose polish'
            }
        ];
    }

    return (
        // Stays at the top of the page while it scrolls. The negative margins undo <main>'s padding so
        // the strip reaches its edges, and the negative top (that padding, plus most of the bar's own) lets the space above the tabs scroll away.
        <nav
            className="editorial-subnav sticky z-20 -top-5 md:-top-[3.25rem] -mx-4 md:-mx-8 px-4 md:px-8 -mt-4 md:-mt-8 pt-4 md:pt-8 mb-5 pb-2 bg-[var(--bg-void)] border-b border-edge/70 flex items-center justify-between gap-3"
            aria-label="Editorial Section Navigation"
        >
            {/* Below lg every tab gets an equal share of the row, icon over a short name, so none
                is off the edge. From lg up the full names fit side by side. */}
            <div className="grid grid-flow-col auto-cols-fr xl:flex xl:flex-nowrap items-center gap-1 xl:gap-1.5 p-1 bg-surface/90 backdrop-blur-md rounded-2xl border border-edge shadow-2xs w-full xl:w-auto">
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
                            onClick={() => onSelectView(item.targetView || item.id)}
                            className={`min-w-0 px-1 xl:px-3 py-1.5 rounded-xl text-[0.6875rem] xl:text-xs font-medium flex flex-col xl:flex-row items-center justify-center xl:justify-start gap-0.5 xl:gap-2 transition-all cursor-pointer whitespace-nowrap active:scale-95 ${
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
                            {item.shortLabel && item.shortLabel !== item.label ? (
                                <>
                                    <span className="xl:hidden max-w-full truncate">
                                        {item.shortLabel}
                                    </span>
                                    <span className="hidden xl:inline">{item.label}</span>
                                </>
                            ) : (
                                <span>{item.label}</span>
                            )}
                            {item.badge != null && (
                                <span
                                    className={`hidden xl:inline text-[0.625rem] font-mono px-1.5 py-0.2 rounded-full ${
                                        isActive
                                            ? 'bg-gold-ink/15 text-gold-ink font-bold'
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
