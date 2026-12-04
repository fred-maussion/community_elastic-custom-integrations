// Category tree of the registry: official titles and parents, from GET /categories.
// Same tree as Kibana: parents on the left (Security, Observability, Cloud, ...), their children as chips above the list.
// Nothing is maintained by hand. If /categories cannot be loaded, every category found on the packages becomes a top-level
// category with a readable name (underscores to spaces), so the page still works.

// Categories left out of the site (owner's decisions 2026-12-02), with their children. They have 1 to 5 packages each.
// The only manual rule of the category code: add an id here to hide a category.
const HIDDEN_CATEGORIES = new Set([
    'enterprise_search', 'config_management', 'crm', 'ticketing', 'infrastructure',
    'aws', 'azure', 'google_cloud', 'custom'   // the cloud providers and Custom (with its child Custom Logs) are left out too
]);

const humanize = id => {
    const text = String(id).replace(/_/g, ' ');
    return text.charAt(0).toUpperCase() + text.slice(1);
};

let listPromise = null;
function fetchCategoryList() {
    if (!listPromise) {
        listPromise = fetch(`${EPR_URL}/categories`)
            .then(response => (response.ok ? response.json() : []))
            .then(list => (Array.isArray(list) ? list : []))
            .catch(() => []);
    }
    return listPromise;
}

/**
 * @param {{categories?: string[]}[]} packages  used to cover category ids the registry list does not know
 */
export async function loadCategoryTree(packages) {
    const list = await fetchCategoryList();
    const byId = new Map();
    list.forEach(category => {
        if (category && category.id) {
            byId.set(category.id, { id: category.id, title: category.title || humanize(category.id), parent: category.parent_id || '' });
        }
    });
    // Hidden categories and the children of a hidden parent: removed, and never re-created from the packages below
    const hidden = new Set();
    byId.forEach(category => {
        if (HIDDEN_CATEGORIES.has(category.id) || HIDDEN_CATEGORIES.has(category.parent)) hidden.add(category.id);
    });
    hidden.forEach(id => byId.delete(id));
    packages.forEach(pkg => (pkg.categories || []).forEach(id => {
        if (!byId.has(id) && !hidden.has(id)) byId.set(id, { id, title: humanize(id), parent: '' });
    }));
    // A parent the list does not contain: the child is shown as a top-level category
    byId.forEach(category => { if (category.parent && !byId.has(category.parent)) category.parent = ''; });

    const byTitle = (a, b) => byId.get(a).title.localeCompare(byId.get(b).title);
    const children = new Map();
    byId.forEach(category => {
        if (!category.parent) return;
        if (!children.has(category.parent)) children.set(category.parent, []);
        children.get(category.parent).push(category.id);
    });
    children.forEach(ids => ids.sort(byTitle));
    const top = [...byId.values()].filter(category => !category.parent).map(category => category.id).sort(byTitle);

    return {
        byId, top, children,
        titleOf: id => (byId.has(id) ? byId.get(id).title : humanize(id)),
        parentOf: id => (byId.has(id) ? byId.get(id).parent : '')
    };
}
