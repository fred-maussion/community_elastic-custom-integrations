// Category tree of the registry: official titles and parents, from GET /categories.
// Same tree as Kibana: parents on the left (Security, Observability, Cloud, ...), their children as chips above the list.
// Nothing is maintained by hand. If /categories cannot be loaded, every category found on the packages becomes a top-level
// category with a readable name (underscores to spaces), so the page still works.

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
    packages.forEach(pkg => (pkg.categories || []).forEach(id => {
        if (!byId.has(id)) byId.set(id, { id, title: humanize(id), parent: '' });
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
