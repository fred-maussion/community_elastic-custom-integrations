// Entry point: runs the loader that matches the current page.
import { populateKibanaVersions } from './filters.js';
import { initSliders } from './carousel.js';
import { loadHomepageIntegrations } from './home.js';
import { loadSearchResults } from './search.js';
import { loadIntegrationDetails } from './detail.js';
import { loadBrowsePage } from './browse.js';



// Wait for the page to load
document.addEventListener('DOMContentLoaded', () => {
    
    // --- MODIFIED ---
    // Populate the Kibana versions on every page load
    populateKibanaVersions();

    // Check which page we're on and call the appropriate function
    if (document.getElementById('all-integrations')) {
        loadHomepageIntegrations(); 
        initSliders(); 
    }

    if (document.getElementById('content-integrations')) {
        initSliders(); 
    }

    if (document.getElementById('observability-integrations')) {
        initSliders(); 
    }
    
    if (document.getElementById('security-integrations')) {
        initSliders(); 
    }

    if (document.getElementById('search-results')) {
        loadSearchResults();
    }
    
    if (document.getElementById('integration-detail')) {
        loadIntegrationDetails();
    }

    if (document.getElementById('browse-grid')) {
        loadBrowsePage();
    }
});
