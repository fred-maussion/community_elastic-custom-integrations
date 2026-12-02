// Integration detail page: left sidebar (identity, download), centre with three tabs
// (Details = README and data streams, Installation, Version history), right sidebar (screenshots).
import { getAbsoluteIconUrl, ownerBadge } from './cards.js';
import { parseApiResponse, buildSearchUrl } from './registry.js';
import { collapseReadmeSections, renderReadme } from './readme.js';
import { openLightbox, enableReadmeZoom } from './lightbox.js';
import { el, escapeHtml } from './dom.js';
import { createTabs } from './tabs.js';
import { renderInstall } from './install.js';
import { renderVersions } from './versions.js';
import { loadCategoryTree } from './categories.js';
// `marked` is a global provided by the pinned CDN script in baseof.html.

const TABS = [
    { id: 'details', label: 'Details' },
    { id: 'install', label: 'Installation' },
    { id: 'versions', label: 'Version history' }
];

async function searchPackages(options) {
    const response = await fetch(buildSearchUrl(options));
    if (!response.ok) throw new Error(`The registry answered ${response.status}.`);
    return parseApiResponse(await response.json());
}

// The folder of a data stream in the package. The registry gives it as `path` (for example
// "credential" for the dataset "ovh_okms.credential", or "process_summary" for "system.process.summary").
function dataStreamFolder(ds) {
    if (ds.path) return ds.path;
    return ds.dataset.includes('.') ? ds.dataset.split('.').slice(1).join('.') : ds.dataset;
}

// The categories of the package, with their official names, each one a link to the catalogue filtered on it.
// Parents first, then children. A category the site hides, or that is unknown, is left out.
async function showCategories(box, pkg) {
    const tree = await loadCategoryTree([pkg]);
    const ids = (pkg.categories || []).filter(id => tree.byId.has(id));
    if (!box || ids.length === 0) return;
    ids.sort((a, b) => (tree.parentOf(a) ? 1 : 0) - (tree.parentOf(b) ? 1 : 0) || tree.titleOf(a).localeCompare(tree.titleOf(b)));
    box.replaceChildren(
        el('p', { class: 'detail-categories-label', text: 'Categories' }),
        el('div', { class: 'detail-categories-list' }, ids.map(id => el('a', {
            class: 'detail-category',
            href: `${SITE_BASE_URL}browse/?category=${encodeURIComponent(id)}`,
            text: tree.titleOf(id)
        }))));
    box.hidden = false;
}

/**
 * 3. DETAIL PAGE: Fetches info for one integration
 */
