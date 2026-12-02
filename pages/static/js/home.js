// Home page: loads the four carousels.
import { KIBANA_VERSIONS } from './config.js';
import { sliderState, updateSlider, shuffleArray } from './carousel.js';
import { createIntegrationCard } from './cards.js';
import { parseApiResponse } from './registry.js';

/**
 * Helper function to fetch integrations for a specific category and display them
 * Filters by the selected Kibana version.
 */
// async function fetchAndDisplayCategory(category, container, kibanaVersion, includePrerelease) {
export async function fetchAndDisplay(filterType, filterValue, container, kibanaVersion, includePrerelease) {
    try {
        // Build the URL with the Kibana version parameter
        // const apiUrl = `${EPR_URL}/search?category=${category}&kibana.version=${kibanaVersion}`;
        let apiUrl = `${EPR_URL}/search?kibana.version=${kibanaVersion}`;
        // if (category !== 'all') {
        //     apiUrl += `&category=${category}`;
        // }
        if (filterType === 'category' && filterValue !== 'all') {
            apiUrl += `&category=${filterValue}`;
        } else if (filterType === 'type') {
            apiUrl += `&type=${filterValue}`;
        }
        if (includePrerelease) {
            apiUrl += '&prerelease=true';
        }
        const response = await fetch(apiUrl);
        
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        const data = await response.json();
        
        const packages = parseApiResponse(data);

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
    const versionSelector = document.getElementById('kibana-version-selector');
    const prereleaseToggle = document.getElementById('prerelease-toggle');
    const selectedVersion = versionSelector ? versionSelector.value : KIBANA_VERSIONS[0];
    const includePrerelease = prereleaseToggle ? prereleaseToggle.checked : false;

    // Store the selected version so it persists across pages
    sessionStorage.setItem('kibanaVersion', selectedVersion);

    // Reset carousel state and show loading message
    Object.keys(sliderState).forEach(cat => {
        sliderState[cat].index = 0;
        updateSlider(cat);
    });
    if(contContainer) contContainer.innerHTML = `<p class="loading">Loading integrations for Kibana v${selectedVersion}...</p>`; // <-- ADD THIS
    if(obsContainer) obsContainer.innerHTML = `<p class="loading">Loading integrations for Kibana v${selectedVersion}...</p>`;
    if(secContainer) secContainer.innerHTML = `<p class="loading">Loading integrations for Kibana v${selectedVersion}...</p>`;
    if(allContainer) allContainer.innerHTML = `<p class="loading">Loading integrations for Kibana v${selectedVersion}...</p>`; // <-- ADD THIS

    // Run all fetches in parallel, passing the selected version
    fetchAndDisplay('all', 'all', allContainer, selectedVersion, includePrerelease);
    fetchAndDisplay('category', 'observability', obsContainer, selectedVersion, includePrerelease);
    fetchAndDisplay('category', 'security', secContainer, selectedVersion, includePrerelease);
    fetchAndDisplay('type', 'content', contContainer, selectedVersion, includePrerelease); // <-- ADD THIS (using 'type')
}
