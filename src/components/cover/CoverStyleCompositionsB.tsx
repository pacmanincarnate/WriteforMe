/**
 * @module components/cover/CoverStyleCompositionsB
 * Cover style compositions 4-7 (Drop Initial Monogram, Bauhaus Rotation, Crescent Drift, Vintage Sash), dispatched by StylizedBlankCover.
 */

import type { CoverStyleContext, CoverStyleLargeContext } from './coverStyleTypes';

/**
 * @module components/cover/DropInitialMonogramComposition
 * STYLE 4: The 70px Drop Initial Monogram.
 */


export function DropInitialMonogramComposition({
    typo,
    title,
    isDark,
    cycleBtn,
}: CoverStyleContext) {
        const firstLetter = title.charAt(0) || 'E';

    return (
            <div
                className={`w-full h-full relative p-4 sm:p-5 pl-6 sm:pl-7 flex flex-col justify-between overflow-hidden ${
                    isDark
                        ? 'bg-gradient-to-br from-[#221B27] via-[#16111C] to-[#0C0812] text-[#F5F0E8]'
                        : 'bg-gradient-to-br from-[#F8F5EE] via-[#EBE2D2] to-[#DECDB7] text-ink-900'
                }`}
            >
                {cycleBtn}
                <div
                    className={`absolute top-3 bottom-3 right-3 left-6 sm:left-7 border ${
                        isDark ? 'border-[#C9A96E]/30' : 'border-gold/35'
                    } pointer-events-none`}
                >
                    <div className="absolute top-0 left-0 w-2 h-2 border-t-2 border-l-2 border-[#C9A96E]" />
                    <div className="absolute top-0 right-0 w-2 h-2 border-t-2 border-r-2 border-[#C9A96E]" />
                    <div className="absolute bottom-0 left-0 w-2 h-2 border-b-2 border-l-2 border-[#C9A96E]" />
                    <div className="absolute bottom-0 right-0 w-2 h-2 border-b-2 border-r-2 border-[#C9A96E]" />
                </div>

                <div className="flex justify-between items-center z-10 pt-1 px-1">
                    <span
                        className={`text-[0.5rem] font-serif tracking-[0.2em] uppercase font-bold ${
                            isDark ? 'text-[#C9A96E]' : 'text-gold-ink'
                        }`}
                    >
                        LIBER PRIMUS
                    </span>
                    <span className={`text-[0.625rem] ${isDark ? 'text-[#C9A96E]' : 'text-gold-ink'}`}>✹</span>
                </div>

                <div className="my-auto z-10 text-center px-2 py-1">
                    <div
                        style={{
                            fontFamily: "'Cinzel Decorative', 'Cinzel', serif",
                            fontSize: typo.dropCapSize
                        }}
                        className={`font-black leading-none ${
                            isDark
                                ? 'bg-gradient-to-b from-[#FFF0D0] via-[#C9A96E] to-[#99783D] bg-clip-text text-transparent [filter:drop-shadow(0_0_12px_rgba(201,169,110,0.5))]'
                                : 'bg-gradient-to-b from-[#8C6B32] to-[#4D3A1B] bg-clip-text text-transparent'
                        }`}
                    >
                        {firstLetter}
                    </div>

                    <h2
                        style={{
                            fontFamily: "'Cinzel Decorative', 'Cinzel', serif",
                            fontSize: `calc(${typo.fontSize} * var(--cover-fit, 1))`,
                            letterSpacing: typo.letterSpacing,
                            lineHeight: typo.lineHeight
                        }}
                        className={`font-bold uppercase mt-2 ${isDark ? 'text-[#F5F0E8]' : 'text-ink-900'}`}
                    >
                        {title}
                    </h2>
                </div>

                <div className="text-center z-10 pb-1">
                    <span
                        className={`text-[0.4375rem] font-mono tracking-[0.25em] uppercase ${
                            isDark ? 'text-[#8C7A58]' : 'text-ink-400'
                        }`}
                    >
                        • ELLIPSIS PROSE •
                    </span>
                </div>
            </div>
    );
}

/**
 * @module components/cover/BauhausRotationComposition
 * STYLE 5: The 90-degree Rotated Bauhaus Modernist.
 */


