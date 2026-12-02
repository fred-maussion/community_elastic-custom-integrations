// Home page carousels: state, shuffle, slider behaviour.

// --- NEW ---
// State object to track the current index and max items for each carousel
export const sliderState = {
    content: { index: 0, max: 0, itemsPerView: 1 },
    all: { index: 0, max: 0, itemsPerView: 1 },
    observability: { index: 0, max: 0, itemsPerView: 1 },
    security: { index: 0, max: 0, itemsPerView: 1 }
};

// --- NEW ---
// Utility function to shuffle an array (Fisher-Yates shuffle)
export function shuffleArray(array) {
    let currentIndex = array.length,  randomIndex;
  
    // While there remain elements to shuffle.
    while (currentIndex != 0) {
        // Pick a remaining element.
        randomIndex = Math.floor(Math.random() * currentIndex);
        currentIndex--;
    
        // And swap it with the current element.
        [array[currentIndex], array[randomIndex]] = [
            array[randomIndex], array[currentIndex]];
    }
  
    return array;
}

// --- NEW ---
// Function to update the slider's position and button states
export function updateSlider(category) {
    const state = sliderState[category];
    const container = document.getElementById(`${category}-integrations`);
    const prevBtn = document.querySelector(`.carousel-nav .carousel-btn.prev[data-category="${category}"]`);
    const nextBtn = document.querySelector(`.carousel-nav .carousel-btn.next[data-category="${category}"]`);

    if (!container || !prevBtn || !nextBtn) {
        return;
    }

    const cards = container.querySelectorAll('.integration-card');
    if (cards.length === 0) {
        // No cards yet, do nothing.
        return;
    }
    
    // More robustly calculate the distance to scroll for one card.
    // This accounts for card width + gap.
    const scrollDistance = cards.length > 1 ? (cards[1].offsetLeft - cards[0].offsetLeft) : cards[0].offsetWidth;

    const offset = -state.index * scrollDistance;
    container.style.transform = `translateX(${offset}px)`;

    // Update button disabled state
    prevBtn.disabled = state.index === 0;
    
    const viewportWidth = container.parentElement.clientWidth;
    // Estimate how many full cards are visible
    const visibleCards = Math.floor(viewportWidth / scrollDistance);
    
    nextBtn.disabled = state.index >= state.max - visibleCards;
}

// --- NEW ---
// Function to initialize all carousel buttons
export function initSliders() {
    document.querySelectorAll('.carousel-nav .carousel-btn').forEach(button => {
        button.addEventListener('click', () => {
            const category = button.dataset.category;
            const state = sliderState[category];
            
            if (button.classList.contains('next')) {
                state.index++;
            } else if (button.classList.contains('prev')) {
                state.index--;
            }
            
            updateSlider(category);
        });
    });

    // --- NEW ---
    // Re-calculate slider on window resize
    window.addEventListener('resize', () => {
        // Use a timeout to avoid spamming the resize event
        setTimeout(() => {
            updateSlider('content');
            updateSlider('all');
            updateSlider('observability');
            updateSlider('security');
        }, 200);
    });
}
