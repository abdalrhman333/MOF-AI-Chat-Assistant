"""The browser-side protections, and the two ways they rot.

They rot quietly. Nobody notices a missing `Content-Security-Policy` the
way they notice a missing route, and a policy that has silently relaxed
into `'unsafe-inline'` looks exactly like one that has not. So these tests
assert the *shape* of the policy, not merely its presence:

  * the page's own inline scripts are named by hash, and
  * `'unsafe-inline'` is not in `script-src`, at any point, for any reason.

The second is the one that matters. Adding it is the obvious fix the first
time a build changes and the page goes blank, and it would undo most of
what the header is for.
"""
from __future__ import annotations

import dataclasses
import pathlib

import pytest
from fastapi.testclient import TestClient

from Application.backend.api import app as api_app
from Application.backend.api import security
from pipeline.config import get_settings

SETTINGS = get_settings()


@pytest.fixture
def client(monkeypatch):
    settings = dataclasses.replace(
        SETTINGS,
        api=dataclasses.replace(SETTINGS.api, auth_mode="dev_fixed",
                                dev_username="noura.alharbi"))
    monkeypatch.setattr(api_app, "SETTINGS", settings)
    return TestClient(api_app.app)


# --------------------------------------------------------------------------
# On the wire
# --------------------------------------------------------------------------

def test_every_response_carries_the_base_headers(client):
    response = client.get("/health")
    for name, value in security.BASE_HEADERS.items():
        assert response.headers[name] == value


def test_a_refusal_carries_them_too(client):
    """The response nobody remembers to check is the error one."""
    response = client.get("/api/no-such-route")
    assert response.status_code == 404
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert "Content-Security-Policy" in response.headers


def test_the_page_has_a_policy(client):
    response = client.get("/")
    assert "Content-Security-Policy" in response.headers


def test_the_api_docs_are_exempt(client):
    """Swagger loads from a CDN; letting it in would widen every page."""
    response = client.get("/docs")
    assert "Content-Security-Policy" not in response.headers
    # ...but not exempt from the rest.
    assert response.headers["X-Frame-Options"] == "DENY"


def test_hsts_only_over_tls(client):
    assert "Strict-Transport-Security" not in client.get("/health").headers
    forwarded = client.get("/health", headers={"X-Forwarded-Proto": "https"})
    assert forwarded.headers["Strict-Transport-Security"] == security.HSTS


# --------------------------------------------------------------------------
# The policy itself
# --------------------------------------------------------------------------

def test_script_src_never_allows_inline():
    policy = security.content_security_policy(("'sha256-abc='",))
    script = next(part for part in policy.split("; ")
                  if part.startswith("script-src"))
    assert "'unsafe-inline'" not in script
    assert "'unsafe-eval'" not in script
    assert "'sha256-abc='" in script


def test_the_page_cannot_be_framed_or_phone_home():
    policy = security.content_security_policy()
    assert "frame-ancestors 'none'" in policy
    assert "connect-src 'self'" in policy
    assert "object-src 'none'" in policy


def test_hashes_are_read_from_the_built_page(tmp_path: pathlib.Path):
    page = tmp_path / "index.html"
    page.write_text(
        '<html><head>'
        '<script src="/_next/a.js"></script>'
        '<script>self.__next_f.push([1,"x"])</script>'
        '</head></html>', encoding="utf-8")
    hashes = security.inline_script_hashes(page)
    # The one with a src is already covered by 'self' and is not hashed.
    assert len(hashes) == 1
    assert hashes[0].startswith("'sha256-")


def test_a_changed_page_changes_the_hash(tmp_path: pathlib.Path):
    """What makes this honest: edit the page, and the old policy stops
    admitting it, rather than admitting whatever arrives."""
    first, second = tmp_path / "a.html", tmp_path / "b.html"
    first.write_text("<script>one()</script>", encoding="utf-8")
    second.write_text("<script>two()</script>", encoding="utf-8")
    assert security.inline_script_hashes(first) != \
        security.inline_script_hashes(second)


def test_an_unbuilt_export_fails_closed(tmp_path: pathlib.Path):
    """No file must mean no hashes -- never a permissive policy."""
    hashes = security.inline_script_hashes(tmp_path / "missing.html")
    assert hashes == ()
    policy = security.content_security_policy(hashes)
    script = next(part for part in policy.split("; ")
                  if part.startswith("script-src"))
    assert script == "script-src 'self'"


def test_duplicate_inline_scripts_are_listed_once(tmp_path: pathlib.Path):
    page = tmp_path / "index.html"
    page.write_text("<script>same()</script><script>same()</script>",
                    encoding="utf-8")
    assert len(security.inline_script_hashes(page)) == 1
