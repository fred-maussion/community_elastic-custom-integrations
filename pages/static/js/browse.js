// Browse page: client-side filtering and pagination.
import { createIntegrationCard } from './cards.js';
import { parseApiResponse } from './registry.js';

/**
 * 4. BROWSE PAGE: Fetches all integrations and categories for client-side filtering
 */
export async function loadBrowsePage() {
    const grid = document.getElementById('browse-grid');
    const categoryFilters = document.getElementById('category-filters');
    const textFilter = document.getElementById('text-filter');
    const ownerFilterContainer = document.getElementById('owner-filters');
    const title = document.getElementById('browse-title');

    let allPackages = [];
    let activeFilters = {
        text: '',
        owner: 'all',
        categories: new Set(),
        type: 'all',
        currentPage: 1,
        itemsPerPage: 50
    };

    const urlParams = new URLSearchParams(window.location.search);
    const preselectedCategory = urlParams.get('category');
    if (preselectedCategory) {
        activeFilters.categories.add(preselectedCategory);
    }
    const preselectedType = urlParams.get('type');
    if (preselectedType) {
        activeFilters.type = preselectedType;
    }

    const searchQuery = urlParams.get('q');
    if (searchQuery) {
        activeFilters.text = searchQuery.toLowerCase();
        textFilter.value = searchQuery;
    }

    const paginationControls = document.getElementById('pagination-controls');

    const renderPagination = (totalItems) => {
        const totalPages = Math.ceil(totalItems / activeFilters.itemsPerPage);
        const currentPage = activeFilters.currentPage;
        paginationControls.innerHTML = ''; // Clear old buttons

        if (totalPages <= 1) return; // No pagination needed

        // --- Helper to create a button ---
        const createButton = (page, text, isDisabled = false, isActive = false) => {
            const btn = document.createElement('button');
            btn.className = 'pagination-btn';
            btn.textContent = text || page;
            if (isDisabled) btn.disabled = true;
            if (isActive) btn.classList.add('active');
            
            btn.addEventListener('click', () => {
                activeFilters.currentPage = page;
                applyFilters();
                // Scroll to the top of the grid
                document.getElementById('browse-title').scrollIntoView({ behavior: 'smooth' });
            });
            return btn;
        };

        // --- "Prev" Button ---
        paginationControls.appendChild(createButton(currentPage - 1, '< Prev', currentPage === 1));
        
        // --- Page Number Buttons (with ellipsis) ---
        let showEllipsisStart = false;
        let showEllipsisEnd = false;

        for (let i = 1; i <= totalPages; i++) {
            if (i === 1 || i === totalPages || (i >= currentPage - 2 && i <= currentPage + 2)) {
                paginationControls.appendChild(createButton(i, null, false, i === currentPage));
            } else if (i < currentPage - 2 && !showEllipsisStart) {
                const ellipsis = document.createElement('span');
                ellipsis.className = 'pagination-ellipsis';
                ellipsis.textContent = '...';
                paginationControls.appendChild(ellipsis);
                showEllipsisStart = true;
            } else if (i > currentPage + 2 && !showEllipsisEnd) {
                const ellipsis = document.createElement('span');
                ellipsis.className = 'pagination-ellipsis';
                ellipsis.textContent = '...';
                paginationControls.appendChild(ellipsis);
                showEllipsisEnd = true;
            }
        }

        // --- "Next" Button ---
        paginationControls.appendChild(createButton(currentPage + 1, 'Next >', currentPage === totalPages));
    };
    // --- END OF NEW FUNCTION ---


    const applyFilters = () => {
        const kibanaVersion = sessionStorage.getItem('kibanaVersion');
        const prerelease = sessionStorage.getItem('prerelease') === 'true'; // --- MODIFIED: Get prerelease state ---

        // --- MODIFIED: Add dynamic title logic ---
        let titleText = 'All Integrations'; // Default title
        if (activeFilters.type === 'content') {
            titleText = 'Dashboard & Content';
        } else if (activeFilters.type === 'integration') {
            titleText = 'Integrations';
        }
        // Set the title text, including prerelease status
        title.textContent = `${titleText} (Kibana v${kibanaVersion}${prerelease ? ', Pre-releases' : ''})`;
        // --- END MODIFICATION ---

        const filteredPackages = allPackages.filter(pkg => {
            const textMatch = activeFilters.text === '' || (pkg.title || pkg.name).toLowerCase().includes(activeFilters.text);
            const categoryMatch = activeFilters.categories.size === 0 || (pkg.categories && pkg.categories.some(cat => activeFilters.categories.has(cat)));
            const ownerMatch = activeFilters.owner === 'all' || (pkg.owner && pkg.owner.type === activeFilters.owner);
            const typeMatch = activeFilters.type === 'all' || (pkg.type && pkg.type === activeFilters.type);
            return textMatch && categoryMatch && ownerMatch && typeMatch;
        });

        // --- 3. Slicing Logic ---
        const start = (activeFilters.currentPage - 1) * activeFilters.itemsPerPage;
        const end = start + activeFilters.itemsPerPage;
        const paginatedPackages = filteredPackages.slice(start, end);

        // grid.innerHTML = '';
        // if (filteredPackages.length === 0) {
        //     grid.innerHTML = '<p>No integrations match your filters.</p>';
        //     return;
        // }
        // filteredPackages.forEach(pkg => {
        //     grid.innerHTML += createIntegrationCard(pkg, kibanaVersion);
        // });
        // --- 4. Render Logic (Updated) ---
        grid.innerHTML = '';
        if (filteredPackages.length === 0) {
            grid.innerHTML = '<p>No integrations match your filters.</p>';
        } else {
            paginatedPackages.forEach(pkg => {
                grid.innerHTML += createIntegrationCard(pkg, kibanaVersion);
            });
        }
        
        // --- 5. Render Pagination (NEW) ---
        renderPagination(filteredPackages.length);
    };

    try {
        const kibanaVersion = sessionStorage.getItem('kibanaVersion');
        const prerelease = sessionStorage.getItem('prerelease') === 'true';

        let apiUrl = `${EPR_URL}/search?kibana.version=${kibanaVersion}`;
        if (prerelease) {
            apiUrl += '&prerelease=true';
        }

        const pkgResponse = await fetch(apiUrl);
        // --- ADDED: Check if response is OK ---
        if (!pkgResponse.ok) {
            throw new Error(`Failed to fetch package list: ${pkgResponse.status}`);
        }
        allPackages = await parseApiResponse(await pkgResponse.json());
        allPackages.sort((a, b) => (a.title || a.name).localeCompare(b.title || b.name));

        // --- Owner Filters ---
        const ownerTypes = ['all', ...new Set(allPackages.map(pkg => pkg.owner ? pkg.owner.type : null).filter(Boolean))];
        ownerFilterContainer.innerHTML = '';
        ownerTypes.forEach(ownerType => {
            const capitalizedOwner = ownerType.charAt(0).toUpperCase() + ownerType.slice(1);
            const itemHTML = `
                <div class="owner-filter-item">
                    <input type="radio" id="owner-${ownerType}" name="owner-filter" value="${ownerType}" ${ownerType === 'all' ? 'checked' : ''}>
                    <label for="owner-${ownerType}">${capitalizedOwner}</label>
                </div>
            `;
            ownerFilterContainer.innerHTML += itemHTML;
        });
        ownerFilterContainer.querySelectorAll('input[type="radio"]').forEach(radio => {
            radio.addEventListener('change', (e) => {
                activeFilters.owner = e.target.value;
                activeFilters.currentPage = 1;
                applyFilters();
            });
        });

        // --- Add listener for Type filters ---
        document.querySelectorAll('input[name="type-filter"]').forEach(radio => {
            // Set the default checked state from URL params
            if (radio.value === activeFilters.type) {
                radio.checked = true;
            }
            
            radio.addEventListener('change', (e) => {
                activeFilters.type = e.target.value;
                activeFilters.currentPage = 1;
                applyFilters();
            });
        });

        // --- Category Filters ---
        const allCategories = [...new Set(allPackages.flatMap(p => p.categories || []))].sort();
        const contentItem = document.createElement('div');
        contentItem.className = 'category-filter-item';
        contentItem.innerHTML = `
            <input type="checkbox" id="cat-content" value="content" ${preselectedType === 'content' ? 'checked' : ''}>
            <label for="cat-content">Content</label>
        `;
        categoryFilters.appendChild(contentItem); 
        categoryFilters.innerHTML = '';
        allCategories.forEach(cat => {
            const item = document.createElement('div');
            item.className = 'category-filter-item';
            item.innerHTML = `
                <input type="checkbox" id="cat-${cat}" value="${cat}" ${preselectedCategory === cat ? 'checked' : ''}>
                <label for="cat-${cat}">${cat}</label>
            `;
            categoryFilters.appendChild(item);
        });
        categoryFilters.querySelectorAll('input[type="checkbox"]').forEach(checkbox => {
            checkbox.addEventListener('change', (e) => {
                if (e.target.checked) {
                    activeFilters.categories.add(e.target.value);
                } else {
                    activeFilters.categories.delete(e.target.value);
                }
                activeFilters.currentPage = 1;
                applyFilters();
            });
        });
        // --- Text Filter ---
        textFilter.addEventListener('input', (e) => {
            activeFilters.text = e.target.value.toLowerCase();
            activeFilters.currentPage = 1;
            applyFilters();
        });

        // Initial render
        applyFilters();

    } catch (error) {
        grid.innerHTML = '<p class="error">Could not load integrations.</p>';
        console.error("Error loading browse page:", error);
    }
}
