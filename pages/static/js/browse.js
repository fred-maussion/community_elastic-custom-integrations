// Browse page: a faceted catalogue.
// - Categories like Kibana: the parent categories on the left (single choice, "All categories" first), the children of the selected
//   parent as chips above the results. Official titles and parents come from the registry (categories.js), nothing is listed by hand.
// - Other facets: owner, type, release, subscription. OR inside a facet, AND between facets. Every value shows how many packages it
//   would give with the other filters applied.
// - The Kibana version is NOT a facet here: it is the selector of the header, shared by every page.
// - Order: community packages first, then by title.
// - State (text, facets, category, sub-categories, page) lives in the URL, so a view can be shared and reloaded.
import { createIntegrationCard, ownerOf } from './cards.js';
import { parseApiResponse, buildSearchUrl, matchesText } from './registry.js';
import { getKibanaVersion, getPrerelease, describeVersion } from './state.js';
import { loadCategoryTree } from './categories.js';

const PAGE_SIZE = 50;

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
      order: ['basic', 'gold', 'platinum', 'enterprise'] }
];

const TITLES = { content: 'Dashboard & Content', integration: 'Integrations', input: 'Inputs' };

// ---------- URL state ----------
// ?category=<top-level category id>&subcategory=<child id>,<child id>   (an old link with a child id in `category` still works)
function readUrl() {
    const q = new URLSearchParams(window.location.search);
    const selected = {};
    FACETS.forEach(f => {
        // "all" came from the old radio buttons, it means "no filter"
        selected[f.key] = new Set((q.get(f.param) || '').split(',').map(s => s.trim()).filter(v => v && v !== 'all'));
    });
    const split = name => (q.get(name) || '').split(',').map(s => s.trim()).filter(Boolean);
    return {
        text: q.get('q') || '',
        selected,
        category: split('category')[0] || '',
        subs: new Set(split('subcategory')),
        page: Math.max(1, parseInt(q.get('page') || '1', 10) || 1)
    };
}

function writeUrl(state) {
    const parts = [];
    if (state.text) parts.push(`q=${encodeURIComponent(state.text)}`);
    FACETS.forEach(f => {
        const values = [...state.selected[f.key]];
        if (values.length) parts.push(`${f.param}=${values.map(encodeURIComponent).join(',')}`);
    });
    if (state.category) parts.push(`category=${encodeURIComponent(state.category)}`);
    if (state.subs.size) parts.push(`subcategory=${[...state.subs].map(encodeURIComponent).join(',')}`);
    if (state.page > 1) parts.push(`page=${state.page}`);
    history.replaceState(null, '', window.location.pathname + (parts.length ? `?${parts.join('&')}` : ''));
}

const hasActiveFilter = state =>
    state.text !== '' || state.category !== '' || FACETS.some(f => state.selected[f.key].size > 0);

const rank = pkg => (pkg.owner && pkg.owner.type === 'community' ? 0 : 1);
const byCommunityThenTitle = (a, b) =>
    rank(a) - rank(b) || (a.title || a.name).localeCompare(b.title || b.name);

// Every value of a facet present in the data, in display order
function universe(facet, packages) {
    const counts = new Map();
    packages.forEach(p => facet.values(p).forEach(v => counts.set(v, (counts.get(v) || 0) + 1)));
    const values = [...counts.keys()];
    const known = facet.order.filter(v => counts.has(v));
    const others = values.filter(v => !facet.order.includes(v)).sort();
    return [...known, ...others];
}

