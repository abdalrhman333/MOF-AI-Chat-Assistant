"""Run the frontend suite as part of the one test command.

The frontend tests are JavaScript, because the thing under test is
JavaScript and testing it through a Python approximation would be testing
the approximation. But a suite nobody runs is a suite that rots, so `pytest`
runs them too — one command still covers the whole system.

⚠️ **Skipped, not failed, when node or the install is missing.** The backend
does not need node to build, run or deploy; making it a hard requirement of
the test run would add a dependency that nothing else in the project has.
The skip is loud enough to notice and the CI image has node.

Since 2026-12-08 the UI is a Next.js app, so the suite is Vitest rather than
`node --test`, and it lives beside the app it tests at
`Application/frontend/tests/` instead of in this directory. The reason is
module resolution, not taste: a React test imports `react`, which node finds
by walking up from the test file, and a test two directories above
`node_modules` cannot find it. This file is still the bridge, so `pytest`
remains the one command.
"""
from __future__ import annotations

import os
import shutil
import subprocess
from pathlib import Path

import pytest

APP = Path(__file__).resolve().parents[1] / "Application" / "frontend"
SUITE = APP / "tests"
MODULES = APP / "node_modules"


@pytest.mark.skipif(shutil.which("npm") is None,
                    reason="npm is not installed; the frontend suite needs it")
@pytest.mark.skipif(not MODULES.is_dir(),
                    reason="Application/frontend/node_modules is missing — "
                           "run `npm --prefix Application/frontend ci`")
def test_the_frontend_suite_passes():
    result = subprocess.run(
        ["npm", "run", "--silent", "test"],
        cwd=APP, capture_output=True, text=True,
        encoding="utf-8", errors="replace",
        # Vitest colours its output by default, which turns a failure in the
        # pytest report into a page of escape codes.
        env={**os.environ, "NO_COLOR": "1", "CI": "1"},
        shell=os.name == "nt",
    )
    assert result.returncode == 0, result.stdout + result.stderr


def test_the_frontend_suite_is_where_pytest_thinks_it_is():
    """Otherwise the test above would pass by never running anything —
    a runner with no files to run exits 0."""
    assert SUITE.is_dir()
    assert list(SUITE.glob("*.test.ts*")), "no frontend test files found"


def test_the_ui_is_not_served_from_a_file_that_no_longer_exists():
    """The single-file build is gone. The API serves the Next.js export, and
    a stale `index.html` beside the app would be dead weight that looks
    authoritative to the next reader."""
    assert not (APP / "index.html").is_file()
