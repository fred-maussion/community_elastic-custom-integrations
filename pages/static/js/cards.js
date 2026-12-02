// Integration cards and icon URLs.
// EPR_URL and SITE_BASE_URL are globals defined by inline scripts in baseof.html.
import { getPrerelease } from './state.js';

/**
 * Helper function to construct the absolute URL for an integration icon.
 * The API returns an 'icons' array, not a single 'icon' field.
 * This function now correctly accesses the 'src' from the first element of that array.
 */
export function getAbsoluteIconUrl(icons) {
    // Check if the icons array is valid and has at least one element
    if (!icons || !Array.isArray(icons) || icons.length === 0) {
        return ''; // Return empty string if no icons are available
    }

    // --- CORRECTED ---
    // Use the 'path' property which contains the full relative URL.
    const iconPath = icons[0].path;

    if (!iconPath) {
        return '';
    }
    if (iconPath.startsWith('http')) {
        return iconPath; // It's already an absolute URL
    }
    return `${EPR_URL}${iconPath}`;
}

/**
 * Creates an HTML card for a single integration
 * (Unchanged)
 */
export function createIntegrationCard(pkg, kibanaVersion) {
    // Construct the absolute URL using the global SITE_BASE_URL variable.
    let detailUrl = `${SITE_BASE_URL}integration?pkg=${pkg.name}${kibanaVersion ? `&kibana_version=${kibanaVersion}` : ''}`;

    // Append the prerelease flag to the URL if it's active
    const includePrerelease = getPrerelease();
    if (includePrerelease) {
        detailUrl += '&prerelease=true';
    }

    return `
        <div class="integration-card">
            <div class="integration-card-header">
                <img src="${getAbsoluteIconUrl(pkg.icons)}" alt="${pkg.name} logo" class="integration-icon" onerror="this.style.display='none'">
                <h3>${pkg.title || pkg.name}</h3>
            </div>
            <p class="integration-version">v${pkg.version}</p>
            <p class="integration-desc">${pkg.description.substring(0, 100)}...</p>
            <a href="${detailUrl}" class="btn-details">Details</a>
        </div>
    `;
}
