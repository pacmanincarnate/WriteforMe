/**
 * @module components/cover/CoverStyleCompositionsA
 * Cover style compositions 0-3 (Monumental Spine, Graphic Chunk, Tilted Script, Architectural Monolith), dispatched by StylizedBlankCover.
 */

import type { CoverStyleContext } from './coverStyleTypes';

/**
 * @module components/cover/MonumentalSpineComposition
 * STYLE 0: The Monumental Vertical Spine Run.
 */


export function MonumentalSpineComposition({
    typo,
    title,
    isDark,
    cycleBtn,
}: CoverStyleContext) {
    return (
            <div
                className={`w-full h-full relative p-4 sm:p-5 flex overflow-hidden ${
                    isDark
                        ? 'bg-gradient-to-br from-[#222228] via-[#16161A] to-[#0E0E10] text-[#F5F0E8]'
                        : 'bg-gradient-to-br from-[#FAF8F5] via-[#F2ECE1] to-[#E5DDD0] text-ink-900'
                }`}
            >
                {cycleBtn}
                <div
                    className={`absolute top-3 bottom-3 right-3 left-6 sm:left-7 border ${
                        isDark ? 'border-[#C9A96E]/20' : 'border-gold-edge'
                    } pointer-events-none`}
                />

                <div className="h-full flex items-center justify-center z-10 pl-5 sm:pl-6">
                    <h2
                        style={{
                            fontFamily: "'Bodoni Moda', 'DM Serif Display', Georgia, serif",
                            writingMode: 'vertical-rl',
                            transform: 'rotate(180deg)',
                            fontSize: `calc(${typo.fontSize} * var(--cover-fit, 1))`,
                            letterSpacing: typo.letterSpacing,
                            lineHeight: typo.lineHeight
                        }}
                        className={`font-bold uppercase max-h-[90%] ${
                            isDark ? 'text-[#F5F0E8] [text-shadow:0_1px_4px_rgba(0,0,0,0.9)]' : 'text-ink-900'
                        }`}
                    >
                        {title}
                    </h2>
                </div>

                <div className="flex-1 h-full flex flex-col justify-between items-end z-10 pr-1 sm:pr-2">
                    <div className="text-right pt-1">
                        <span
                            className={`text-base ${
                                isDark
                                    ? 'text-[#C9A96E] [text-shadow:0_0_8px_rgba(201,169,110,0.8)]'
                                    : 'text-gold'
                            }`}
                        >
                            ✦
                        </span>
                        <div
                            className={`text-[0.46875rem] font-mono tracking-[0.25em] uppercase font-bold mt-1 ${
                                isDark ? 'text-[#C9A96E]' : 'text-gold-ink'
                            }`}
                        >
                            FOLIO 01
                        </div>
                    </div>

                    <div className="text-right pb-1">
                        <div
                            className={`w-6 h-[1px] ml-auto mb-2 ${
                                isDark ? 'bg-[#C9A96E]/40' : 'bg-gold/40'
                            }`}
                        />
                        <span
                            className={`text-[0.46875rem] font-mono tracking-[0.3em] uppercase block ${
                                isDark ? 'text-[#8C7A58]' : 'text-ink-400'
                            }`}
                        >
                            ELLIPSIS
                        </span>
                    </div>
                </div>
            </div>
    );
}

/**
 * @module components/cover/GraphicChunkComposition
 * STYLE 1: The Massive Graphic Chunk.
 */


export function GraphicChunkComposition({
    typo,
    title,
    isDark,
    cycleBtn,
}: CoverStyleContext) {
    return (
            <div
                className={`w-full h-full relative p-4 sm:p-5 pl-7 sm:pl-8 flex flex-col justify-between overflow-hidden ${
                    isDark
                        ? 'bg-gradient-to-br from-[#1A1C24] via-[#121318] to-[#0A0B0E] text-[#F5F0E8]'
                        : 'bg-gradient-to-br from-[#F5F2EC] via-[#EAE4DA] to-[#DCD5C7] text-ink-900'
                }`}
            >
                {cycleBtn}
                <div className="flex justify-between items-start z-10">
                    <div
                        className={`px-2 py-0.5 rounded-xs text-[0.46875rem] font-mono uppercase font-black tracking-wider ${
                            isDark
                                ? 'bg-[#C9A96E] text-ink-950 shadow-[0_0_10px_rgba(201,169,110,0.5)]'
                                : 'bg-stone-900 text-white'
                        }`}
                    >
                        NOVEL // 01
                    </div>
                    <span className={`text-[0.5rem] font-mono tracking-widest ${isDark ? 'text-ink-500' : 'text-ink-400'}`}>
                        SPEC.2026
                    </span>
                </div>

                <div className="my-auto z-10 text-left py-1">
                    <h2
                        style={{
                            fontFamily: "'Syne', 'Unbounded', 'Plus Jakarta Sans', sans-serif",
                            fontSize: `calc(${typo.fontSize} * var(--cover-fit, 1))`,
                            lineHeight: typo.lineHeight,
                            letterSpacing: typo.letterSpacing
                        }}
                        className={`font-black uppercase ${isDark ? 'text-[#F5F0E8]' : 'text-ink-900'}`}
                    >
                        {title}
                    </h2>
                    <div
                        className={`w-12 sm:w-16 h-1.5 mt-3 sm:mt-4 rounded-full ${
                            isDark ? 'bg-gradient-to-r from-[#C9A96E] to-[#F4E2B8]' : 'bg-gold'
                        }`}
                    />
                </div>

                <div className="flex justify-between items-end z-10 font-mono text-[0.4375rem] tracking-widest text-ink-400">
                    <span>ATELIER EDITION</span>
                    <span>ELLIPSIS PROSE</span>
                </div>
            </div>
    );
}

