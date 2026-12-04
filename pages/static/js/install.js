// "Installation" tab: prerequisites, how to install the package in Kibana, how to add it to an agent policy.
// The steps follow the Elastic documentation:
//   - "Upload an integration to Kibana" (POST /api/fleet/epm/packages with the zip, max 100 MB,
//     privileges integrations-all and fleet-agent-policies-all)
//   - "Add an integration to an Elastic Agent policy" (Integrations, Add <integration>, Configure integration,
//     Where to add this integration?, Save and continue)
//   - Fleet settings: xpack.fleet.registryUrl (kibana.yml)
import { el, copyToClipboard } from './dom.js';
import { markdownToFragment, findPrerequisites } from './readme.js';

const DOCS_UPLOAD = 'https://www.elastic.co/docs/extend/integrations/upload-new-integration';
const DOCS_ADD = 'https://www.elastic.co/docs/reference/fleet/add-integration-to-policy';
const RELEASE_LABELS = { ga: 'GA', beta: 'Beta', experimental: 'Experimental' };
const MAX_STREAMS = 8;

function externalLink(text, href) {
    return el('a', { href, target: '_blank', rel: 'noopener noreferrer', text });
}

function codeBlock(text) {
    const button = el('button', { type: 'button', class: 'install-copy', text: 'Copy', 'aria-label': 'Copy the command' });
    button.addEventListener('click', async () => {
        const ok = await copyToClipboard(text);
        button.textContent = ok ? 'Copied' : 'Press Ctrl+C';
        setTimeout(() => { button.textContent = 'Copy'; }, 1800);
    });
    return el('div', { class: 'install-code' }, button, el('pre', {}, el('code', { text })));
}

function section(title, ...content) {
    return el('section', { class: 'install-section' }, el('h3', { text: title }), ...content);
}

