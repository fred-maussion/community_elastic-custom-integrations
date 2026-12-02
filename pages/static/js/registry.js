// Package registry helpers.

/**
 * Helper function to parse the API response (which can be an array or object)
 * (Unchanged)
 */
export function parseApiResponse(data) {
    // 1. Elasticsearch object structure (data.hits.hits)
    if (data && data.hits && data.hits.hits) {
        return data.hits.hits.map(hit => hit._source);
    } 
    // 2. Simple Array structure (Array.isArray)
    if (Array.isArray(data)) {
        return data;
    }
    // 3. Array-like object structure (which caused errors before)
    if (typeof data === 'object' && data !== null && typeof data.length === 'number') {
         return Array.from(data); // Convert array-like to true array
    }
    
    console.error("Unexpected API response structure:", data);
    return []; 
}

/**
 * Builds a registry /search URL. An empty kibanaVersion is omitted (all versions),
 * so the registry never receives `kibana.version=null` (HTTP 400).
 */
export function buildSearchUrl({ kibanaVersion, category, type, prerelease, pkg } = {}) {
    const params = new URLSearchParams();
    if (pkg) params.set('package', pkg);
    if (kibanaVersion) params.set('kibana.version', kibanaVersion);
    if (category) params.set('category', category);
    if (type) params.set('type', type);
    if (prerelease) params.set('prerelease', 'true');
    const query = params.toString();
    return `${EPR_URL}/search${query ? '?' + query : ''}`;
}
