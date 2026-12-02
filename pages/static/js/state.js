// Shared filter state (Kibana version, pre-release) kept in sessionStorage.
// The empty string means "All versions": no kibana.version is sent to the registry.
import { KIBANA_VERSIONS } from './config.js';

const VERSION_KEY = 'kibanaVersion';
const PRERELEASE_KEY = 'prerelease';

export function getKibanaVersion() {
    try {
        const stored = sessionStorage.getItem(VERSION_KEY);
        // A stored value that is no longer in the list falls back to "All versions".
        return stored && KIBANA_VERSIONS.includes(stored) ? stored : '';
    } catch (e) {
        return '';
    }
}

export function getPrerelease() {
    try {
        return sessionStorage.getItem(PRERELEASE_KEY) === 'true';
    } catch (e) {
        return false;
    }
}

function notifyFiltersChanged() {
    document.dispatchEvent(new CustomEvent('filters:changed'));
}

export function setKibanaVersion(version) {
    try {
        if (version) sessionStorage.setItem(VERSION_KEY, version);
        else sessionStorage.removeItem(VERSION_KEY);
    } catch (e) { /* storage unavailable, the choice just is not remembered */ }
    notifyFiltersChanged();
}

export function setPrerelease(enabled) {
    try {
        sessionStorage.setItem(PRERELEASE_KEY, String(Boolean(enabled)));
    } catch (e) { /* see above */ }
    notifyFiltersChanged();
}

// Text used in titles and loading messages.
export function describeVersion(version) {
    return version ? `Kibana v${version}` : 'all Kibana versions';
}
