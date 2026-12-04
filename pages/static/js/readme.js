// README post-processing: make the generated "fields" and "sample event" sections collapsible.
// Closed by default. Works on the HTML produced by `marked`, two README conventions are handled.

// Turns Markdown into a safe DocumentFragment (or null when the sanitizer is not available).
// `marked` does not filter anything: a README can contain <script>, onerror="..." handlers, javascript: links, <iframe>...
// DOMPurify removes all of that and keeps the normal content (headings, tables, code, images, links, <details>).
// DOMPurify keeps forms, inputs, <style> and inline SVG by default. A README has no use for them and they allow a fake login form or a
// <style> that hides the page, so they are removed too, with the inline `style` attribute (overlays).
const SANITIZE_OPTIONS = {
    FORBID_TAGS: ['style', 'form', 'input', 'textarea', 'select', 'button', 'svg', 'math', 'link', 'meta', 'object', 'embed'],
    FORBID_ATTR: ['style']
};

export function markdownToFragment(markdown) {
    if (typeof DOMPurify === 'undefined' || typeof marked === 'undefined') return null;
    const wrapper = document.createElement('div');
    wrapper.innerHTML = DOMPurify.sanitize(marked.parse(markdown), SANITIZE_OPTIONS);
    const fragment = document.createDocumentFragment();
    fragment.append(...wrapper.childNodes);
    return fragment;
}

// Fail closed: if the sanitizer is not available the README is shown as plain text, never as unfiltered HTML.
export function renderReadme(root, markdown) {
    root.replaceChildren();
    const title = document.createElement('h3');
    title.textContent = 'README';
    root.append(title);

    const fragment = markdownToFragment(markdown);
    if (!fragment) {
        const note = document.createElement('p');
        note.className = 'install-muted';
        note.textContent = 'The README is shown as plain text because the page could not load the tool that cleans it.';
        const pre = document.createElement('pre');
        pre.textContent = markdown;
        root.append(note, pre);
        return false;
    }
    root.append(fragment);
    return true;
}

// ---------- prerequisites section of a README ----------
// The READMEs written with the Elastic template have a section "What do I need to use this integration?", often with a
// "Vendor prerequisites" sub-section; older or hand-written ones call it "Requirements" or "Prerequisites". Checked on 10 READMEs
// (2026-12-02): found in 9. The most precise match wins.
const PREREQUISITE_TITLES = [
    /^vendor prerequisites$/i,
    /what do i need/i,
    /^(requirements|prerequisites)$/i
];

// Headings of a Markdown text, ignoring the lines inside fenced code blocks
function markdownHeadings(lines) {
    const headings = [];
    let fenced = false;
    lines.forEach((line, index) => {
        if (/^\s*(```|~~~)/.test(line)) { fenced = !fenced; return; }
        if (fenced) return;
        const match = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
        if (match) headings.push({ index, level: match[1].length, text: match[2] });
    });
    return headings;
}

/**
 * @returns {{ title: string, markdown: string } | null} the section of the README that lists the prerequisites,
 *          without its heading, up to the next heading of the same or a higher level.
 */
export function findPrerequisites(markdown) {
    const lines = String(markdown || '').split('\n');
    const headings = markdownHeadings(lines);
    for (const pattern of PREREQUISITE_TITLES) {
        const at = headings.findIndex(h => pattern.test(h.text));
        if (at === -1) continue;
        const start = headings[at];
        const next = headings.slice(at + 1).find(h => h.level <= start.level);
        const body = lines.slice(start.index + 1, next ? next.index : lines.length).join('\n').trim();
        if (body) return { title: start.text, markdown: body };
    }
    return null;
}

// Headings such as "log fields", "instance fields", "log sample event", "node sample event".
const SECTION_TITLE = /(^|\s)(fields|sample event)$/i;

function isHeading(el) {
    return /^H[1-6]$/.test(el.tagName);
}

// The generated tables start with a bold "Exported fields" label, redundant once it is the summary.
function dropFieldsLabel(details) {
    const first = details.querySelector(':scope > summary + p');
    if (first && /^Exported fields$/i.test(first.textContent.trim())) first.remove();
}

// Wraps `nodes` (consecutive siblings) in a closed <details>, inserted where the first node was.
function wrapInDetails(summaryText, nodes) {
    const details = document.createElement('details');
    details.className = 'readme-collapsible';
    const summary = document.createElement('summary');
    summary.textContent = summaryText;
    nodes[0].before(details);
    details.append(summary, ...nodes);
    return details;
}

export function collapseReadmeSections(root) {
    // 1. A heading ending with "fields" or "sample event": the heading becomes the summary,
    //    the content is everything up to the next heading of the same or a higher level.
    root.querySelectorAll('h2, h3, h4, h5, h6').forEach(heading => {
        const title = heading.textContent.trim();
        if (!SECTION_TITLE.test(title)) return;
        const level = Number(heading.tagName[1]);
        const content = [];
        for (let node = heading.nextElementSibling; node; node = node.nextElementSibling) {
            if (isHeading(node) && Number(node.tagName[1]) <= level) break;
            content.push(node);
        }
        if (content.length === 0) return;
        const details = document.createElement('details');
        details.className = 'readme-collapsible';
        const summary = document.createElement('summary');
        summary.textContent = title;
        heading.replaceWith(details);
        details.append(summary, ...content);
        dropFieldsLabel(details);
    });

    // 2. READMEs without such headings: the generated blocks on their own.
    //    "Exported fields" + table, and "An example event for `x` looks as following:" + code block.
    root.querySelectorAll('p').forEach(p => {
        if (p.closest('details')) return; // already collapsed by rule 1
        const text = p.textContent.trim();
        const next = p.nextElementSibling;
        if (/^Exported fields$/i.test(text) && next && next.tagName === 'TABLE') {
            dropFieldsLabel(wrapInDetails('Exported fields', [p, next]));
        } else if (/^An example event for .* looks as following:?$/i.test(text) && next && next.tagName === 'PRE') {
            const stream = p.querySelector('code');
            wrapInDetails(stream ? `Sample event: ${stream.textContent}` : 'Sample event', [p, next]);
        }
    });
}
