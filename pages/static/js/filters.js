// Header filters: Kibana version selector and pre-release toggle.
// They only write the shared state (state.js); pages re-render on the `filters:changed` event.
import { KIBANA_VERSIONS } from './config.js';
import { getKibanaVersion, setKibanaVersion, getPrerelease, setPrerelease } from './state.js';

// Populate the Kibana version dropdown: "All versions" first, then the hardcoded list.
export function populateKibanaVersions() {
    const selector = document.getElementById('kibana-version-selector');
    const prereleaseToggle = document.getElementById('prerelease-toggle');
    if (!selector || !prereleaseToggle) return;

    selector.innerHTML = ''; // Clear any existing options

    const allOption = document.createElement('option');
    allOption.value = '';
    allOption.textContent = 'All versions';
    selector.appendChild(allOption);

    KIBANA_VERSIONS.forEach(version => {
        const option = document.createElement('option');
        option.value = version;
        option.textContent = version;
        selector.appendChild(option);
    });

    // Restore the stored choice ('' = All versions)
    selector.value = getKibanaVersion();
    prereleaseToggle.checked = getPrerelease();

    selector.addEventListener('change', () => setKibanaVersion(selector.value));
    prereleaseToggle.addEventListener('change', () => setPrerelease(prereleaseToggle.checked));
}
