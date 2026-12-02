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
