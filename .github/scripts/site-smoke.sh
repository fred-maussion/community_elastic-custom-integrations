#!/usr/bin/env bash
# Smoke test of a built Hugo site (default: pages/public). Static checks only: no network, no browser.
# Catches what a bad push would break: a page missing, a script or stylesheet that does not exist,
# a JavaScript syntax error, a relative import that points nowhere, an unrendered template tag.
set -euo pipefail
SITE="${1:-pages/public}"
fail=0
err() { echo "::error::$*"; fail=1; }

for page in index.html browse/index.html integration/index.html; do
  [[ -s "$SITE/$page" ]] || err "missing or empty page: $page"
done

# Every local script / stylesheet referenced by the home page must exist.
# (The minified HTML may have no quotes around attribute values.)
while IFS= read -r ref; do
  [[ "$ref" == http* && "$ref" != *community_elastic-custom-integrations* ]] && continue
  path="${ref#*community_elastic-custom-integrations/}"; path="${path#/}"; path="${path%%\?*}"
  [[ -e "$SITE/$path" ]] || err "index.html references a missing file: $ref"
done < <(grep -o -E '(src|href)=("[^"]+"|[^ >]+)' "$SITE/index.html" | sed -E 's/^(src|href)=//; s/^"//; s/"$//' | grep -E '\.(js|css|svg|png)(\?[^ ]*)?$' || true)

# Unrendered Hugo/template markers in the output.
if grep -r -l -E '\{\{|\}\}' "$SITE" --include=*.html >/dev/null 2>&1; then
  grep -r -l -E '\{\{|\}\}' "$SITE" --include=*.html | while read -r f; do err "unrendered template tag in $f"; done
fi

# JavaScript: syntax of every module, and every relative import must resolve.
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
while IFS= read -r js; do
  cp "$js" "$tmp/check.mjs"
  node --check "$tmp/check.mjs" 2>"$tmp/out" || { err "syntax error in $js: $(head -3 "$tmp/out" | tr '\n' ' ')"; continue; }
  dir="$(dirname "$js")"
  while IFS= read -r imp; do
    [[ -e "$dir/$imp" ]] || err "$js imports a missing file: $imp"
  done < <(grep -o -E "from '\./[^']+'|import\('\./[^']+'\)|from \"\./[^\"]+\"" "$js" | grep -o -E "\./[^'\"]+" || true)
done < <(find "$SITE/js" -name '*.js' 2>/dev/null)

[[ -d "$SITE/js" ]] || err "no js directory in the build"
[[ $fail -eq 0 ]] && echo "Site smoke test passed" || { echo "Site smoke test FAILED"; exit 1; }
