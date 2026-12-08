"""`pipeline/` must not import `Application/`, because the image cannot.

The three packages are separate processes with different database
privileges: `pipeline/` builds the knowledge base as `spm_admin`,
`Application/` serves it as the SELECT-only `spm_app`. The Dockerfile
encodes that — the `pipeline` target copies `pipeline/` and nothing else.

So an import reaching from the pipeline into the application is not a
style question. It is a stage that passes every test on a developer's
machine, where the whole repository is importable, and fails in the
container, where it is not.

That is not hypothetical. `classify.py` imported `build_llm` from
`Application.backend.answer` behind a lazy `if llm is None:` branch. Every
unit test injected a client, so the branch never ran; the daily pipeline
had no unclassified documents, so the stage reported nothing to do. It
surfaced on 2026-11-12, on the first new document since the image was
built:

    "stage": "classify", "ok": false,
    "error": "ModuleNotFoundError: No module named 'Application'"

These tests read the source rather than importing it, so they fail for a
lazy import inside a function body too — which is exactly where the last
one hid.
"""
from __future__ import annotations

import ast
import pathlib

import pytest

ROOT = pathlib.Path(__file__).resolve().parents[1]
PIPELINE = ROOT / "pipeline"


def modules(package: pathlib.Path):
    return sorted(p for p in package.glob("*.py") if p.name != "__init__.py")


def imported_names(path: pathlib.Path) -> set[str]:
    """Every module name imported, including inside functions.

    `ast` walks the whole tree, so a deferred import in a branch counts —
    the kind that unit tests with an injected dependency never execute.
    """
    tree = ast.parse(path.read_text(encoding="utf-8"))
    found: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            found.update(alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module and not node.level:
            found.add(node.module)
    return found


@pytest.mark.parametrize("path", modules(PIPELINE), ids=lambda p: p.name)
def test_no_pipeline_module_imports_the_application(path):
    """⚠️ The image has no `Application/`. An import of it here is a
    container-only failure, invisible to every test that injects."""
    offenders = {n for n in imported_names(path)
                 if n == "Application" or n.startswith("Application.")}
    assert not offenders


@pytest.mark.parametrize("path", modules(PIPELINE), ids=lambda p: p.name)
def test_no_pipeline_module_imports_the_evaluation_harness(path):
    """Same reasoning: `evaluation/` is not in the image either, and the
    thing that judges the knowledge base has no business being imported by
    the thing that builds it."""
    offenders = {n for n in imported_names(path)
                 if n == "evaluation" or n.startswith("evaluation.")}
    assert not offenders


def dockerfile_stages():
    """Every `FROM … AS <name>` stage, mapped to the lines it owns.

    ⚠️ Parsed properly rather than split on the two stage headers this test
    used to know about. That shortcut read everything between
    `FROM base AS pipeline` and `FROM base AS app` as the pipeline's, so
    adding the `ui` stage between them in 2026-12 attributed the frontend's
    COPY lines to the pipeline image and failed this test for a reason that
    was not true. A stage list cannot be wrong that way.
    """
    stages: dict[str, list[str]] = {}
    current: list[str] | None = None
    for line in (ROOT / "Dockerfile").read_text(encoding="utf-8").splitlines():
        stripped = line.strip()
        if stripped.startswith("FROM ") and " AS " in stripped:
            current = stages.setdefault(stripped.rsplit(" AS ", 1)[1].strip(), [])
            continue
        if current is not None:
            current.append(stripped)
    return stages


def test_the_pipeline_image_copies_only_the_pipeline():
    """The claim the tests above rest on. If the Dockerfile ever starts
    copying `Application/` into the pipeline target, these tests are
    enforcing a rule that no longer exists and should be revisited
    deliberately rather than left passing by accident."""
    stages = dockerfile_stages()
    assert "pipeline" in stages, sorted(stages)
    copied = [line for line in stages["pipeline"] if line.startswith("COPY")]
    assert copied == ["COPY pipeline/ ./pipeline/"], copied


def test_the_frontend_build_stage_ships_no_node_to_the_runtime_image():
    """The UI is built by a node stage and served by FastAPI, so the image
    that actually runs must stay a Python one. A `FROM node…` as the app
    target would put a Node runtime, and its whole dependency tree, into
    the container that faces users for no reason at all."""
    text = (ROOT / "Dockerfile").read_text(encoding="utf-8")
    app_header = [line for line in text.splitlines()
                  if line.strip().startswith("FROM ") and line.strip().endswith(" AS app")]
    assert app_header == ["FROM base AS app"], app_header
    # The built export is copied in from the ui stage, not rebuilt here.
    assert "COPY --from=ui /ui/out/ ./Application/frontend/out/" in text


def test_build_llm_lives_in_the_pipeline_package():
    """Where it has to be for `classify` to construct a client in the
    container. The application re-exports it, so this is not a statement
    about who may *use* it."""
    from pipeline.llm_client import build_llm as from_pipeline

    from Application.backend.answer import build_llm as from_application

    assert from_application is from_pipeline