export function BauhausRotationComposition({
    typo,
    title,
    isDark,
    cycleBtn,
    isLarge,
}: CoverStyleLargeContext) {
    return (
            <div
                className={`w-full h-full relative p-4 sm:p-5 pl-6 sm:pl-7 flex overflow-hidden ${
                    isDark
                        ? 'bg-gradient-to-br from-[#16181E] via-[#0E1014] to-[#07080A] text-[#F5F0E8]'
                        : 'bg-gradient-to-br from-[#F4F2EB] via-[#E7E1D4] to-[#D9D1C0] text-ink-900'
                }`}
            >
                {cycleBtn}
                <div className="h-full flex items-center justify-center z-10 w-10 sm:w-12 border-r border-edge-bold pr-2">
                    <h2
                        style={{
                            fontFamily: "'Space Grotesk', sans-serif",
                            writingMode: 'vertical-rl',
                            transform: 'rotate(180deg)',
                            fontSize: `calc(${typo.fontSize} * var(--cover-fit, 1))`,
                            letterSpacing: typo.letterSpacing,
                            lineHeight: typo.lineHeight
                        }}
                        className={`font-black uppercase max-h-[90%] ${
                            isDark ? 'text-[#F5F0E8]' : 'text-ink-900'
                        }`}
                    >
                        {title}
                    </h2>
                </div>

                <div className="flex-1 h-full flex flex-col justify-between pl-3 sm:pl-4 z-10 py-1">
                    <div className="flex justify-between items-start">
                        <span
                            className={`text-[0.5rem] font-mono uppercase font-bold ${
                                isDark ? 'text-[#C9A96E]' : 'text-gold-ink'
                            }`}
                        >
                            SPEC.01
                        </span>
                        <div className={`w-3 h-3 ${isDark ? 'bg-[#C9A96E]' : 'bg-black'}`} />
                    </div>

                    <div className="my-auto">
                        <div
                            style={{ fontFamily: "'Space Grotesk', sans-serif" }}
                            className={`font-black ${
                                isLarge ? 'text-5xl sm:text-6xl' : 'text-4xl sm:text-5xl'
                            } leading-none ${isDark ? 'text-[#C9A96E]' : 'text-ink-900'}`}
                        >
                            01
                        </div>
                        <div
                            className={`text-[0.46875rem] font-mono uppercase tracking-widest mt-1.5 ${
                                isDark ? 'text-ink-400' : 'text-ink-600'
                            }`}
                        >
                            ORIGINAL MANUSCRIPT
                        </div>
                    </div>

                    <div className="font-mono text-[0.4375rem] text-ink-400 tracking-wider">SYS.NARRATIVE // EP</div>
                </div>
            </div>
    );
}

/**
 * @module components/cover/CrescentDriftComposition
 * STYLE 6: The Offset Crescent Moon & Drift.
 */


export function CrescentDriftComposition({
    typo,
    title,
    isDark,
    cycleBtn,
}: CoverStyleContext) {
    return (
            <div
                className={`w-full h-full relative p-4 sm:p-5 pl-6 sm:pl-7 flex flex-col justify-between overflow-hidden ${
                    isDark
                        ? 'bg-gradient-to-br from-[#161822] via-[#0E1018] to-[#07080E] text-[#F5F0E8]'
                        : 'bg-gradient-to-br from-[#FAF7F2] via-[#EFE7DC] to-[#E1D7C8] text-ink-900'
                }`}
            >
                {cycleBtn}
                <div
                    className={`absolute -top-6 -right-6 w-32 sm:w-36 h-32 sm:h-36 rounded-full pointer-events-none ${
                        isDark
                            ? 'bg-gradient-to-br from-[#C9A96E]/30 via-[#F4E2B8]/15 to-transparent shadow-[0_0_30px_rgba(201,169,110,0.25)]'
                            : 'bg-gradient-to-br from-[#B8935A]/35 via-[#EAD49E]/20 to-transparent'
                    }`}
                />

                <div className="flex justify-between items-center z-10 pt-1">
                    <span
                        className={`text-[0.5rem] font-mono tracking-[0.2em] uppercase ${
                            isDark ? 'text-ink-400' : 'text-ink-500'
                        }`}
                    >
                        Novella
                    </span>
                    <span className={`w-2 h-2 rounded-full ${isDark ? 'bg-[#C9A96E]' : 'bg-gold'}`} />
                </div>

                <div className="my-auto z-10 text-left pt-6 pb-2 pr-2">
                    <h2
                        style={{
                            fontFamily: "'Newsreader', 'Cormorant Garamond', Georgia, serif",
                            fontSize: `calc(${typo.fontSize} * var(--cover-fit, 1))`,
                            lineHeight: typo.lineHeight
                        }}
                        className={`italic font-normal ${
                            isDark ? 'text-[#FAF6EE] [text-shadow:0_1px_6px_rgba(0,0,0,0.9)]' : 'text-ink-900'
                        }`}
                    >
                        {title}
                    </h2>
                </div>

                <div className="flex justify-between items-end z-10 pb-1">
                    <span
                        className={`text-[0.4375rem] font-mono tracking-[0.2em] uppercase ${
                            isDark ? 'text-ink-500' : 'text-ink-400'
                        }`}
                    >
                        Edition Primus
                    </span>
                    <span
                        className={`w-4 h-4 rounded-xs flex items-center justify-center text-[0.53125rem] font-bold ${
                            isDark
                                ? 'bg-[#C9A96E]/20 text-[#C9A96E] border border-[#C9A96E]/40'
                                : 'bg-gold-tint text-gold-ink border border-gold-edge'
                        }`}
                    >
                        印
                    </span>
                </div>
            </div>
    );
}

