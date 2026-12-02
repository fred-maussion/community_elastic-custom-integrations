// Home page hero: tiles with the logos of real registry packages (no hard-coded list, nothing to maintain).
import { getAbsoluteIconUrl } from './cards.js';
import { shuffleArray } from './carousel.js';

const TILES = 9;          // 3 x 3 grid on the plane
const COMMUNITY_TILES = 4; // community packages first, so the project's own integrations show up

/** Fills #hero-tiles once, with logos taken from the packages already loaded for the carousels. */
export function initHero(packages) {
    const grid = document.getElementById('hero-tiles');
    if (!grid || grid.dataset.ready) return;

    const seen = new Set();
    const withIcon = [];
    for (const pkg of shuffleArray(packages)) {
        const url = pkg && getAbsoluteIconUrl(pkg.icons);
        if (url && !seen.has(url)) { seen.add(url); withIcon.push({ pkg, url }); }
    }
    const isCommunity = e => e.pkg.owner && e.pkg.owner.type === 'community';
    const community = withIcon.filter(isCommunity).slice(0, COMMUNITY_TILES);
    const others = withIcon.filter(e => !isCommunity(e)).slice(0, TILES - community.length);
    const picked = shuffleArray([...community, ...others]);
    if (picked.length < 3) return;   // not enough logos: keep the text only

    grid.dataset.ready = 'true';
    grid.replaceChildren(...picked.map(({ url }) => {
        const tile = document.createElement('span');
        tile.className = 'hero-tile';
        const img = document.createElement('img');
        img.src = url;
        img.alt = '';
        img.addEventListener('error', () => { img.style.visibility = 'hidden'; });
        tile.append(img);
        return tile;
    }));
}
