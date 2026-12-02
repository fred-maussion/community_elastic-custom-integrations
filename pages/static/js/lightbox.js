// Lightbox: shows images large in a modal <dialog> (focus trap, Esc and inert page come from the browser).
// - Fit to the screen by default. A click on the image, or the "100%" button, toggles real pixels with
//   scrolling and drag to pan.
// - A set of images gets previous/next buttons, arrow keys and a counter. A single image gets none of them.
// - Closed by the cross button, Esc, or a click on the dark area around the image.

let dialog, stage, img, caption, counter, zoomBtn, prevBtn, nextBtn;
let items = [];
let index = 0;
let opener = null;
let onClose = null;
let zoomed = false;
let drag = null;          // pointer drag state while zoomed
let suppressClick = false; // a drag must not toggle the zoom

function button(className, label, text) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = className;
    b.setAttribute('aria-label', label);
    b.textContent = text;
    return b;
}

function build() {
    dialog = document.createElement('dialog');
    dialog.className = 'lightbox';
    dialog.setAttribute('aria-label', 'Image preview');

    const bar = document.createElement('div');
    bar.className = 'lightbox-bar';
    counter = document.createElement('span');
    counter.className = 'lightbox-counter';
    zoomBtn = button('lightbox-btn lightbox-zoom', 'Toggle real size', '100%');
    const closeBtn = button('lightbox-btn lightbox-close', 'Close', '×');
    closeBtn.autofocus = true;
    bar.append(counter, zoomBtn, closeBtn);

    stage = document.createElement('div');
    stage.className = 'lightbox-stage';
    img = document.createElement('img');
    img.className = 'lightbox-img';
    stage.append(img);

    caption = document.createElement('p');
    caption.className = 'lightbox-caption';

    prevBtn = button('lightbox-nav lightbox-prev', 'Previous image', '‹');
    nextBtn = button('lightbox-nav lightbox-next', 'Next image', '›');

    dialog.append(bar, stage, caption, prevBtn, nextBtn);
    document.body.append(dialog);

    closeBtn.addEventListener('click', () => dialog.close());
    zoomBtn.addEventListener('click', () => setZoom(!zoomed));
    prevBtn.addEventListener('click', () => show(index - 1));
    nextBtn.addEventListener('click', () => show(index + 1));

    img.addEventListener('load', updateZoomable);
    window.addEventListener('resize', () => { if (dialog.open) updateZoomable(); });

    // A click on the image toggles the zoom. A click on the dark area around it closes the preview.
    stage.addEventListener('click', e => {
        if (suppressClick) { suppressClick = false; return; }
        if (e.target === img) setZoom(!zoomed);
        else if (e.target === stage && !zoomed) dialog.close();
    });

    // Drag to pan while zoomed (touch uses the native scrolling)
    stage.addEventListener('pointerdown', e => {
        if (!zoomed || e.pointerType === 'touch' || e.button !== 0) return;
        drag = { x: e.clientX, y: e.clientY, left: stage.scrollLeft, top: stage.scrollTop, moved: false };
        stage.setPointerCapture(e.pointerId);
    });
    stage.addEventListener('pointermove', e => {
        if (!drag) return;
        const dx = e.clientX - drag.x;
        const dy = e.clientY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
        stage.scrollLeft = drag.left - dx;
        stage.scrollTop = drag.top - dy;
    });
    const endDrag = () => { if (drag) { suppressClick = drag.moved; drag = null; } };
    stage.addEventListener('pointerup', endDrag);
    stage.addEventListener('pointercancel', endDrag);

    dialog.addEventListener('keydown', e => {
        if (items.length < 2) return;
        if (e.key === 'ArrowLeft') { e.preventDefault(); show(index - 1); }
        if (e.key === 'ArrowRight') { e.preventDefault(); show(index + 1); }
    });

    // Fires for every way of closing (cross, Esc, close())
    dialog.addEventListener('close', () => {
        document.body.classList.remove('lightbox-open');
        const lastIndex = index;
        const callback = onClose;
        const element = opener;
        items = []; opener = null; onClose = null; img.removeAttribute('src');
        if (element && element.isConnected) element.focus({ preventScroll: true });
        if (callback) callback(lastIndex);
    });
}

function setZoom(on) {
    zoomed = on && stage.dataset.zoomable === 'true';
    stage.classList.toggle('is-zoomed', zoomed);
    zoomBtn.textContent = zoomed ? 'Fit' : '100%';
    if (zoomed) { stage.scrollLeft = 0; stage.scrollTop = 0; }
}

// Zoom only makes sense when the image is shown smaller than its real size
function updateZoomable() {
    const wasZoomed = zoomed;
    stage.classList.remove('is-zoomed');
    const zoomable = img.naturalWidth > img.clientWidth + 1 || img.naturalHeight > img.clientHeight + 1;
    stage.dataset.zoomable = String(zoomable);
    zoomBtn.hidden = !zoomable;
    if (wasZoomed && zoomable) setZoom(true);
    else { zoomed = false; zoomBtn.textContent = '100%'; }
}

function preload(i) {
    if (items[i]) new Image().src = items[i].src;
}

function show(i) {
    if (i < 0 || i >= items.length) return;
    index = i;
    zoomed = false;
    stage.classList.remove('is-zoomed');
    zoomBtn.textContent = '100%';
    stage.dataset.zoomable = 'false';
    zoomBtn.hidden = true;
    img.src = items[i].src;
    img.alt = items[i].title || '';
    caption.textContent = items[i].title || '';
    caption.hidden = !items[i].title;
    const many = items.length > 1;
    counter.textContent = many ? `${i + 1} / ${items.length}` : '';
    prevBtn.hidden = nextBtn.hidden = !many;
    prevBtn.disabled = i === 0;
    nextBtn.disabled = i === items.length - 1;
    preload(i - 1);
    preload(i + 1);
}

/**
 * Opens the lightbox.
 * @param {{ items: {src: string, title?: string}[], startIndex?: number, opener?: HTMLElement,
 *           onClose?: (lastIndex: number) => void }} options
 */
export function openLightbox({ items: list, startIndex = 0, opener: element = null, onClose: callback = null }) {
    if (!list || list.length === 0) return;
    if (!dialog) build();
    items = list;
    opener = element;
    onClose = callback;
    document.body.classList.add('lightbox-open');
    show(Math.min(Math.max(startIndex, 0), list.length - 1));
    dialog.showModal();
}

// Makes the big images of a README open in the lightbox, one image at a time.
// Skips badges and icons (under 120px wide) and images that are already links.
export function enableReadmeZoom(root) {
    const MIN_WIDTH = 120;
    const open = el => openLightbox({ items: [{ src: el.currentSrc || el.src, title: el.alt }], opener: el });

    root.querySelectorAll('img').forEach(el => {
        const mark = () => {
            if (el.naturalWidth < MIN_WIDTH || el.closest('a')) return;
            el.classList.add('zoomable');
            el.tabIndex = 0;
            el.setAttribute('role', 'button');
            el.setAttribute('aria-label', el.alt ? `Enlarge image: ${el.alt}` : 'Enlarge image');
        };
        if (el.complete) mark();
        else el.addEventListener('load', mark, { once: true });
    });

    root.addEventListener('click', e => {
        const el = e.target.closest('img.zoomable');
        if (el) open(el);
    });
    root.addEventListener('keydown', e => {
        const el = e.target.closest && e.target.closest('img.zoomable');
        if (el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(el); }
    });
}
