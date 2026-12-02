// Tabs of the detail page: Details, Installation, Version history.
// The selected tab is kept in the URL (?tab=install), so a tab can be shared. Arrow keys, Home and End move between tabs.
import { el } from './dom.js';

/**
 * @param {{id: string, label: string}[]} tabs  panels must exist as #panel-<id>
 * @param {{ initial?: string, onShow?: (id: string, firstTime: boolean) => void }} options
 */
export function createTabs(tabs, { initial = tabs[0].id, onShow = () => {} } = {}) {
    const list = el('div', { class: 'detail-tabs', role: 'tablist', 'aria-label': 'Integration sections' });
    const buttons = new Map();
    const shown = new Set();

    tabs.forEach(tab => {
        const button = el('button', {
            type: 'button', class: 'detail-tab', id: `tab-${tab.id}`, role: 'tab',
            'aria-controls': `panel-${tab.id}`, text: tab.label
        });
        button.dataset.tab = tab.id;
        buttons.set(tab.id, button);
        list.append(button);
    });

    function select(id, { focus = false, updateUrl = true } = {}) {
        if (!buttons.has(id)) id = tabs[0].id;
        tabs.forEach(tab => {
            const active = tab.id === id;
            const button = buttons.get(tab.id);
            button.setAttribute('aria-selected', String(active));
            button.tabIndex = active ? 0 : -1;
            const panel = document.getElementById(`panel-${tab.id}`);
            if (panel) panel.hidden = !active;
        });
        if (focus) buttons.get(id).focus();
        if (updateUrl) {
            const url = new URL(window.location.href);
            if (id === tabs[0].id) url.searchParams.delete('tab');
            else url.searchParams.set('tab', id);
            history.replaceState(null, '', url);
        }
        const firstTime = !shown.has(id);
        shown.add(id);
        onShow(id, firstTime);
    }

    list.addEventListener('click', e => {
        const button = e.target.closest('[role="tab"]');
        if (button) select(button.dataset.tab);
    });
    list.addEventListener('keydown', e => {
        const current = tabs.findIndex(tab => buttons.get(tab.id).getAttribute('aria-selected') === 'true');
        let next = null;
        if (e.key === 'ArrowRight') next = (current + 1) % tabs.length;
        else if (e.key === 'ArrowLeft') next = (current - 1 + tabs.length) % tabs.length;
        else if (e.key === 'Home') next = 0;
        else if (e.key === 'End') next = tabs.length - 1;
        if (next === null) return;
        e.preventDefault();
        select(tabs[next].id, { focus: true });
    });

    return { element: list, select, initial };
}
