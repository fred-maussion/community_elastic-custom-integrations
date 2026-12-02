// Small DOM helpers. Registry strings are only ever put in the page as text (never parsed as HTML).

// Escapes a string for use in HTML text or in an attribute value.
export function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

// el('p', { class: 'x', text: 'hello', 'aria-label': 'y', onclick: fn }, child1, child2)
// Strings among the children become text nodes.
export function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
        if (value == null || value === false) continue;
        if (key === 'class') node.className = value;
        else if (key === 'text') node.textContent = value;
        else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value);
        else node.setAttribute(key, value === true ? '' : value);
    }
    children.flat().forEach(child => {
        if (child == null || child === false) return;
        node.append(child.nodeType ? child : document.createTextNode(String(child)));
    });
    return node;
}

// Returns the absolute URL if it is http(s), null otherwise (blocks javascript: and similar)
export function safeHttpUrl(value) {
    try {
        const url = new URL(value, window.location.href);
        return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
    } catch (e) {
        return null;
    }
}

export async function copyToClipboard(text) {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch (e) {
        const area = el('textarea', { readonly: true, style: 'position:fixed;left:-9999px' });
        area.value = text;
        document.body.append(area);
        area.select();
        let ok = false;
        try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
        area.remove();
        return ok;
    }
}
