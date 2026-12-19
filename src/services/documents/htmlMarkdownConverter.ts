/**
 * @module services/documents/htmlMarkdownConverter
 * Converts sanitized HTML fragments (Mammoth/EPUB chapter bodies) into clean
 * structured Markdown via DOMParser.
 */
/** Converts sanitized HTML fragments (Mammoth/EPUB) into clean structured Markdown. */
export function convertHtmlToMarkdown(htmlContent: string): string {
    if (!htmlContent || typeof htmlContent !== 'string') return '';
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<div>${htmlContent}</div>`, 'text/html');

    const toRemove = doc.querySelectorAll('script, style, head, nav, svg');
    toRemove.forEach((el) => el.remove());

    const formatHtmlTable = (tableNode: Element): string => {
        const rows = Array.from(tableNode.querySelectorAll('tr'));
        if (!rows.length) return '';
        const matrix = rows.map((r) =>
            Array.from(r.querySelectorAll('th, td')).map((c) =>
                (c.textContent || '').trim().replace(/\|/g, '\\|')
            )
        );
        if (!matrix.length) return '';
        const maxCols = Math.max(...matrix.map((r) => r.length));
        if (maxCols === 0) return '';

        let md =
            '| ' +
            (matrix[0] || [])
                .concat(Array<string>(maxCols - (matrix[0]?.length || 0)).fill(''))
                .join(' | ') +
            ' |\n';
        md += '| ' + Array<string>(maxCols).fill('---').join(' | ') + ' |\n';
        for (let i = 1; i < matrix.length; i++) {
            const row = matrix[i];
            md +=
                '| ' +
                row.concat(Array<string>(maxCols - row.length).fill('')).join(' | ') +
                ' |\n';
        }
        return md;
    };

    const walk = (node: Node | null): string => {
        if (!node) return '';
        if (node.nodeType === Node.TEXT_NODE) {
            return (node.nodeValue || '').replace(/\s+/g, ' ');
        }
        if (node.nodeType !== Node.ELEMENT_NODE) return '';

        const el = node as Element;
        const tag = el.tagName.toLowerCase();
        let inner = '';
        for (const child of Array.from(el.childNodes)) {
            inner += walk(child);
        }

        switch (tag) {
            case 'h1':
                return `\n\n# ${inner.trim()}\n\n`;
            case 'h2':
                return `\n\n## ${inner.trim()}\n\n`;
            case 'h3':
                return `\n\n### ${inner.trim()}\n\n`;
            case 'h4':
                return `\n\n#### ${inner.trim()}\n\n`;
            case 'h5':
            case 'h6':
                return `\n\n##### ${inner.trim()}\n\n`;
            case 'p':
                return `\n\n${inner.trim()}\n\n`;
            case 'br':
                return '\n';
            case 'hr':
                return '\n\n---\n\n';
            case 'strong':
            case 'b':
                return inner.trim() ? `**${inner.trim()}**` : '';
            case 'em':
            case 'i':
                return inner.trim() ? `*${inner.trim()}*` : '';
            case 'code':
                return `\`${inner.trim()}\``;
            case 'pre':
                return `\n\n\`\`\`\n${(el.textContent || '').trim()}\n\`\`\`\n\n`;
            case 'blockquote':
                return `\n\n> ${inner.trim().replace(/\n/g, '\n> ')}\n\n`;
            case 'li':
                return `\n- ${inner.trim()}`;
            case 'ul':
            case 'ol':
                return `\n${inner}\n`;
            case 'table':
                return `\n\n${formatHtmlTable(el)}\n\n`;
            default:
                return inner;
        }
    };

    const rawMd = walk(doc.body.firstChild || doc.body);
    return rawMd.replace(/\n{3,}/g, '\n\n').trim();
}
