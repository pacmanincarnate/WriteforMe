/**
 * Text that is too small or too faint to read, on whatever screen is open. Runs in the page.
 *
 * Small is under 12 px. Faint is under the WCAG AA contrast for its size: 4.5 to 1, or 3 to 1 for
 * large text. Switched-off controls are left out, as WCAG does, and so is text over a picture or a
 * gradient, whose background cannot be read from the styles. The hint in an empty field counts as text.
 */
export function findUnreadableText() {
    const channels = (colour) => {
        const n = (colour.match(/[\d.]+(?:e-?\d+)?/g) || []).map(Number);
        const scale = colour.startsWith('color(') ? 255 : 1;
        return [n[0] * scale, n[1] * scale, n[2] * scale, n.length > 3 ? n[3] : 1];
    };
    const over = (top, under) => {
        const a = top[3];
        return [0, 1, 2].map((i) => top[i] * a + under[i] * (1 - a)).concat(1);
    };
    const luminance = (colour) => {
        const [r, g, b] = colour.slice(0, 3).map((v) => {
            const c = v / 255;
            return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (a, b) => {
        const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
        return (high + 0.05) / (low + 0.05);
    };
    /** The colour behind an element, or null when it is a picture. */
    const behind = (el) => {
        const layers = [];
        for (let node = el; node; node = node.parentElement) {
            const style = getComputedStyle(node);
            if (style.backgroundImage !== 'none') return null;
            const colour = channels(style.backgroundColor);
            if (colour[3] > 0) layers.push(colour);
            if (colour[3] === 1) break;
        }
        return layers.reverse().reduce((under, top) => over(top, under), [255, 255, 255, 1]);
    };
    const opacityOf = (el) => {
        let opacity = 1;
        for (let node = el; node; node = node.parentElement) opacity *= Number(getComputedStyle(node).opacity);
        return opacity;
    };

    const found = [];
    for (const field of document.querySelectorAll('input[placeholder], textarea[placeholder]')) {
        const box = field.getBoundingClientRect();
        const ground = behind(field);
        if (field.value || field.disabled || box.width < 2 || !ground) continue;
        const ink = channels(getComputedStyle(field, '::placeholder').color);
        ink[3] *= opacityOf(field);
        const ratio = contrast(over(ink, ground), ground);
        if (ratio >= 4.495) continue;
        found.push({
            words: field.placeholder.slice(0, 50),
            size: parseFloat(getComputedStyle(field).fontSize),
            ratio: Math.round(ratio * 100) / 100,
            isSmall: false,
            isFaint: true,
            owner: `${field.tagName.toLowerCase()}::placeholder.${String(field.className).slice(0, 110)}`
        });
    }
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const seen = new Set();
    for (let text = walker.nextNode(); text; text = walker.nextNode()) {
        const el = text.parentElement;
        const words = text.textContent.trim();
        if (!words || !el || seen.has(el) || !/[\p{L}\p{N}]/u.test(words)) continue;
        seen.add(el);
        if (el.closest('script, style, option, svg, :disabled, [aria-disabled="true"], [aria-hidden="true"]')) continue;
        const box = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        if (box.width < 2 || box.height < 2 || style.visibility === 'hidden') continue;
        const opacity = opacityOf(el);
        if (opacity < 0.05) continue;
        const size = parseFloat(style.fontSize) / (parseFloat(getComputedStyle(document.documentElement).fontSize) / 16);
        const isLarge = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
        const ground = behind(el);
        if (!ground) continue;
        const ink = channels(style.color);
        ink[3] *= opacity;
        const ratio = contrast(over(ink, ground), ground);
        const isSmall = size < 11.99;
        const isFaint = ratio < (isLarge ? 3 : 4.5) - 0.005;
        if (!isSmall && !isFaint) continue;
        found.push({
            words: words.replace(/\s+/g, ' ').slice(0, 50),
            size: Math.round(size * 10) / 10,
            ratio: Math.round(ratio * 100) / 100,
            isSmall,
            isFaint,
            owner: `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 110)}`
        });
    }
    return found;
}