export function renderInstall(panel, pkg, { onOpenReadme = () => {} } = {}) {
    const title = pkg.title || pkg.name;
    const zipPath = typeof pkg.download === 'string' ? pkg.download : `/epr/${pkg.name}/${pkg.name}-${pkg.version}.zip`;
    const zipUrl = `${EPR_URL}${zipPath}`;
    const zipName = zipPath.split('/').pop();

    // --- Prerequisites ---
    const items = [];
    const kibana = pkg.conditions && pkg.conditions.kibana && pkg.conditions.kibana.version;
    if (kibana) items.push(el('li', {}, el('strong', { text: 'Kibana: ' }), kibana));
    const subscription = pkg.conditions && pkg.conditions.elastic && pkg.conditions.elastic.subscription;
    items.push(el('li', {}, el('strong', { text: 'Elastic subscription: ' }), subscription || 'none required'));
    if (pkg.release) items.push(el('li', {}, el('strong', { text: 'Release: ' }), RELEASE_LABELS[pkg.release] || pkg.release));
    const collects = pkg.policy_templates && pkg.policy_templates[0] && pkg.policy_templates[0].description;
    if (collects) items.push(el('li', {}, el('strong', { text: 'What it collects: ' }), collects));
    items.push(el('li', {},
        el('strong', { text: 'Your Kibana role: ' }),
        'the All privilege for Fleet and Integrations (and for Agent policies if sub-feature privileges are customized). ',
        'The upload API needs integrations-all and fleet-agent-policies-all.'));
    items.push(el('li', {}, el('strong', { text: 'An Elastic Agent ' }), 'enrolled in Fleet, to collect the data.'));
    // Placeholder for the vendor side. setReadme() replaces it by the prerequisites section of the README when there is one.
    const readmeButton = el('button', { type: 'button', class: 'install-link', text: 'README' });
    readmeButton.addEventListener('click', onOpenReadme);
    const vendorItem = el('li', {},
        el('strong', { text: 'Access to the vendor service: ' }),
        'the account, permissions and credentials it needs are described in the ', readmeButton, ' (Details tab).');
    items.push(vendorItem);
    const beforeYouStart = el('ul', { class: 'install-list' }, items);

    // --- Install the package ---
    const command = [
        `curl -fLO '${zipUrl}'`,
        '',
        'curl -XPOST \\',
        "  -H 'content-type: application/zip' \\",
        "  -H 'kbn-xsrf: true' \\",
        '  https://your.kibana.host/api/fleet/epm/packages \\',
        '  -u {username}:{password} \\',
        `  --data-binary @${zipName}`
    ].join('\n');

    const registryAlternative = el('details', { class: 'install-alt' },
        el('summary', { text: 'Self-managed Kibana: use this registry instead of uploading' }),
        el('p', {}, 'Set ', el('code', { text: 'xpack.fleet.registryUrl' }), ' in ', el('code', { text: 'kibana.yml' }),
            ' to ', el('code', { text: EPR_URL }), '. Kibana then reads its integrations from this registry instead of the default one. ',
            'This is not available on Elastic Cloud, where the Fleet settings are already configured.'));

    // --- Add to an agent policy ---
    const steps = el('ol', { class: 'install-steps' },
        el('li', {}, 'In Kibana, open ', el('strong', { text: 'Integrations' }), ' (navigation menu or global search) and select ', el('strong', { text: title }), '.'),
        el('li', {}, 'Open the ', el('strong', { text: `Add ${title}` }), ' page. On Kibana 9.0 to 9.5 the integration opens on its Overview page: select ', el('strong', { text: `Add ${title}` }), '.'),
        el('li', {}, 'In ', el('strong', { text: 'Configure integration' }), ', set the options of the integration (they are described in the README).'),
        el('li', {}, 'In ', el('strong', { text: 'Where to add this integration?' }), ', select ', el('strong', { text: 'New hosts' }),
            ' to create an agent policy, or ', el('strong', { text: 'Existing hosts' }), ' and pick one or more agent policies.'),
        el('li', {}, 'Select ', el('strong', { text: 'Save and continue' }), '. If no Elastic Agent is enrolled in the policy yet, add one when Kibana asks.'));

    // --- Check the data ---
    const streams = (pkg.data_streams || []).map(ds => `${ds.type}-${ds.dataset}-*`);
    const checkChildren = [el('p', {}, 'The data goes to these data streams. Look for them in Discover:')];
    if (streams.length) {
        const list = el('ul', { class: 'install-streams' }, streams.slice(0, MAX_STREAMS).map(s => el('li', {}, el('code', { text: s }))));
        if (streams.length > MAX_STREAMS) list.append(el('li', { text: `and ${streams.length - MAX_STREAMS} more` }));
        checkChildren.push(list);
    } else {
        checkChildren.push(el('p', { class: 'install-muted', text: 'This package does not declare any data stream (it may only ship dashboards or inputs).' }));
    }

    panel.replaceChildren(
        section('Before you start', beforeYouStart),
        section('1. Install the package in Kibana',
            el('p', {}, 'Download the package, then upload it with the Fleet API. Use the URL of your Kibana, on Elastic Cloud or self-managed. ',
                'To authenticate with an API key, send ', el('code', { text: "-H 'Authorization: ApiKey <key>'" }), ' instead of ', el('code', { text: '-u' }), '.'),
            codeBlock(command),
            el('p', { class: 'install-actions' },
                el('a', { href: zipUrl, class: 'btn-download install-download', download: '', text: `Download ${zipName}` })),
            el('p', { class: 'install-muted' }, 'Archives up to 100 MB are accepted. Reference: ', externalLink('Upload an integration to Kibana', DOCS_UPLOAD), '.'),
            registryAlternative),
        section('2. Add it to an agent policy', steps,
            el('p', { class: 'install-muted' }, 'Reference: ', externalLink('Add an integration to an Elastic Agent policy', DOCS_ADD), '.')),
        section('3. Check that data arrives', ...checkChildren)
    );

    return {
        // Called with the README text once it is loaded (never called when the README cannot be loaded: the placeholder stays).
        setReadme(markdown) {
            const found = findPrerequisites(markdown);
            const fragment = found ? markdownToFragment(found.markdown) : null;
            if (!found || !fragment) return false;
            vendorItem.remove();
            const body = el('div', { class: 'readme-container install-vendor-body' });
            body.append(fragment);
            beforeYouStart.after(el('div', { class: 'install-vendor' },
                el('h4', { text: 'On the vendor side' }),
                body,
                el('p', { class: 'install-muted' }, 'Taken from the section "', found.title, '" of the ',
                    el('button', { type: 'button', class: 'install-link', text: 'README', onclick: onOpenReadme }), '.')));
            return true;
        }
    };
}
