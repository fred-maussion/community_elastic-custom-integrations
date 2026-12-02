// Integration cards and icon URLs.
// EPR_URL and SITE_BASE_URL are globals defined by inline scripts in baseof.html.
import { getPrerelease } from './state.js';
import { escapeHtml } from './dom.js';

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
// Owner of a package. A package whose owner has no type counts as Elastic (decision 2026-12-02).
const OWNER_LABELS = { elastic: 'Elastic', partner: 'Partner', community: 'Community' };

export function ownerOf(pkg) {
    const type = pkg.owner && pkg.owner.type;
    return Object.prototype.hasOwnProperty.call(OWNER_LABELS, type) ? type : 'elastic';
}

// Owner tag shown on every card and on the detail page
export function ownerBadge(pkg) {
    const type = ownerOf(pkg);
    return `<span class="owner-badge owner-${type}" title="Owner: ${OWNER_LABELS[type]}">${OWNER_LABELS[type]}</span>`;
}

// Release state of the package (GA, Beta, Experimental), shown next to the owner tag
const RELEASE_LABELS = { ga: 'GA', beta: 'Beta', experimental: 'Experimental' };

export function releaseBadge(pkg) {
    const state = pkg.release;
    if (!Object.prototype.hasOwnProperty.call(RELEASE_LABELS, state)) return '';
    return `<span class="release-badge release-${state}" title="Release state: ${RELEASE_LABELS[state]}">${RELEASE_LABELS[state]}</span>`;
}

export function createIntegrationCard(pkg, kibanaVersion) {
    // Construct the absolute URL using the global SITE_BASE_URL variable.
    let detailUrl = `${SITE_BASE_URL}integration?pkg=${encodeURIComponent(pkg.name)}${kibanaVersion ? `&kibana_version=${encodeURIComponent(kibanaVersion)}` : ''}`;

    // Append the prerelease flag to the URL if it's active
    const includePrerelease = getPrerelease();
    if (includePrerelease) {
        detailUrl += '&prerelease=true';
    }

    // Full name and description for the styled tooltip (tooltip.js): the card cuts both
    const tipTitle = escapeHtml(pkg.title || pkg.name);
    const tipDesc = escapeHtml(pkg.description);

    return `
        <div class="integration-card" data-tip-title="${tipTitle}" data-tip-desc="${tipDesc}">
            <div class="integration-card-header">
                <img src="${escapeHtml(getAbsoluteIconUrl(pkg.icons))}" alt="${escapeHtml(pkg.name)} logo" class="integration-icon" onerror="this.style.display='none'">
                <h3>${escapeHtml(pkg.title || pkg.name)}</h3>
            </div>
            <p class="integration-version">v${pkg.version}${ownerBadge(pkg)}${releaseBadge(pkg)}</p>
            <p class="integration-desc">${escapeHtml(String(pkg.description || '').substring(0, 100))}...</p>
            <a href="${escapeHtml(detailUrl)}" class="btn-details">Details</a>
        </div>
    `;
}