/**
 * @module components/cover/TiltedScriptComposition
 * STYLE 2: The Tilted Script & Lunar Disc.
 */


export function TiltedScriptComposition({
    typo,
    title,
    isDark,
    cycleBtn,
}: CoverStyleContext) {
    return (
            <div
                className={`w-full h-full relative p-4 sm:p-5 pl-6 sm:pl-7 flex flex-col justify-between overflow-hidden ${
                    isDark
                        ? 'bg-gradient-to-br from-[#241A28] via-[#16101B] to-[#0D0812] text-[#F5F0E8]'
                        : 'bg-gradient-to-br from-[#FAF4F0] via-[#EFE2DA] to-[#E2D2C8] text-ink-900'
                }`}
            >
                {cycleBtn}
                <div
                    className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-32 h-32 rounded-full blur-xl pointer-events-none ${
                        isDark ? 'bg-[#C9A96E]/20' : 'bg-gold-tint'
                    }`}
                />

                <div className="text-center z-10 pt-1">
                    <span
                        className={`text-[0.5rem] font-mono tracking-[0.28em] uppercase ${
                            isDark ? 'text-[#C9A96E]' : 'text-gold-ink'
                        }`}
                    >
                        ✦ A TALE OF ✦
                    </span>
                </div>

                <div className="my-auto z-10 text-center px-1 py-2 transform -rotate-6 sm:-rotate-8 scale-105">
                    <h2
                        style={{
                            fontFamily: "'Pinyon Script', cursive",
                            fontSize: `calc(${typo.fontSize} * var(--cover-fit, 1))`,
                            lineHeight: typo.lineHeight
                        }}
                        className={
                            isDark ? 'text-[#FAF5E8] [text-shadow:0_0_14px_rgba(201,169,110,0.7)]' : 'text-ink-900'
                        }
                    >
                        {title}
                    </h2>
                </div>

                <div className="text-center z-10 pb-1">
                    <span className={`text-base ${isDark ? 'text-[#C9A96E]' : 'text-gold'}`}>❦</span>
                </div>
            </div>
    );
}

/**
 * @module components/cover/ArchitecturalMonolithComposition
 * STYLE 3: The Architectural Monolith.
 */


export function ArchitecturalMonolithComposition({
    typo,
    title,
    isDark,
    cycleBtn,
}: CoverStyleContext) {
    return (
            <div
                className={`w-full h-full relative p-4 sm:p-5 pl-6 sm:pl-7 flex flex-col justify-between overflow-hidden ${
                    isDark
                        ? 'bg-gradient-to-br from-[#1A1A1E] via-[#111114] to-[#08080A] text-[#F5F0E8]'
                        : 'bg-gradient-to-br from-[#F6F4F0] via-[#EAE6DD] to-[#DDD7CA] text-ink-900'
                }`}
            >
                {cycleBtn}
                <div className="flex justify-between items-center z-10">
                    <span
                        className={`text-[0.5rem] font-mono tracking-[0.25em] uppercase font-semibold ${
                            isDark ? 'text-ink-400' : 'text-ink-500'
                        }`}
                    >
                        ARCHIVE // 01
                    </span>
                    <span className={`w-1.5 h-1.5 rounded-full ${isDark ? 'bg-[#C9A96E]' : 'bg-gold'}`} />
                </div>

                <div className="my-auto z-10 text-center py-2">
                    <h2
                        style={{
                            fontFamily: "'Antonio', 'Oswald', sans-serif",
                            fontSize: `calc(${typo.fontSize} * var(--cover-fit, 1))`,
                            letterSpacing: typo.letterSpacing,
                            lineHeight: typo.lineHeight
                        }}
                        className={`font-light uppercase ${isDark ? 'text-[#F5F0E8]' : 'text-ink-900'}`}
                    >
                        {title}
                    </h2>

                    <div className="relative w-12 sm:w-14 h-12 sm:h-14 mx-auto my-3 flex items-center justify-center opacity-75">
                        <div
                            className={`absolute inset-0 rounded-full border border-dashed ${
                                isDark ? 'border-[#C9A96E]/50' : 'border-gold/50'
                            }`}
                        />
                        <div
                            className={`w-6 sm:w-7 h-6 sm:h-7 rounded-full border ${
                                isDark ? 'border-[#C9A96E]' : 'border-gold'
                            }`}
                        />
                        <div className={`w-2 h-2 rounded-full ${isDark ? 'bg-[#C9A96E]' : 'bg-gold'}`} />
                        <div className={`absolute w-full h-[1px] ${isDark ? 'bg-[#C9A96E]/30' : 'bg-gold/30'}`} />
                    </div>
                </div>

                <div className="text-center z-10">
                    <span
                        className={`text-[0.46875rem] font-mono tracking-[0.35em] uppercase px-2.5 py-0.5 border ${
                            isDark ? 'border-stone-700 text-ink-300' : 'border-edge-300 text-ink-700'
                        }`}
                    >
                        [ ELLIPSIS // PROSE ]
                    </span>
                </div>
            </div>
    );
}
