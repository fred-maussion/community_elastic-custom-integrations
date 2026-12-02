// Header filters: Kibana version selector and pre-release toggle.
import { KIBANA_VERSIONS } from './config.js';
import { loadHomepageIntegrations } from './home.js';
import { loadSearchResults } from './search.js';

// Function to populate the Kibana version dropdown from the hardcoded list
export function populateKibanaVersions() {
    const selector = document.getElementById('kibana-version-selector');
    const prereleaseToggle = document.getElementById('prerelease-toggle');
    if (!selector || !prereleaseToggle) return;

    selector.innerHTML = ''; // Clear any existing options

    KIBANA_VERSIONS.forEach(version => {
        const option = document.createElement('option');
        option.value = version;
        option.textContent = version;
        selector.appendChild(option);
    });
    
    // Check for a stored version and set the dropdown to it
    const storedVersion = sessionStorage.getItem('kibanaVersion');
    if (storedVersion && KIBANA_VERSIONS.includes(storedVersion)) {
        selector.value = storedVersion;
    }
    
    // Set initial state of the toggle from session storage
    const storedPrerelease = sessionStorage.getItem('prerelease') === 'true';
    prereleaseToggle.checked = storedPrerelease;

    // Add event listener to handle version changes
    selector.addEventListener('change', () => {
        const newVersion = selector.value;
        sessionStorage.setItem('kibanaVersion', newVersion);

        // If on the homepage, reload the integrations.
        // If on the search page, you could optionally re-trigger the search.
        if (document.getElementById('all-integrations')) {
            loadHomepageIntegrations();
        } else if (document.getElementById('search-results')) {
            // Re-run the search with the new version
            loadSearchResults();
        }
    });
      // Add event listener for the prerelease toggle
    prereleaseToggle.addEventListener('change', () => {
        sessionStorage.setItem('prerelease', prereleaseToggle.checked);
        // Refresh the page to apply the new criteria everywhere
        window.location.reload();
    });
}
