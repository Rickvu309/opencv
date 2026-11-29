#!/bin/zsh
# usage: links.sh <listing-url> <js-regex-source>
agent-browser --headed open "$1" >/dev/null 2>&1
agent-browser wait 9000 >/dev/null 2>&1
agent-browser eval "JSON.stringify([...new Set(Array.from(document.querySelectorAll('a[href]')).map(a=>a.href.split('?')[0].split('#')[0]).filter(h=>/$2/.test(h)))])" 2>&1
