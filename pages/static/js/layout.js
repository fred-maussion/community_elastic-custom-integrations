// Publishes the header height as the CSS variable --header-height, so that sticky elements
// below the (sticky) header can offset themselves. Kept up to date when the header resizes.
export function trackHeaderHeight() {
    const header = document.querySelector('header');
    if (!header) return;
    const publish = () => document.documentElement.style.setProperty('--header-height', header.offsetHeight + 'px');
    publish();
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(publish).observe(header);
    else window.addEventListener('resize', publish);
}
