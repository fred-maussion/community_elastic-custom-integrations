// Browse page: a faceted catalogue.
// - Facets: owner, type, release, subscription, category. OR inside a facet, AND between facets.
//   Each value shows how many packages it would give (computed with the other facets applied).
// - The Kibana version is NOT a facet here: it is the selector of the header, shared by every page.
// - Order: community packages first, then by title.
// - State (text, facets, page) lives in the URL, so a view can be shared and reloaded.
import { createIntegrationCard, ownerOf } from './cards.js';
import { parseApiResponse, buildSearchUrl, matchesText } from './registry.js';
import { getKibanaVersion, getPrerelease, describeVersion } from './state.js';

const PAGE_SIZE = 50;
const TOP_CATEGORIES = 8; // categories shown before "Show all"

// A package with no subscription condition counts as Basic (decision 2026-12-02)
const subscriptionOf = pkg => {
    const value = pkg.conditions && pkg.conditions.elastic && pkg.conditions.elastic.subscription;
    return value || 'basic';
};

const FACETS = [
    { key: 'owner', param: 'owner', label: 'Built by',
      values: p => [ownerOf(p)],   // no owner type = Elastic
      labels: { community: 'Community', elastic: 'Elastic', partner: 'Partner' },
      order: ['community', 'elastic', 'partner'] },
    { key: 'type', param: 'type', label: 'Type',
      values: p => [p.type || 'integration'],
      labels: { integration: 'Integration', content: 'Content', input: 'Input' },
      order: ['integration', 'content', 'input'] },
    { key: 'release', param: 'release', label: 'Release',
      values: p => [p.release || 'ga'],
      labels: { ga: 'GA', beta: 'Beta', experimental: 'Experimental' },
      order: ['ga', 'beta', 'experimental'] },
    { key: 'subscription', param: 'sub', label: 'Subscription',
      values: p => [subscriptionOf(p)],
      labels: { basic: 'Basic', gold: 'Gold', platinum: 'Platinum', enterprise: 'Enterprise' },
      order: ['basic', 'gold', 'platinum', 'enterprise'] },
    { key: 'category', param: 'category', label: 'Categories',
      values: p => p.categories || [], labels: {}, order: null, collapsible: true }
];

const TITLES = { content: 'Dashboard & Content', integration: 'Integrations', input: 'Inputs' };

// ---------- URL state ----------
function readUrl() {
    const q = new URLSearchParams(window.location.search);
    const selected = {};
    FACETS.forEach(f => {
        // "all" came from the old radio buttons, it means "no filter"
        selected[f.key] = new Set((q.get(f.param) || '').split(',').map(s => s.trim()).filter(v => v && v !== 'all'));
    });
    return { text: q.get('q') || '', selected, page: Math.max(1, parseInt(q.get('page') || '1', 10) || 1) };
}

function writeUrl(state) {
    const parts = [];
    if (state.text) parts.push(`q=${encodeURIComponent(state.text)}`);
    FACETS.forEach(f => {
        const values = [...state.selected[f.key]];
        if (values.length) parts.push(`${f.param}=${values.map(encodeURIComponent).join(',')}`);
    });
    if (state.page > 1) parts.push(`page=${state.page}`);
    history.replaceState(null, '', window.location.pathname + (parts.length ? `?${parts.join('&')}` : ''));
}

const hasActiveFilter = state => state.text !== '' || FACETS.some(f => state.selected[f.key].size > 0);

// ---------- matching and counting ----------
function matches(pkg, state, skipKey) {
    if (!matchesText(pkg, state.text)) return false;
    return FACETS.every(f => {
        if (f.key === skipKey) return true;
        const selected = state.selected[f.key];
        return selected.size === 0 || f.values(pkg).some(v => selected.has(v));
    });
}

const rank = pkg => (pkg.owner && pkg.owner.type === 'community' ? 0 : 1);
const byCommunityThenTitle = (a, b) =>
    rank(a) - rank(b) || (a.title || a.name).localeCompare(b.title || b.name);