export async function loadBrowsePage() {
    const grid = document.getElementById('browse-grid');
    const title = document.getElementById('browse-title');
    const countLine = document.getElementById('browse-count');
    const chipsBox = document.getElementById('subcategories');
    const textFilter = document.getElementById('text-filter');
    const facetsBox = document.getElementById('facets');
    const clearBtn = document.getElementById('clear-filters');
    const pagination = document.getElementById('pagination-controls');

    let allPackages = [];
    let tree = { byId: new Map(), top: [], children: new Map(), titleOf: id => id, parentOf: () => '' };
    let ui = { facets: {}, categories: null };   // elements updated in place (keeps keyboard focus)
    const state = readUrl();
    textFilter.value = state.text;

    // ---------- data ----------
    const fetchPackages = async () => {
        const response = await fetch(buildSearchUrl({ kibanaVersion: getKibanaVersion(), prerelease: getPrerelease() }));
        if (!response.ok) throw new Error(`Failed to fetch package list: ${response.status}`);
        allPackages = parseApiResponse(await response.json());
    };

    // A package is in a top-level category if it carries that category or one of its children
    const inTop = (pkg, top) => {
        const own = pkg.categories || [];
        if (own.includes(top)) return true;
        return (tree.children.get(top) || []).some(child => own.includes(child));
    };

    // Drops selected values the data or the tree does not have (a stale link, or another Kibana version)
    const pruneSelections = () => {
        FACETS.forEach(f => {
            const present = new Set(universe(f, allPackages));
            [...state.selected[f.key]].forEach(v => { if (!present.has(v)) state.selected[f.key].delete(v); });
        });
        // An old link may carry a child id as the category: the parent becomes the category, the child a sub-category
        const parent = state.category && tree.parentOf(state.category);
        if (parent) { state.subs.add(state.category); state.category = parent; }
        // Sub-categories without a category: their parent becomes the category
        if (!state.category && state.subs.size) state.category = tree.parentOf([...state.subs][0]);
        if (state.category && !tree.byId.has(state.category)) state.category = '';
        const children = new Set(tree.children.get(state.category) || []);
        [...state.subs].forEach(id => { if (!children.has(id)) state.subs.delete(id); });
    };

    // ---------- matching ----------
    // `skip` leaves one filter out, to count what choosing a value of it would give:
    //   a facet key, 'category' (the category and its sub-categories), or 'sub' (the sub-categories only)
    const matches = (pkg, skip) => {
        if (!matchesText(pkg, state.text)) return false;
        for (const f of FACETS) {
            if (f.key === skip) continue;
            const selected = state.selected[f.key];
            if (selected.size && !f.values(pkg).some(v => selected.has(v))) return false;
        }
        if (skip === 'category') return true;
        if (state.category && !inTop(pkg, state.category)) return false;
        if (skip !== 'sub' && state.subs.size && !(pkg.categories || []).some(c => state.subs.has(c))) return false;
        return true;
    };

    // ---------- sidebar ----------
    const facetItem = (inputType, name, value, text) => {
        const label = document.createElement('label');
        label.className = 'facet-item';
        const input = document.createElement('input');
        input.type = inputType;
        input.value = value;
        if (name) input.name = name;
        const nameEl = document.createElement('span');
        nameEl.className = 'facet-name';
        nameEl.textContent = text;
        const count = document.createElement('span');
        count.className = 'facet-count';
        label.append(input, nameEl, count);
        return { label, input, count };
    };

    const buildFacets = () => {
        facetsBox.replaceChildren();
        ui = { facets: {}, categories: null };

        // Categories: "All categories", then the parents A-Z. Shown last in the sidebar, after the other facets.
        const catSet = document.createElement('fieldset');
        catSet.className = 'facet';
        const catLegend = document.createElement('legend');
        catLegend.textContent = 'Categories';
        const catList = document.createElement('div');
        catList.className = 'facet-list';
        const all = facetItem('radio', 'category', '', 'All categories');
        all.input.dataset.category = '';
        catList.append(all.label);
        const items = new Map();
        tree.top.forEach(id => {
            const item = facetItem('radio', 'category', id, tree.titleOf(id));
            item.input.dataset.category = id;
            catList.append(item.label);
            items.set(id, item);
        });
        catSet.append(catLegend, catList);
        ui.categories = { all, items };

        FACETS.forEach(facet => {
            const fieldset = document.createElement('fieldset');
            fieldset.className = 'facet';
            const legend = document.createElement('legend');
            legend.textContent = facet.label;
            const list = document.createElement('div');
            list.className = 'facet-list';
            const entries = new Map();
            universe(facet, allPackages).forEach(value => {
                const item = facetItem('checkbox', '', value, facet.labels[value] || value);
                item.input.dataset.facet = facet.key;
                list.append(item.label);
                entries.set(value, item);
            });
            fieldset.append(legend, list);
            facetsBox.append(fieldset);
            ui.facets[facet.key] = entries;
        });
        facetsBox.append(catSet);   // last, after Subscription
    };

    const updateFacets = () => {
        // categories: counts with every filter except the category itself
        const base = allPackages.filter(p => matches(p, 'category'));
        ui.categories.all.count.textContent = String(base.length);
        ui.categories.all.input.checked = state.category === '';
        ui.categories.all.label.classList.toggle('is-active', state.category === '');
        ui.categories.items.forEach((item, id) => {
            const n = base.filter(p => inTop(p, id)).length;
            const checked = state.category === id;
            item.count.textContent = String(n);
            item.input.checked = checked;
            item.label.classList.toggle('is-active', checked);
            item.label.classList.toggle('is-zero', n === 0 && !checked);
        });
        FACETS.forEach(facet => {
            const counts = new Map();
            allPackages.filter(p => matches(p, facet.key)).forEach(p =>
                facet.values(p).forEach(v => counts.set(v, (counts.get(v) || 0) + 1)));
            ui.facets[facet.key].forEach((item, value) => {
                const checked = state.selected[facet.key].has(value);
                const n = counts.get(value) || 0;
                item.input.checked = checked;
                item.count.textContent = String(n);
                item.label.classList.toggle('is-active', checked);
                item.label.classList.toggle('is-zero', n === 0 && !checked);
            });
        });
    };

    // ---------- sub-category chips ----------
    const updateChips = () => {
        const children = tree.children.get(state.category) || [];
        chipsBox.hidden = !state.category || children.length === 0;
        if (chipsBox.hidden) { chipsBox.replaceChildren(); return; }

        const focusedId = document.activeElement && chipsBox.contains(document.activeElement) ? document.activeElement.dataset.id : null;
        const pool = allPackages.filter(p => matches(p, 'sub'));
        const label = document.createElement('span');
        label.className = 'subcat-label';
        label.textContent = `In ${tree.titleOf(state.category)}:`;
        chipsBox.replaceChildren(label);
        children.forEach(id => {
            const n = pool.filter(p => (p.categories || []).includes(id)).length;
            const selected = state.subs.has(id);
            if (n === 0 && !selected) return;
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'subcat-chip';
            chip.dataset.id = id;
            chip.setAttribute('aria-pressed', String(selected));
            const name = document.createElement('span');
            name.textContent = tree.titleOf(id);
            const count = document.createElement('span');
            count.className = 'subcat-count';
            count.textContent = String(n);
            chip.append(name, count);
            chipsBox.append(chip);
        });
        if (focusedId) {
            const again = chipsBox.querySelector(`[data-id="${CSS.escape(focusedId)}"]`);
            if (again) again.focus();
        }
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
        let titleText = types.size === 1 ? (TITLES[[...types][0]] || 'All Integrations') : 'All Integrations';
        if (state.category) titleText = tree.titleOf(state.category);
        title.textContent = `${titleText} (${describeVersion(kibanaVersion)}${prerelease ? ', Pre-releases' : ''})`;

        const matching = allPackages.filter(p => matches(p)).sort(byCommunityThenTitle);
        const totalPages = Math.max(1, Math.ceil(matching.length / PAGE_SIZE));
        state.page = Math.min(state.page, totalPages);
        const start = (state.page - 1) * PAGE_SIZE;
        const pageItems = matching.slice(start, start + PAGE_SIZE);

        updateFacets();
        updateChips();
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
        if (!input.dataset) return;
        if (input.dataset.facet) {
            const selected = state.selected[input.dataset.facet];
            if (input.checked) selected.add(input.value);
            else selected.delete(input.value);
        } else if (input.name === 'category') {
            state.category = input.value;
            state.subs.clear();
        } else {
            return;
        }
        state.page = 1;
        render();
    });
    chipsBox.addEventListener('click', e => {
        const chip = e.target.closest('.subcat-chip');
        if (!chip) return;
        const id = chip.dataset.id;
        if (state.subs.has(id)) state.subs.delete(id);
        else state.subs.add(id);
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
        state.category = '';
        state.subs.clear();
        FACETS.forEach(f => state.selected[f.key].clear());
        state.page = 1;
        render();
    });

    try {
        await fetchPackages();
        tree = await loadCategoryTree(allPackages);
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
            tree = await loadCategoryTree(allPackages);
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
