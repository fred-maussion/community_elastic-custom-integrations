// Home page: loads the four carousels.
import { sliderState, updateSlider, shuffleArray } from './carousel.js';
import { createIntegrationCard } from './cards.js';
import { initHero } from './hero.js';
import { parseApiResponse, buildSearchUrl } from './registry.js';
import { getKibanaVersion, getPrerelease, describeVersion } from './state.js';

/**
 * Helper function to fetch integrations for a specific category and display them
 * Filters by the selected Kibana version.
 */
// async function fetchAndDisplayCategory(category, container, kibanaVersion, includePrerelease) {
export async function fetchAndDisplay(filterType, filterValue, container, kibanaVersion, includePrerelease) {
    try {
        // Build the URL with the Kibana version parameter
        // const apiUrl = `${EPR_URL}/search?category=${category}&kibana.version=${kibanaVersion}`;
        const apiUrl = buildSearchUrl({
            kibanaVersion,
            category: filterType === 'category' && filterValue !== 'all' ? filterValue : undefined,
            type: filterType === 'type' ? filterValue : undefined,
            prerelease: includePrerelease
        });
        const response = await fetch(apiUrl);
        
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        const data = await response.json();
        
        const packages = parseApiResponse(data);

        if (filterType === 'all') initHero(packages);   // teaser graphic of the hero, built from the same data

        // Shuffle the array and take the first 10
        const randomPackages = shuffleArray(packages).slice(0, 10);

        // Clear loading text
        container.innerHTML = '';

        if (randomPackages.length === 0) {
            container.innerHTML = '<p>No integrations found in this category.</p>';
            return;
        }

        // Iterate over the 5 random packages
        randomPackages.forEach(pkg => {
            if (pkg) {
                // Pass the kibanaVersion to the card creator
                container.innerHTML += createIntegrationCard(pkg, kibanaVersion);
            }
        });

        // Update the slider state for this category
        sliderState[filterValue].max = randomPackages.length;        
        
        requestAnimationFrame(() => {
            updateSlider(filterValue);
        }, 100);

    } catch (error) {
        console.error(`Failed to load ${filterValue} integrations:`, error);
        container.innerHTML = `<p class="error">Could not load ${filterValue} integrations.</p>`;
    }
}

/**
 * 1. HOMEPAGE: Fetches all integrations and sorts them by category
 * Reads the selected Kibana version and passes it to the fetch helpers.
 */
export async function loadHomepageIntegrations() {
    const obsContainer = document.getElementById('observability-integrations');
    const secContainer = document.getElementById('security-integrations');
    const contContainer = document.getElementById('content-integrations');
    const allContainer = document.getElementById('all-integrations');
    const selectedVersion = getKibanaVersion();
    const includePrerelease = getPrerelease();

    // Reset carousel state and show loading message
    Object.keys(sliderState).forEach(cat => {
        sliderState[cat].index = 0;
        updateSlider(cat);
    });
    if(contContainer) contContainer.innerHTML = `<p class="loading">Loading integrations for ${describeVersion(selectedVersion)}...</p>`; // <-- ADD THIS
    if(obsContainer) obsContainer.innerHTML = `<p class="loading">Loading integrations for ${describeVersion(selectedVersion)}...</p>`;
    if(secContainer) secContainer.innerHTML = `<p class="loading">Loading integrations for ${describeVersion(selectedVersion)}...</p>`;
    if(allContainer) allContainer.innerHTML = `<p class="loading">Loading integrations for ${describeVersion(selectedVersion)}...</p>`; // <-- ADD THIS

    // Run all fetches in parallel, passing the selected version
    fetchAndDisplay('all', 'all', allContainer, selectedVersion, includePrerelease);
    fetchAndDisplay('category', 'observability', obsContainer, selectedVersion, includePrerelease);
    fetchAndDisplay('category', 'security', secContainer, selectedVersion, includePrerelease);
    fetchAndDisplay('type', 'content', contContainer, selectedVersion, includePrerelease); // <-- ADD THIS (using 'type')
}