// Every value of a facet present in the data, in display order
function universe(facet, packages) {
    const counts = new Map();
    packages.forEach(p => facet.values(p).forEach(v => counts.set(v, (counts.get(v) || 0) + 1)));
    const values = [...counts.keys()];
    if (facet.order) {
        const known = facet.order.filter(v => counts.has(v));
        const others = values.filter(v => !facet.order.includes(v)).sort();
        return [...known, ...others];
    }
    return values.sort((a, b) => counts.get(b) - counts.get(a) || a.localeCompare(b));
}

export async function loadBrowsePage() {
    const grid = document.getElementById('browse-grid');
    const title = document.getElementById('browse-title');
    const countLine = document.getElementById('browse-count');
    const textFilter = document.getElementById('text-filter');
    const facetsBox = document.getElementById('facets');
    const clearBtn = document.getElementById('clear-filters');
    const pagination = document.getElementById('pagination-controls');

    let allPackages = [];
    let facetUi = {};          // facet key -> { items: Map(value -> { label, countEl }), box }
    const state = readUrl();
    textFilter.value = state.text;

    // ---------- data ----------
    const fetchPackages = async () => {
        const response = await fetch(buildSearchUrl({ kibanaVersion: getKibanaVersion(), prerelease: getPrerelease() }));
        if (!response.ok) throw new Error(`Failed to fetch package list: ${response.status}`);
        allPackages = parseApiResponse(await response.json());
    };

    // Drops selected values the data does not have (a stale link, or another Kibana version)
    const pruneSelections = () => {
        FACETS.forEach(f => {
            const present = new Set(universe(f, allPackages));
            [...state.selected[f.key]].forEach(v => { if (!present.has(v)) state.selected[f.key].delete(v); });
        });
    };

    // ---------- facets: built once per data load, updated in place afterwards (keeps keyboard focus) ----------
    const buildFacets = () => {
        facetsBox.replaceChildren();
        facetUi = {};
        FACETS.forEach(facet => {
            const values = universe(facet, allPackages);
            const fieldset = document.createElement('fieldset');
            fieldset.className = 'facet';
            const legend = document.createElement('legend');
            legend.textContent = facet.label;
            fieldset.append(legend);

            const list = document.createElement('div');
            list.className = 'facet-list';
            const items = new Map();
            values.forEach((value, index) => {
                const label = document.createElement('label');
                label.className = 'facet-item';
                if (facet.collapsible && index >= TOP_CATEGORIES) label.classList.add('is-extra');
                const input = document.createElement('input');
                input.type = 'checkbox';
                input.value = value;
                input.dataset.facet = facet.key;
                const name = document.createElement('span');
                name.className = 'facet-name';
                name.textContent = facet.labels[value] || value;
                const count = document.createElement('span');
                count.className = 'facet-count';
                label.append(input, name, count);
                list.append(label);
                items.set(value, { label, input, count });
            });
            fieldset.append(list);

            if (facet.collapsible && values.length > TOP_CATEGORIES) {
                list.classList.add('facet-collapsed');
                const more = document.createElement('button');
                more.type = 'button';
                more.className = 'facet-more';
                const collapsedText = `Show all ${values.length} categories`;
                more.textContent = collapsedText;
                more.setAttribute('aria-expanded', 'false');
                more.addEventListener('click', () => {
                    const collapsed = list.classList.toggle('facet-collapsed');
                    more.textContent = collapsed ? collapsedText : 'Show fewer';
                    more.setAttribute('aria-expanded', String(!collapsed));
                });
                fieldset.append(more);
            }
            facetsBox.append(fieldset);
            facetUi[facet.key] = items;
        });
    };

    const updateFacets = () => {
        FACETS.forEach(facet => {
            const matching = allPackages.filter(p => matches(p, state, facet.key));
            const counts = new Map();
            matching.forEach(p => facet.values(p).forEach(v => counts.set(v, (counts.get(v) || 0) + 1)));
            facetUi[facet.key].forEach((ui, value) => {
                const checked = state.selected[facet.key].has(value);
                const n = counts.get(value) || 0;
                ui.input.checked = checked;
                ui.count.textContent = String(n);
                ui.label.classList.toggle('is-active', checked);
                ui.label.classList.toggle('is-zero', n === 0 && !checked);
            });
        });
    };

    // ---------- pagination ----------
    const renderPagination = totalItems => {
        const totalPages = Math.ceil(totalItems / PAGE_SIZE);
        pagination.innerHTML = '';
        if (totalPages <= 1) return;

        const createButton = (page, text, isDisabled = false, isActive = false) => {
            const btn = document.createElement('button');
            btn.className = 'pagination-btn';
            btn.textContent = text || page;
            if (isDisabled) btn.disabled = true;
            if (isActive) btn.classList.add('active');
            btn.addEventListener('click', () => {
                state.page = page;
                render();
                title.scrollIntoView({ behavior: 'smooth' });
            });
            return btn;
        };
        const ellipsis = () => {
            const span = document.createElement('span');
            span.className = 'pagination-ellipsis';
            span.textContent = '...';
            return span;
        };

        pagination.appendChild(createButton(state.page - 1, '< Prev', state.page === 1));
        let ellipsisStart = false;
        let ellipsisEnd = false;
        for (let i = 1; i <= totalPages; i++) {
            if (i === 1 || i === totalPages || (i >= state.page - 2 && i <= state.page + 2)) {
                pagination.appendChild(createButton(i, null, false, i === state.page));
            } else if (i < state.page - 2 && !ellipsisStart) {
                pagination.appendChild(ellipsis());
                ellipsisStart = true;
            } else if (i > state.page + 2 && !ellipsisEnd) {
                pagination.appendChild(ellipsis());
                ellipsisEnd = true;
            }
        }
        pagination.appendChild(createButton(state.page + 1, 'Next >', state.page === totalPages));
    };

    // ---------- render ----------
    const render = () => {
        const kibanaVersion = getKibanaVersion();
        const prerelease = getPrerelease();

        const types = state.selected.type;
        const titleText = types.size === 1 ? (TITLES[[...types][0]] || 'All Integrations') : 'All Integrations';
        title.textContent = `${titleText} (${describeVersion(kibanaVersion)}${prerelease ? ', Pre-releases' : ''})`;

        const matching = allPackages.filter(p => matches(p, state)).sort(byCommunityThenTitle);
        const totalPages = Math.max(1, Math.ceil(matching.length / PAGE_SIZE));
        state.page = Math.min(state.page, totalPages);
        const start = (state.page - 1) * PAGE_SIZE;
        const pageItems = matching.slice(start, start + PAGE_SIZE);

        updateFacets();
        clearBtn.hidden = !hasActiveFilter(state);

        if (matching.length === 0) {
            countLine.textContent = 'No package matches your filters.';
            grid.innerHTML = '<p>No integrations match your filters.</p>';
        } else {
            countLine.textContent = matching.length === 1
                ? 'Showing 1 package'
                : `Showing ${start + 1}-${start + pageItems.length} of ${matching.length} packages`;
            grid.innerHTML = pageItems.map(pkg => createIntegrationCard(pkg, kibanaVersion)).join('');
        }
        renderPagination(matching.length);
        writeUrl(state);
    };

    // ---------- events ----------
    facetsBox.addEventListener('change', e => {
        const input = e.target;
        if (!input.dataset || !input.dataset.facet) return;
        const selected = state.selected[input.dataset.facet];
        if (input.checked) selected.add(input.value);
        else selected.delete(input.value);
        state.page = 1;
        render();
    });
    textFilter.addEventListener('input', e => {
        state.text = e.target.value.trim();
        state.page = 1;
        render();
    });
    clearBtn.addEventListener('click', () => {
        state.text = '';
        textFilter.value = '';
        FACETS.forEach(f => state.selected[f.key].clear());
        state.page = 1;
        render();
    });

    try {
        await fetchPackages();
        pruneSelections();
        buildFacets();
        render();
    } catch (error) {
        grid.innerHTML = '<p class="error">Could not load integrations.</p>';
        console.error('Error loading browse page:', error);
        return;
    }

    // The Kibana version or the pre-release toggle of the header changed: refetch, keep the selections that still exist
    document.addEventListener('filters:changed', async () => {
        try {
            grid.innerHTML = '<p class="loading">Loading integrations...</p>';
            await fetchPackages();
            pruneSelections();
            state.page = 1;
            buildFacets();
            render();
        } catch (error) {
            grid.innerHTML = '<p class="error">Could not load integrations.</p>';
            console.error('Error reloading browse page:', error);
        }
    });
}
