"""Turn on Supabase Auth's OAuth 2.1 server (with dynamic client registration) in a local stack's config.
Usage: python3 scripts/enable-oauth-server.py <supabase dir>. Handles config.toml and config.jsonc."""

import pathlib
import re
import sys

root = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "supabase")
toml, jsonc = root / "config.toml", root / "config.jsonc"
if jsonc.exists():
    text = jsonc.read_text()
    start = text.index('"oauth_server"')
    block = text[start:text.index("}", start)]
    new = re.sub(r'"enabled":\s*false', '"enabled": true', block)
    new = re.sub(r'"allow_dynamic_registration":\s*false', '"allow_dynamic_registration": true', new)
    jsonc.write_text(text.replace(block, new))
elif toml.exists():
    text = toml.read_text()
    if "[auth.oauth_server]" in text:
        start = text.index("[auth.oauth_server]")
        end = text.find("\n[", start + 1)
        end = len(text) if end == -1 else end
        block = text[start:end]
        new = re.sub(r"(?m)^#?\s*enabled\s*=.*$", "enabled = true", block)
        new = re.sub(r"(?m)^#?\s*allow_dynamic_registration\s*=.*$", "allow_dynamic_registration = true", new)
        text = text.replace(block, new)
    else:
        text += '\n[auth.oauth_server]\nenabled = true\nauthorization_url_path = "/oauth/consent"\nallow_dynamic_registration = true\n'
    toml.write_text(text)
else:
    sys.exit(f"no Supabase config in {root}")
print("OAuth server enabled in", root)
