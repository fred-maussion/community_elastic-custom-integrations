// Integration detail page.
import { getAbsoluteIconUrl, ownerBadge } from './cards.js';
import { parseApiResponse, buildSearchUrl } from './registry.js';
import { collapseReadmeSections } from './readme.js';
import { openLightbox, enableReadmeZoom } from './lightbox.js';
// `marked` is a global provided by the pinned CDN script in baseof.html.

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
        // Step 1: Find the correct package version that matches the Kibana version.
        const searchUrl = buildSearchUrl({ pkg: pkgName, kibanaVersion, prerelease });
        const searchResponse = await fetch(searchUrl);
        if (!searchResponse.ok) throw new Error(`Could not find a version of '${pkgName}' compatible with Kibana ${kibanaVersion}.`);

        const packages = parseApiResponse(await searchResponse.json());
        if (packages.length === 0) throw new Error(`No compatible version of '${pkgName}' found.`);
        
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
                <img src="${getAbsoluteIconUrl(pkg.icons)}" alt="${pkg.name} logo" class="detail-icon" onerror="this.style.display='none'">
                <h1>${pkg.title || pkg.name}</h1>
                <p class="version-display">v${pkg.version}${ownerBadge(pkg)}</p>
                <p>${pkg.description}</p>
                <a href="${EPR_URL}/epr/${pkg.name}/${pkg.name}-${pkg.version}.zip" class="btn-download" download>Download</a>
            </aside>
        `;

        const centerContentHTML = `
            <main class="detail-center-content">
                <div id="readme-content" class="readme-container"><p class="loading">Loading README...</p></div>
                <div id="datastreams-section" class="data-streams-list"></div>
            </main>
        `;

        const rightSidebarHTML = `
            <aside class="detail-right-sidebar">
                <div id="screenshots-section"></div>
            </aside>
        `;

        detailContainer.innerHTML = leftSidebarHTML + centerContentHTML + rightSidebarHTML;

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
                readme.innerHTML = `<h3>README</h3>${marked.parse(text)}`;
                collapseReadmeSections(readme);
                enableReadmeZoom(readme);
            }).catch(() => document.getElementById('readme-content').innerHTML = '');

        if (pkg.data_streams && pkg.data_streams.length > 0) {
            let dsHTML = '<h3>Data Streams</h3>';
            document.getElementById('datastreams-section').innerHTML = dsHTML;
            pkg.data_streams.forEach(async (ds, index) => {
                const streamElement = document.createElement('div');
                streamElement.className = 'data-stream-item';
                streamElement.innerHTML = `<h4>${ds.title || ds.dataset}</h4><p>Type: ${ds.type} | Dataset: ${ds.dataset}</p><div id="json-viewer-${index}" class="json-viewer" style="display:none;"></div>`;
                
                streamElement.addEventListener('click', async () => {
                    const jsonViewer = document.getElementById(`json-viewer-${index}`);
                    if (jsonViewer.style.display === 'none') {
                        try {
                            const jsonPath = `/package/${pkg.name}/${pkg.version}/data_stream/${ds.dataset}/sample_event.json`;
                            const res = await fetch(`${EPR_URL}${jsonPath}`);
                            if (!res.ok) throw new Error();
                            const json = await res.json();
                            jsonViewer.innerHTML = `<pre>${JSON.stringify(json, null, 2)}</pre>`;
                            jsonViewer.style.display = 'block';
                        } catch {
                            jsonViewer.innerHTML = '<p class="error">Sample event not available.</p>';
                            jsonViewer.style.display = 'block';
                        }
                    } else {
                        jsonViewer.style.display = 'none';
                    }
                });
                document.getElementById('datastreams-section').appendChild(streamElement);
            });
        }

    } catch (error) {
        console.error(`Failed to load integration details for '${pkgName}':`, error);
        detailContainer.innerHTML = `<p class="error">Could not find integration: ${pkgName}. Details: ${error.message}</p>`;
    }
}
