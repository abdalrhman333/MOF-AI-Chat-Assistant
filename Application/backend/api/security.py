"""Response headers that tell the browser what this page is allowed to do.

Everything else in this layer defends the *API*: who you are, what you may
read, how fast you may ask. These headers defend the *page* — the part that
runs on the user's machine, where none of our Python can reach.

Five things they stop, each one a real class of attack rather than a box on
a checklist:

  * **Content-Security-Policy** — if script ever gets into the page (a
    reflected value, a compromised dependency), the browser refuses to run
    it, because it is not one of the scripts we shipped.
  * **X-Frame-Options / frame-ancestors** — nobody can put this site in an
    invisible frame over their own page and harvest the clicks. The session
    cookie makes that worth someone's time.
  * **X-Content-Type-Options** — the browser must believe the Content-Type
    we send instead of sniffing the bytes and deciding an upload is script.
  * **Referrer-Policy** — a project code in a URL does not leak to any
    other site in a Referer header.
  * **Strict-Transport-Security** — once seen over TLS, never speak plain
    HTTP to this host again.

**Why the policy is built from hashes.** The Next.js export carries a
handful of inline `<script>` blocks holding the page's own start-up data.
A policy of `'unsafe-inline'` would admit those *and* every injected script
there will ever be, which is most of the protection gone. A nonce cannot
work either: the HTML is a file on disk, written at build time, and a nonce
must differ per response. So the policy names the exact scripts by their
SHA-256 — the browser runs those and nothing else. They are read once at
startup from the built `index.html`, so a new build is picked up by a
restart and never drifts from what is actually served.

**/docs is exempt from the policy.** Swagger UI loads its own assets from a
CDN and runs inline script of its own. The alternatives were to let the CDN
into the policy for every page, or to lose the API docs; exempting one
developer-facing route is the narrower hole. The other headers still apply
to it.
"""
from __future__ import annotations

import base64
import hashlib
import logging
import pathlib
import re

log = logging.getLogger("enjaz.api.security")

# A <script> with no src= is an inline block, and its exact text is what the
# browser hashes. DOTALL because the blocks contain newlines; non-greedy so
# two blocks do not become one.
_INLINE = re.compile(
    rb"<script(?![^>]*\ssrc=)[^>]*>(.*?)</script>",
    re.DOTALL | re.IGNORECASE,
)

# Swagger UI and friends. Prefixes, so the docs' own assets go with them.
CSP_EXEMPT = ("/docs", "/redoc", "/openapi.json")


def inline_script_hashes(html: pathlib.Path) -> tuple[str, ...]:
    """The CSP source list for the inline scripts in a built page.

    An unbuilt or unreadable export yields nothing rather than raising: the
    page is already a 404 in that case, and a policy with no hashes is the
    strict one. Never the other way round — a failure here must not quietly
    produce a permissive policy.
    """
    try:
        markup = html.read_bytes()
    except OSError:
        return ()
    hashes = []
    for block in _INLINE.findall(markup):
        digest = base64.b64encode(hashlib.sha256(block).digest()).decode()
        source = f"'sha256-{digest}'"
        if source not in hashes:
            hashes.append(source)
    return tuple(hashes)


def content_security_policy(script_hashes: tuple[str, ...] = ()) -> str:
    """The policy, with the page's own inline scripts named by hash.

    `style-src` keeps `'unsafe-inline'`: React writes inline `style`
    attributes for a handful of layout values, and an attribute cannot
    carry a hash. The risk is an attacker restyling the page, not running
    code in it, which is the trade every site using React makes.
    """
    script = " ".join(("'self'", *script_hashes))
    return "; ".join((
        "default-src 'self'",
        f"script-src {script}",
        "style-src 'self' 'unsafe-inline'",
        # data: for the inlined SVG icons; the logo and fonts are files.
        "img-src 'self' data:",
        "font-src 'self'",
        # The API is same-origin. Nothing here may call anywhere else --
        # which is also what stops injected script posting data out.
        "connect-src 'self'",
        "frame-ancestors 'none'",
        "form-action 'self'",
        "base-uri 'self'",
        "object-src 'none'",
    ))


# Sent with every response, API answers included. Cheap, and a JSON body
# served as text/html by a sniffing browser is exactly the sort of thing
# nosniff exists for.
BASE_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    # frame-ancestors supersedes this for modern browsers; it is here for
    # the ones that never implemented it.
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
}

# Two years, the usual preload-list minimum. Only ever sent over TLS: on
# plain HTTP a browser ignores it, and sending it there would be a claim we
# cannot keep on a developer's localhost.
HSTS = "max-age=63072000; includeSubDomains"


def is_secure(scheme: str, forwarded_proto: str | None) -> bool:
    """Whether the browser reached us over TLS.

    Behind a proxy the request arrives as plain HTTP, so the proxy's
    `X-Forwarded-Proto` is the only thing that knows. It is trusted here
    for one purpose -- deciding whether to *add* a header that makes the
    connection stricter. The worst a forged value can do is turn HSTS on.
    """
    if (forwarded_proto or "").split(",")[0].strip().lower() == "https":
        return True
    return scheme == "https"


def headers_for(path: str, *, secure: bool,
                script_hashes: tuple[str, ...] = ()) -> dict[str, str]:
    """Every security header this response should carry."""
    headers = dict(BASE_HEADERS)
    if not path.startswith(CSP_EXEMPT):
        headers["Content-Security-Policy"] = content_security_policy(
            script_hashes)
    if secure:
        headers["Strict-Transport-Security"] = HSTS
    return headers
