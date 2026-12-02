// Search results page.
import { createIntegrationCard } from './cards.js';
import { parseApiResponse, buildSearchUrl } from './registry.js';
import { getKibanaVersion, getPrerelease } from './state.js';

/**
 * 2. SEARCH PAGE: Fetches results for a specific query
 */
export async function loadSearchResults() {
    const resultsContainer = document.getElementById('search-results');
    const title = document.getElementById('search-title');
    const urlParams = new URLSearchParams(window.location.search);
    const query = urlParams.get('q');
    const kibanaVersion = getKibanaVersion();
    const prerelease = getPrerelease();

    if (!query) {
        title.textContent = 'Please enter a search term.';
        return;
    }

    title.textContent = `Search results for "${query}"`;
    if (kibanaVersion) {
        title.textContent += ` (Kibana v${kibanaVersion})`;
    }
    if (prerelease) {
        title.textContent += ' [Pre-releases]';
    }

    try {
        const apiUrl = buildSearchUrl({ kibanaVersion, prerelease });
        const response = await fetch(apiUrl);

        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const versionFilteredPackages = parseApiResponse(await response.json());

        // 2. Filter the results on the client-side to find where the name "contains" the query.
        const lowerCaseQuery = query.toLowerCase();
        const packages = versionFilteredPackages.filter(pkg => 
            (pkg.title || pkg.name).toLowerCase().includes(lowerCaseQuery)
        );

        resultsContainer.innerHTML = ''; 

        if (packages.length === 0) {
            resultsContainer.innerHTML = '<p>No integrations found.</p>';
            return;
        }

        packages.forEach(pkg => {
            if (pkg) {
                resultsContainer.innerHTML += createIntegrationCard(pkg, kibanaVersion);
            }
        });

    } catch (error) {
        console.error('Failed to search:', error);
        resultsContainer.innerHTML = '<p class="error">Search failed. See console for details.</p>';
    }
}
