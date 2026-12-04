// Instant tooltip on integration cards: the full name, then the full description.
// The cards cut both to stay square, and the native `title` tooltip waits about a second.
// One element, appended to <body> (the cards hide their overflow, so it cannot live inside them),
// positioned from the card rectangle. Shown on hover and when something inside the card has keyboard focus.

const SHOW_DELAY_MS = 120; // short, so that sweeping the mouse over a row of cards does not flash

let tip, tipTitle, tipDesc;
let current = null;   // card the tooltip belongs to
let timer = null;

function build() {
    tip = document.createElement('div');
    tip.id = 'card-tooltip';
    tip.className = 'card-tooltip';
    tip.setAttribute('role', 'tooltip');
    tip.hidden = true;
    tipTitle = document.createElement('strong');
    tipTitle.className = 'card-tooltip-title';
    tipDesc = document.createElement('span');
    tipDesc.className = 'card-tooltip-desc';
    tip.append(tipTitle, tipDesc);
    document.body.append(tip);
}

function clamp(value, min, max) {
    return Math.min(Math.max(value, min), Math.max(min, max));
}

function place(card) {
    const rect = card.getBoundingClientRect();
    tip.style.left = '0px';
    tip.style.top = '0px';
    const size = tip.getBoundingClientRect();
    const gap = 10; // room for the arrow
    // The sticky header must not hide the tooltip
    const header = document.querySelector('header');
    const minTop = (header ? Math.max(0, header.getBoundingClientRect().bottom) : 0) + 6;

    // Above the card by default. Below it when there is no room above (first row, under the header).
    let placement = 'above';
    let top = rect.top - size.height - gap;
    if (top < minTop) {
        placement = 'below';
        top = rect.bottom + gap;
        if (top + size.height > window.innerHeight - 6) { // no room below either: keep it above, clamped
            placement = 'above';
            top = minTop;
        }
    }
    const left = clamp(rect.left, 8, window.innerWidth - size.width - 8);
    // The arrow points at the middle of the card
    const arrowX = clamp(rect.left + rect.width / 2 - left, 16, size.width - 16);

    tip.dataset.placement = placement;
    tip.style.setProperty('--arrow-x', `${Math.round(arrowX)}px`);
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
}

function show(card) {
    const name = card.dataset.tipTitle;
    if (!name) return;
    if (!tip) build();
    tipTitle.textContent = name;                    // textContent: registry strings are never parsed as HTML
    tipDesc.textContent = card.dataset.tipDesc || '';
    tipDesc.hidden = !card.dataset.tipDesc;
    tip.hidden = false;
    place(card);
    current = card;
}

function hide() {
    clearTimeout(timer);
    timer = null;
    if (tip) tip.hidden = true;
    if (current) {
        current.querySelectorAll('[aria-describedby="card-tooltip"]').forEach(el => el.removeAttribute('aria-describedby'));
    }
    current = null;
}

function schedule(card, focusTarget) {
    if (card === current) return;
    hide();
    timer = setTimeout(() => {
        show(card);
        if (focusTarget) focusTarget.setAttribute('aria-describedby', 'card-tooltip');
    }, SHOW_DELAY_MS);
    current = card;
}

export function initCardTooltips() {
    // Pointer
    document.addEventListener('mouseover', e => {
        const card = e.target.closest('.integration-card');
        if (card) schedule(card);
    });
    document.addEventListener('mouseout', e => {
        const card = e.target.closest('.integration-card');
        if (!card || card.contains(e.relatedTarget)) return; // still inside the same card
        hide();
    });
    // Keyboard: the "Details" link inside a card receives focus
    document.addEventListener('focusin', e => {
        const card = e.target.closest && e.target.closest('.integration-card');
        if (card) schedule(card, e.target);
    });
    document.addEventListener('focusout', e => {
        const card = e.target.closest && e.target.closest('.integration-card');
        if (card && !card.contains(e.relatedTarget)) hide();
    });
    // A tooltip must not stay behind when the page moves
    document.addEventListener('scroll', hide, true);
    document.addEventListener('mousedown', hide, true);
    document.addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
    window.addEventListener('resize', hide);
}
