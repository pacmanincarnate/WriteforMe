/**
 * Runs inside the page (Playwright serialises it), so it must not use anything from this file's
 * scope. Returns every piece of content that rolls off the page or out of its box.
 *
 * It looks at what a person actually sees: each line of text, and each image, icon, button and
 * field. For each one it walks up the page and asks three questions.
 *
 *   clipped         A box with `overflow: hidden` cuts it off, and there is no ellipsis to say so.
 *   scrolls         A box scrolls sideways to reach it. On this app that reads as "rolled off".
 *   spills          It pokes out of the card, chip or button that is meant to hold it.
 *   off-page        Nothing clips it and it runs past the edge of the window.
 *   page-scrolls    The page itself scrolls sideways.
 *   squeezed        Nothing overflows, but its column is so narrow it reads a few letters a line.
 *
 * A box that is meant to scroll or clip says so with `data-overflow-ok="<why>"`; nothing inside it
 * is reported against it. See docs/TESTING.md.
 */
export function findOverflow() {
    const TOLERANCE = 1.5;
    const CONTROL_BLEED = 8;
    // Four or more lines, none wider than about five letters.
    const SQUEEZED_LINES = 4;
    const SQUEEZED_EMS = 2.5;
    const viewportWidth = document.documentElement.clientWidth;
    const viewportHeight = window.innerHeight;
    const findings = [];
    const seen = new Set();

    const name = (el) => {
        const classes = typeof el.className === 'string' ? el.className.trim().split(/\s+/) : [];
        const label = classes.filter(Boolean).slice(0, 3).join('.');
        return el.tagName.toLowerCase() + (el.id ? `#${el.id}` : '') + (label ? `.${label}` : '');
    };
    const where = (el) => {
        const parts = [];
        for (let node = el; node && node !== document.body && parts.length < 3; node = node.parentElement) {
            parts.unshift(name(node));
        }
        return parts.join(' > ');
    };
    const snippet = (text) => {
        const clean = String(text || '').replace(/\s+/g, ' ').trim();
        return clean.length > 70 ? `${clean.slice(0, 67)}...` : clean;
    };
    const report = (kind, box, text, by, owner = box) => {
        const key = `${kind}|${where(box)}|${snippet(text).slice(0, 30)}`;
        if (seen.has(key)) return;
        seen.add(key);
        findings.push({ kind, box: where(box), owner: name(owner), text: snippet(text), by: Math.round(by) });
    };

    const styleCache = new WeakMap();
    const styleOf = (el) => {
        let style = styleCache.get(el);
        if (!style) {
            style = getComputedStyle(el);
            styleCache.set(el, style);
        }
        return style;
    };
    /** The area a box shows its content in: its border box minus borders. */
    const clipArea = (el) => {
        const rect = el.getBoundingClientRect();
        return {
            left: rect.left + el.clientLeft,
            top: rect.top + el.clientTop,
            right: rect.left + el.clientLeft + el.clientWidth,
            bottom: rect.top + el.clientTop + el.clientHeight
        };
    };
    const hasOwnBox = (el) => {
        const style = styleOf(el);
        if (style.display === 'inline' || style.display === 'contents') return false;
        const painted = style.backgroundColor !== 'rgba(0, 0, 0, 0)' && style.backgroundColor !== 'transparent';
        // A rule above or below a row holds nothing in sideways; the card around it does.
        const bordered = ['Right', 'Left'].some(
            (side) => parseFloat(style[`border${side}Width`]) > 0 && style[`border${side}Style`] !== 'none'
        );
        return painted || bordered || style.backgroundImage !== 'none';
    };

    /**
     * @param rect   where the content is drawn
     * @param owner  the element that holds it
     * @param text   what to show in the report
     * @param isText whether an ellipsis can stand in for the cut-off part
     * @param subject the element to name in the report
     */
    const check = (rect, owner, text, isText, subject = owner) => {
        if (rect.width < 1 || rect.height < 1) return;
        if (owner.closest('[data-overflow-ok]')) return;
        let ellipsis = false;
        let boxChecked = false;
        let fixed = false;
        // Set once a box that scrolls up and down is passed: what it hides is a scroll away.
        let scrollsY = false;
        for (let el = owner; el && el !== document.documentElement; el = el.parentElement) {
            const style = styleOf(el);
            if (style.position === 'fixed') fixed = true;
            if (isText && style.textOverflow === 'ellipsis') ellipsis = true;

            if (!boxChecked && el !== document.body && hasOwnBox(el)) {
                boxChecked = true;
                const box = el.getBoundingClientRect();
                const by = Math.max(rect.right - box.right, box.left - rect.left);
                // A control may sit a few pixels proud of its row so the hover area lines up.
                const allowed = isText ? TOLERANCE : CONTROL_BLEED;
                if (by > allowed && style.overflowX === 'visible') report('spills', el, text, by, subject);
            }

            const clipsX = style.overflowX !== 'visible';
            const clipsY = !scrollsY && (style.overflowY === 'hidden' || style.overflowY === 'clip');
            if (style.overflowY === 'auto' || style.overflowY === 'scroll') scrollsY = true;
            if (!clipsX && !clipsY) continue;
            const area = clipArea(el);
            // A box squeezed to nothing is hiding its content on purpose (screen-reader text, a
            // closed accordion).
            if (area.right - area.left <= 1 || area.bottom - area.top <= 1) return;

            if (clipsX) {
                const by = Math.max(rect.right - area.right, area.left - rect.left);
                const anyShowing = rect.left < area.right && rect.right > area.left;
                if (by > TOLERANCE) {
                    const scrolls = style.overflowX === 'auto' || style.overflowX === 'scroll';
                    if (scrolls) {
                        // A space left hanging at the end of a wrapped line measures as past
                        // the edge, but the box has nowhere to scroll to.
                        if (el.scrollWidth - el.clientWidth <= TOLERANCE) return;
                        report('scrolls', el, text, by, subject);
                    } else if (!ellipsis && anyShowing) {
                        report('clipped', el, text, by, subject);
                    }
                    return;
                }
            }
            if (clipsY && style.webkitLineClamp === 'none') {
                // Only a line cut through the middle; whole hidden lines are a fold.
                const cutBottom = rect.top < area.bottom - 3 && rect.bottom > area.bottom + 3;
                const cutTop = rect.bottom > area.top + 3 && rect.top < area.top - 3;
                if (cutBottom || cutTop) {
                    report('clipped', el, text, Math.max(rect.bottom - area.bottom, area.top - rect.top), subject);
                    return;
                }
            }
            if (clipsY && (rect.bottom <= area.top || rect.top >= area.bottom)) return;
        }
        // Nothing clipped it. Parked wholly outside the window (a closed drawer) is fine.
        if (rect.right <= 0 || rect.left >= viewportWidth) {
            if (fixed) return;
        }
        const by = Math.max(rect.right - viewportWidth, -rect.left);
        if (by > TOLERANCE) report('off-page', subject, text, by);
    };

    const visible = (el) =>
        el.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true });

    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.nodeValue.trim()) continue;
        const owner = node.parentElement;
        if (!owner || owner.closest('svg, select, textarea, script, style, noscript')) continue;
        if (!visible(owner)) continue;
        range.selectNodeContents(node);
        const lines = [...range.getClientRects()];
        for (const rect of lines) check(rect, owner, node.nodeValue, true);

        const style = styleOf(owner);
        const widest = Math.max(...lines.map((rect) => rect.width));
        const upright = style.writingMode.startsWith('vertical');
        if (
            !upright &&
            lines.length >= SQUEEZED_LINES &&
            widest < SQUEEZED_EMS * parseFloat(style.fontSize) &&
            !owner.closest('[data-overflow-ok]')
        ) {
            report('squeezed', owner.parentElement || owner, node.nodeValue, widest, owner);
        }
    }
    for (const el of document.querySelectorAll('img, svg, canvas, video, button, input, select, textarea, [role="button"]')) {
        if (el.parentElement?.closest('svg') || !visible(el)) continue;
        const label = el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('alt') || el.textContent;
        check(el.getBoundingClientRect(), el.parentElement || el, label || '', false, el);
    }

    const pageBy = document.documentElement.scrollWidth - viewportWidth;
    if (pageBy > TOLERANCE) report('page-scrolls', document.body, '', pageBy);

    return { findings, viewport: { width: viewportWidth, height: viewportHeight } };
}
