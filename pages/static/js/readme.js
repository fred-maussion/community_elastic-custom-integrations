// README post-processing: make the generated "fields" and "sample event" sections collapsible.
// Closed by default. Works on the HTML produced by `marked`, two README conventions are handled.

// Turns the Markdown of a README into safe HTML.
// `marked` does not filter anything: a README can contain <script>, onerror="..." handlers, javascript: links, <iframe>...
// DOMPurify removes all of that and keeps the normal content (headings, tables, code, images, links, <details>).
// DOMPurify keeps forms, inputs, <style> and inline SVG by default. A README has no use for them and they allow a fake login form or a
// <style> that hides the page, so they are removed too, with the inline `style` attribute (overlays).
const SANITIZE_OPTIONS = {
    FORBID_TAGS: ['style', 'form', 'input', 'textarea', 'select', 'button', 'svg', 'math', 'link', 'meta', 'object', 'embed'],
    FORBID_ATTR: ['style']
};

// Fail closed: if the sanitizer is not available the README is shown as plain text, never as unfiltered HTML.
export function renderReadme(root, markdown) {
    root.replaceChildren();
    const title = document.createElement('h3');
    title.textContent = 'README';
    root.append(title);

    if (typeof DOMPurify === 'undefined' || typeof marked === 'undefined') {
        const note = document.createElement('p');
        note.className = 'install-muted';
        note.textContent = 'The README is shown as plain text because the page could not load the tool that cleans it.';
        const pre = document.createElement('pre');
        pre.textContent = markdown;
        root.append(note, pre);
        return false;
    }
    const wrapper = document.createElement('div');
    wrapper.innerHTML = DOMPurify.sanitize(marked.parse(markdown), SANITIZE_OPTIONS);
    root.append(...wrapper.childNodes);
    return true;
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
