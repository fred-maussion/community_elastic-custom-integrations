// "Version history" tab.
// - Published versions come from the registry: /search?package=<name>&all=true (pre-releases only when the header toggle is on).
// - The changelog comes from /package/<name>/<latest>/changelog.yml, which lists every version of the package, even the ones
//   that were never published to this registry (the OVH packages list 0.1.0 there, only 1.0.0 is published).
// - js-yaml is loaded only when this tab is opened, pinned with an SRI hash.
import { el, safeHttpUrl } from './dom.js';
import { parseApiResponse, buildSearchUrl } from './registry.js';
import { getPrerelease } from './state.js';

const YAML_URL = 'https://cdn.jsdelivr.net/npm/js-yaml@4.1.1/dist/js-yaml.min.js';
const YAML_SRI = 'sha384-ZeqCzuWczURac3RacSufGD7oSbzeaX7xxnnOr3PTcYTLx4Av0qBj0kBq7AeCtHLA';
const CHUNK = 15; // versions shown at once (aws has 410)
const RELEASE_LABELS = { ga: 'GA', beta: 'Beta', experimental: 'Experimental' };

let yamlPromise = null;
function loadYaml() {
    if (window.jsyaml) return Promise.resolve(window.jsyaml);
    if (!yamlPromise) {
        yamlPromise = new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = YAML_URL;
            script.integrity = YAML_SRI;
            script.crossOrigin = 'anonymous';
            script.onload = () => resolve(window.jsyaml);
            script.onerror = () => { yamlPromise = null; reject(new Error('js-yaml could not be loaded')); };
            document.head.append(script);
        });
    }
    return yamlPromise;
}

// Semantic-ish comparison: 1.10.0 > 1.9.0, and 1.0.0 > 1.0.0-beta1
function parseVersion(version) {
    const [core, pre = ''] = String(version).split('-');
    return { nums: core.split('.').map(n => parseInt(n, 10) || 0), pre };
}
export function compareVersions(a, b) {
    const pa = parseVersion(a);
    const pb = parseVersion(b);
    for (let i = 0; i < Math.max(pa.nums.length, pb.nums.length); i++) {
        const diff = (pa.nums[i] || 0) - (pb.nums[i] || 0);
        if (diff !== 0) return diff;
    }
    if (!pa.pre && pb.pre) return 1;
    if (pa.pre && !pb.pre) return -1;
    return pa.pre.localeCompare(pb.pre, undefined, { numeric: true });
}

async function fetchPublished(name) {
    try {
        const response = await fetch(buildSearchUrl({ pkg: name, all: true, prerelease: getPrerelease() }));
        if (!response.ok) return null;
        return parseApiResponse(await response.json()).filter(p => p.name === name);
    } catch (e) {
        return null;
    }
}

async function fetchChangelog(name, version) {
    try {
        const response = await fetch(`${EPR_URL}/package/${encodeURIComponent(name)}/${encodeURIComponent(version)}/changelog.yml`);
        if (!response.ok) return null;
        const parsed = (await loadYaml()).load(await response.text());
        return Array.isArray(parsed) ? parsed : null;
    } catch (e) {
        return null;
    }
}

function changeItem(change) {
    const type = String(change.type || 'change');
    const item = el('li', { class: 'change' },
        el('span', { class: `change-type change-${type.replace(/[^a-z-]/gi, '')}`, text: type }),
        ' ', String(change.description || ''));
    const href = change.link ? safeHttpUrl(change.link) : null;
    if (href) {
        const pr = /\/pull\/(\d+)/.exec(href);
        item.append(' ', el('a', { href, target: '_blank', rel: 'noopener noreferrer', text: pr ? `#${pr[1]}` : 'link' }));
    }
    return item;
}

function versionRow(row, { isLatest, isCurrent }) {
    const summary = el('summary', {},
        el('span', { class: 'version-number', text: row.version }),
        isLatest ? el('span', { class: 'version-tag', text: 'Latest' }) : null,
        isCurrent && !isLatest ? el('span', { class: 'version-tag', text: 'Shown' }) : null,
        row.release ? el('span', { class: `version-tag version-release-${row.release}`, text: RELEASE_LABELS[row.release] || row.release }) : null,
        row.published ? null : el('span', { class: 'version-tag version-unpublished', text: 'Not published here' }));

    const meta = [];
    if (row.kibana) meta.push(el('span', {}, 'Requires Kibana ', el('strong', { text: row.kibana })));
    if (row.download) meta.push(el('a', { href: `${EPR_URL}${row.download}`, download: '', text: 'Download zip' }));

    const body = el('div', { class: 'version-body' });
    if (meta.length) {
        const line = el('p', { class: 'version-meta' });
        meta.forEach((node, i) => { if (i) line.append(' · '); line.append(node); });
        body.append(line);
    }
    if (row.changes && row.changes.length) body.append(el('ul', { class: 'version-changes' }, row.changes.map(changeItem)));
    else body.append(el('p', { class: 'install-muted', text: 'No changelog entry for this version.' }));

    return el('details', { class: 'version', open: isLatest }, summary, body);
}

export async function renderVersions(panel, pkg) {
    panel.replaceChildren(el('p', { class: 'loading', text: 'Loading versions...' }));

    const published = await fetchPublished(pkg.name);
    const newest = published && published.length
        ? published.map(p => p.version).sort((a, b) => compareVersions(b, a))[0]
        : pkg.version;
    const changelog = await fetchChangelog(pkg.name, newest);

    if (!published && !changelog) {
        panel.replaceChildren(el('p', { class: 'error', text: 'The version history could not be loaded.' }));
        return;
    }

    const rows = new Map();
    (published || []).forEach(p => rows.set(p.version, {
        version: p.version, published: true, release: p.release,
        kibana: p.conditions && p.conditions.kibana && p.conditions.kibana.version, download: p.download, changes: []
    }));
    (changelog || []).forEach(entry => {
        const version = String(entry.version);
        if (!rows.has(version)) rows.set(version, { version, published: false, changes: [] });
        rows.get(version).changes = Array.isArray(entry.changes) ? entry.changes : [];
    });
    const ordered = [...rows.values()].sort((a, b) => compareVersions(b.version, a.version));

    const notes = [];
    if (!changelog) notes.push('The changelog could not be loaded, only the published versions are listed.');
    if (!published) notes.push('The list of published versions could not be loaded, only the changelog is shown.');
    const hasUnpublished = ordered.some(r => !r.published);

    const list = el('div', { class: 'versions-list' });
    const more = el('button', { type: 'button', class: 'versions-more' });
    let shown = 0;
    const showMore = () => {
        ordered.slice(shown, shown + CHUNK).forEach(row => {
            list.append(versionRow(row, { isLatest: row.version === newest, isCurrent: row.version === pkg.version }));
        });
        shown = Math.min(ordered.length, shown + CHUNK);
        more.hidden = shown >= ordered.length;
        more.textContent = `Show more (${ordered.length - shown} left)`;
    };
    more.addEventListener('click', showMore);
    showMore();

    panel.replaceChildren(
        el('p', { class: 'versions-summary' },
            `${ordered.length} version${ordered.length === 1 ? '' : 's'}`,
            published ? `, ${published.length} published in this registry` : '',
            getPrerelease() ? ', pre-releases included' : '', '.'),
        ...notes.map(text => el('p', { class: 'install-muted', text })),
        hasUnpublished ? el('p', { class: 'install-muted', text: 'A version marked "Not published here" is in the changelog but is not available from this registry.' }) : null,
        list, more);
}