/**
 * @module components/cover/VintageSashComposition
 * STYLE 7: The Angled Vintage Sash & Headline.
 */


export function VintageSashComposition({
    typo,
    title,
    isDark,
    cycleBtn,
}: CoverStyleContext) {
    return (
        <div
            className={`w-full h-full relative p-4 sm:p-5 flex flex-col justify-between overflow-hidden ${
                isDark
                    ? 'bg-gradient-to-br from-[#1C1917] via-[#12100F] to-[#0A0908] text-[#F5F0E8]'
                    : 'bg-gradient-to-br from-[#F8F4EB] via-[#EAE0CE] to-[#DCCEB8] text-ink-900'
            }`}
        >
            {cycleBtn}
            <span className={`absolute top-2.5 left-6 sm:left-7 text-xs ${isDark ? 'text-[#C9A96E]/60' : 'text-gold/60'}`}>
                ⌜
            </span>
            <span className={`absolute top-2.5 right-2.5 text-xs ${isDark ? 'text-[#C9A96E]/60' : 'text-gold/60'}`}>
                ⌝
            </span>
            <span
                className={`absolute bottom-2.5 left-6 sm:left-7 text-xs ${isDark ? 'text-[#C9A96E]/60' : 'text-gold/60'}`}
            >
                ⌞
            </span>
            <span className={`absolute bottom-2.5 right-2.5 text-xs ${isDark ? 'text-[#C9A96E]/60' : 'text-gold/60'}`}>
                ⌟
            </span>

            <div className="text-center z-10 pt-1 pl-4">
                <span className={`text-[0.5rem] font-mono tracking-widest ${isDark ? 'text-[#C9A96E]' : 'text-gold-ink'}`}>
                    ◈ ─── ❖ ─── ◈
                </span>
            </div>

            <div className="my-auto z-10 transform -rotate-6 sm:-rotate-7 -mx-10 w-[calc(100%+5rem)] py-3 sm:py-3.5 bg-black/80 dark:bg-black/90 border-y-2 border-[#C9A96E]/80 shadow-[0_4px_24px_rgba(0,0,0,0.55)] backdrop-blur-sm text-center">
                <h2
                    style={{
                        fontFamily: "'Prata', 'Merriweather', Georgia, serif",
                        fontSize: `calc(${typo.fontSize} * var(--cover-fit, 1))`,
                        letterSpacing: typo.letterSpacing,
                        lineHeight: typo.lineHeight
                    }}
                    className="font-bold uppercase px-6 text-[#FDF8F0] [text-shadow:0_2px_8px_rgba(0,0,0,0.9)]"
                >
                    {title}
                </h2>
                <div className="flex items-center justify-center gap-2 mt-1 px-4">
                    <div className="w-5 h-[1px] bg-[#C9A96E]/60" />
                    <span className="text-[0.46875rem] font-mono tracking-[0.25em] uppercase text-[#C9A96E] font-semibold whitespace-nowrap">
                        A NOVEL OF INTRIGUE
                    </span>
                    <div className="w-5 h-[1px] bg-[#C9A96E]/60" />
                </div>
            </div>

            <div className="text-center z-10 pb-1 pl-4">
                <span className={`text-[0.5rem] font-mono tracking-widest ${isDark ? 'text-[#C9A96E]' : 'text-gold-ink'}`}>
                    ◈ ─── ❖ ─── ◈
                </span>
            </div>
        </div>
    );
}