export async function loadIntegrationDetails() {
    const detailContainer = document.getElementById('integration-detail');
    const urlParams = new URLSearchParams(window.location.search);
    const pkgName = urlParams.get('pkg');
    const kibanaVersion = urlParams.get('kibana_version');
    const prerelease = urlParams.get('prerelease') === 'true';

    if (!pkgName) {
        detailContainer.innerHTML = '<p class="error">No integration specified.</p>';
        return;
    }

    try {
        // Step 1: Find the version to show: the newest one that matches the Kibana version, if one is selected.
        let packages = await searchPackages({ pkg: pkgName, kibanaVersion, prerelease });
        let incompatible = null;
        if (packages.length === 0 && kibanaVersion) {
            // Nothing is compatible with that Kibana: show the newest version anyway, with a notice, instead of an error page
            const anyVersion = await searchPackages({ pkg: pkgName, prerelease });
            if (anyVersion.length > 0) {
                packages = anyVersion;
                incompatible = { kibanaVersion, version: anyVersion[0].version,
                    requires: anyVersion[0].conditions && anyVersion[0].conditions.kibana && anyVersion[0].conditions.kibana.version };
            }
        }
        if (packages.length === 0) throw new Error(`No version of '${pkgName}' found.`);

        const basePkg = packages[0];
        const correctVersion = basePkg.version;

        // Step 2: Fetch the full, detailed package info using the correct version.
        let pkg;
        const detailedResponse = await fetch(`${EPR_URL}/package/${encodeURIComponent(pkgName)}/${correctVersion}/`)
            .catch(() => null);

        if (detailedResponse && detailedResponse.ok) {
            pkg = await detailedResponse.json();
        } else {
            console.warn(`Could not load detailed info for ${pkgName} v${correctVersion}. Using summary data.`);
            pkg = basePkg;
        }

        // --- Build UI ---
        const leftSidebarHTML = `
            <aside class="detail-left-sidebar">
                <img src="${escapeHtml(getAbsoluteIconUrl(pkg.icons))}" alt="${escapeHtml(pkg.name)} logo" class="detail-icon" onerror="this.style.display='none'">
                <h1>${escapeHtml(pkg.title || pkg.name)}</h1>
                <p class="version-display">v${escapeHtml(pkg.version)}${ownerBadge(pkg)}</p>
                <p>${escapeHtml(pkg.description)}</p>
                <div id="detail-categories" class="detail-categories" hidden></div>
                <a href="${escapeHtml(`${EPR_URL}/epr/${pkg.name}/${pkg.name}-${pkg.version}.zip`)}" class="btn-download" download>Download</a>
            </aside>
        `;

        const rightSidebarHTML = `
            <aside class="detail-right-sidebar">
                <div id="screenshots-section"></div>
            </aside>
        `;

        const panelDetails = el('div', { id: 'panel-details', class: 'detail-panel', role: 'tabpanel', 'aria-labelledby': 'tab-details' },
            el('div', { id: 'readme-content', class: 'readme-container' }, el('p', { class: 'loading', text: 'Loading README...' })),
            el('div', { id: 'datastreams-section', class: 'data-streams-list' }));
        const panelInstall = el('div', { id: 'panel-install', class: 'detail-panel', role: 'tabpanel', 'aria-labelledby': 'tab-install', hidden: true });
        const panelVersions = el('div', { id: 'panel-versions', class: 'detail-panel', role: 'tabpanel', 'aria-labelledby': 'tab-versions', hidden: true });

        const tabs = createTabs(TABS, {
            onShow: (id, firstTime) => { if (id === 'versions' && firstTime) renderVersions(panelVersions, pkg); }
        });

        const notice = incompatible
            ? el('div', { class: 'detail-notice', role: 'status' },
                `No version of this integration is compatible with Kibana ${incompatible.kibanaVersion}. `,
                `The newest one, ${incompatible.version}, is shown`,
                incompatible.requires ? ` (it requires Kibana ${incompatible.requires}). ` : '. ',
                'The other versions are in the ',
                el('button', { type: 'button', class: 'install-link', text: 'Version history', onclick: () => tabs.select('versions') }),
                '.')
            : null;

        const center = el('main', { class: 'detail-center-content' }, notice, tabs.element, panelDetails, panelInstall, panelVersions);

        detailContainer.innerHTML = leftSidebarHTML;
        detailContainer.append(center);
        detailContainer.insertAdjacentHTML('beforeend', rightSidebarHTML);

        showCategories(document.getElementById('detail-categories'), pkg);
        const install = renderInstall(panelInstall, pkg, { onOpenReadme: () => tabs.select('details', { focus: true }) });
        tabs.select(urlParams.get('tab') || 'details', { updateUrl: false });

        // --- Asynchronously Load and Render Content ---
        if (pkg.screenshots && pkg.screenshots.length > 0) {
            let screenshotIndex = 0;
            const shots = pkg.screenshots.map(ss => ({ src: `${EPR_URL}${ss.path}`, title: ss.title || '' }));

            // Static markup only: the registry strings (titles) are set with DOM methods below
            document.getElementById('screenshots-section').innerHTML = `
                <div class="screenshot-gallery">
                    <h3>Screenshots</h3>
                    <div class="screenshot-carousel">
                        <div class="screenshot-carousel-viewport">
                            <div class="screenshot-carousel-track" style="transform: translateX(0%);"></div>
                        </div>
                        <div class="screenshot-nav">
                            <button id="ss-prev" disabled>&lt; Prev</button>
                            <span id="ss-counter">1 / ${shots.length}</span>
                            <button id="ss-next">${shots.length > 1 ? 'Next &gt;' : ''}</button>
                        </div>
                    </div>
                </div>
            `;

            const track = document.querySelector('.screenshot-carousel-track');
            const prevBtn = document.getElementById('ss-prev');
            const nextBtn = document.getElementById('ss-next');
            const counter = document.getElementById('ss-counter');

            // Each screenshot opens in the lightbox (click, Enter or Space)
            const thumbs = shots.map((shot, i) => {
                const thumb = document.createElement('img');
                thumb.src = shot.src;
                thumb.alt = shot.title;
                thumb.className = 'zoomable';
                thumb.setAttribute('role', 'button');
                thumb.setAttribute('aria-label', shot.title ? `Enlarge screenshot: ${shot.title}` : `Enlarge screenshot ${i + 1}`);
                thumb.dataset.index = String(i);
                track.append(thumb);
                return thumb;
            });

            const updateScreenshotCarousel = () => {
                track.style.transform = `translateX(-${screenshotIndex * 100}%)`;
                prevBtn.disabled = screenshotIndex === 0;
                nextBtn.disabled = screenshotIndex === shots.length - 1;
                counter.textContent = `${screenshotIndex + 1} / ${shots.length}`;
                // Only the visible screenshot is reachable with the keyboard
                thumbs.forEach((thumb, i) => { thumb.tabIndex = i === screenshotIndex ? 0 : -1; });
            };

            const openScreenshot = thumb => openLightbox({
                items: shots,
                startIndex: Number(thumb.dataset.index),
                opener: thumb,
                // The carousel follows the image last viewed in the lightbox
                onClose: lastIndex => {
                    screenshotIndex = lastIndex;
                    updateScreenshotCarousel();
                    thumbs[lastIndex].focus({ preventScroll: true });
                }
            });
            track.addEventListener('click', e => {
                const thumb = e.target.closest('img.zoomable');
                if (thumb) openScreenshot(thumb);
            });
            track.addEventListener('keydown', e => {
                const thumb = e.target.closest && e.target.closest('img.zoomable');
                if (thumb && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openScreenshot(thumb); }
            });

            prevBtn.addEventListener('click', () => { if (screenshotIndex > 0) { screenshotIndex--; updateScreenshotCarousel(); }});
            nextBtn.addEventListener('click', () => { if (screenshotIndex < shots.length - 1) { screenshotIndex++; updateScreenshotCarousel(); }});
            updateScreenshotCarousel();
        }

        const readmePath = pkg.readme || `/package/${pkg.name}/${pkg.version}/docs/README.md`;
        fetch(`${EPR_URL}${readmePath}`)
            .then(res => res.ok ? res.text() : Promise.reject())
            .then(text => {
                const readme = document.getElementById('readme-content');
                if (renderReadme(readme, text)) {
                    collapseReadmeSections(readme);
                    enableReadmeZoom(readme);
                }
                install.setReadme(text);
            }).catch(() => document.getElementById('readme-content').innerHTML = '');

        if (pkg.data_streams && pkg.data_streams.length > 0) {
            const section = document.getElementById('datastreams-section');
            section.append(el('h3', { text: 'Data Streams' }));
            pkg.data_streams.forEach(ds => {
                const viewer = el('div', { class: 'json-viewer' });
                viewer.style.display = 'none';
                const item = el('div', { class: 'data-stream-item' },
                    el('h4', { text: ds.title || ds.dataset }),
                    el('p', { text: `Type: ${ds.type} | Dataset: ${ds.dataset}` }),
                    viewer);

                item.addEventListener('click', async e => {
                    if (e.target.closest('.json-viewer')) return; // let the sample event be selected and copied
                    if (viewer.style.display !== 'none') { viewer.style.display = 'none'; return; }
                    try {
                        const res = await fetch(`${EPR_URL}/package/${pkg.name}/${pkg.version}/data_stream/${dataStreamFolder(ds)}/sample_event.json`);
                        if (!res.ok) throw new Error();
                        const json = await res.json();
                        viewer.replaceChildren(el('pre', { text: JSON.stringify(json, null, 2) }));
                    } catch {
                        viewer.replaceChildren(el('p', { class: 'error', text: 'Sample event not available.' }));
                    }
                    viewer.style.display = 'block';
                });
                section.append(item);
            });
        }

    } catch (error) {
        console.error(`Failed to load integration details for '${pkgName}':`, error);
        detailContainer.innerHTML = `<p class="error">Could not find integration: ${escapeHtml(pkgName)}. Details: ${escapeHtml(error.message)}</p>`;
    }
}
