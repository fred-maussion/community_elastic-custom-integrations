# Community Elastic Custom Integrations

**Integrations for Elastic, built by the community, for the community.**

Elastic ships hundreds of integrations, but there is always one more tool, API or feed that nobody has covered yet. This repository is where we build those missing pieces together: [Elastic integrations](https://www.elastic.co/docs/reference/integrations) for the products, clouds and threat feeds that matter to you, shared openly so that nobody has to write them twice.

Browse what exists on the website: **https://fred-maussion.github.io/community_elastic-custom-integrations/**

> This is a community project. It is **not an official Elastic product and not supported by Elastic**. Packages are provided as is, so test them before you use them in production.

## Why this repository

- **Fill the gaps.** Cover the sources that Elastic does not ship, from cloud providers to threat intelligence feeds.
- **Share the work.** One good integration saves every team the same weeks of effort.
- **Learn in the open.** Every package is a worked example of Elastic's package format, CEL inputs, ingest pipelines, dashboards and detection rules.

## Use a package

Every top-level folder with a `manifest.yml` is a package. Its `docs/README.md` explains what it collects, which permissions it needs and how to configure it.

1. Download the zip from the [releases page](../../releases). Tags look like `<package>-v<version>`.
2. In Kibana, open **Fleet** and upload the package, or copy it to your own Elastic Package Registry.
3. Add the integration to an agent policy and fill in the credentials.

Something does not work? [Open an issue](../../issues/new) with the package name and version, what you expected and what happened. Remove any secret or personal data first.

## Take part

All contributions are welcome, whatever your level.

| You want to... | Do this |
|---|---|
| Ask for an integration | Open an issue with the product, a link to its API or log documentation, and the use case. |
| Report a bug | Open an issue with the package name, version and the log or error. |
| Improve a package | Fork, change, open a pull request. Small fixes are welcome. |
| Add a new integration | Open an issue first so we can agree on the scope, then send a pull request. |
| Review | Read open pull requests and leave comments. Reviews are as valuable as code. |

New to Elastic integrations? Start with the official guide, [Build a new integration](https://www.elastic.co/docs/extend/integrations/build-new-integration).

### Before you open a pull request

You need Git, Go, [`elastic-package`](https://github.com/elastic/elastic-package) and Docker. Then, from the package folder:

```bash
elastic-package format
elastic-package lint
elastic-package check
elastic-package test pipeline
elastic-package test system   # needs Docker and an Elastic stack
```

Our house rules:

- **One package per pull request.**
- **Synthetic test data only.** Use documentation IP addresses (RFC 5737), `example.*` domains and fake credentials. Never commit real data, tokens or customer information.
- **Keep the changelog up to date.** Add an entry for each version, with a link to your pull request in this repository.
- **Declare the right licence.** The licence in `manifest.yml` must match `LICENSE.txt`.
- **Say what you could not test.** If a part needs a real account or device, tell the reviewers.

Continuous integration runs lint, checks and tests on the packages you changed. Draft pull requests skip the expensive stack tests until you mark them ready.

### Be kind

We follow the [Contributor Covenant](https://www.contributor-covenant.org/version/2/1/code_of_conduct/). Be respectful, assume good intent, and help newcomers.

## How releases work

When a pull request that changes a package version is merged into `main`, the package is built, released on GitHub and deployed to the community Package Registry. To publish a change, bump `version` in `manifest.yml` and add a `changelog.yml` entry.

## Maintainers

The project is maintained by volunteers. Response times vary, and a polite reminder on an issue is always fine. Want to help maintain it? Say so in an issue.

## Licence

Each package carries its own licence in its `LICENSE.txt`. Unless a package says otherwise, contributions are made under that licence.
