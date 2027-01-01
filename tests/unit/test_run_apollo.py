"""Check isolated startup before any service can consume proposals."""

import os
import runpy
import shutil
import subprocess
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest


LAUNCHER = Path(__file__).resolve().parents[2] / "scripts" / "run_apollo.sh"
ONTOLOGY = LAUNCHER.with_name("ensure_isolated_ontology.py")


def isolated_env(runtime_dir: Path) -> dict[str, str]:
    return {
        "PATH": os.defpath,
        "APOLLO_RUNTIME_DIR": str(runtime_dir),
        "NEO4J_URI": "bolt://127.0.0.1:47687",
        "NEO4J_PASSWORD": "test-only",
        "REDIS_HOST": "127.0.0.1",
        "REDIS_PORT": "46379",
        "MILVUS_HOST": "127.0.0.1",
        "MILVUS_PORT": "49530",
    }


@pytest.mark.parametrize(
    ("extra_arg", "missing_setting", "error"),
    [
        ("--seed", None, "--seed cannot be used"),
        (None, "APOLLO_RUNTIME_DIR", "requires APOLLO_RUNTIME_DIR"),
        (None, "NEO4J_URI", "requires NEO4J_URI"),
        (None, "NEO4J_PASSWORD", "requires NEO4J_PASSWORD"),
        (None, "REDIS_PORT", "requires REDIS_PORT"),
        (None, "MILVUS_PORT", "requires MILVUS_PORT"),
    ],
)
def test_isolated_launcher_checks_before_creating_runtime_directory(
    tmp_path: Path, extra_arg: str | None, missing_setting: str | None, error: str
) -> None:
    runtime_dir = tmp_path / "runtime"
    env = isolated_env(runtime_dir)
    if missing_setting:
        del env[missing_setting]

    cmd = ["bash", str(LAUNCHER), "--preinstalled", "--skip-infra"]
    if extra_arg:
        cmd.append(extra_arg)
    result = subprocess.run(cmd, env=env, capture_output=True, text=True, timeout=10)

    assert result.returncode == 1
    assert error in result.stderr
    assert not runtime_dir.exists()


def test_failed_ontology_check_stops_before_services(tmp_path: Path) -> None:
    scripts = tmp_path / "apollo/scripts"
    (scripts / "lib").mkdir(parents=True)
    shutil.copy(LAUNCHER, scripts)
    shutil.copy(LAUNCHER.parent / "lib/common.sh", scripts / "lib")
    for path in (
        "sophia/.venv/bin/python",
        "hermes/.venv/bin/python",
        "apollo/.venv/bin/apollo-api",
        "apollo/webapp/node_modules/.bin/vite",
    ):
        executable = tmp_path / path
        executable.parent.mkdir(parents=True)
        executable.write_text(
            '#!/bin/sh\necho "$1" >> "$APOLLO_RUNTIME_DIR/calls"\nexit 7\n'
        )
        executable.chmod(0o755)

    runtime = tmp_path / "runtime"
    result = subprocess.run(
        ["bash", str(scripts / LAUNCHER.name), "--preinstalled", "--skip-infra", "-d"],
        env=isolated_env(runtime),
        capture_output=True,
        timeout=10,
    )
    assert result.returncode == 7
    assert (runtime / "calls").read_text().splitlines() == [
        str(scripts / ONTOLOGY.name)
    ]
    assert not list(runtime.glob("*.pid"))


@pytest.mark.parametrize("initial", ["empty", "partial", "complete", "failed"])
def test_isolated_ontology_initialization(
    monkeypatch: pytest.MonkeyPatch, initial: str
) -> None:
    parents = {"entity": "node", "node": "root"}
    complete = list(parents.items())
    existing = {"partial": complete[:1], "complete": complete}.get(initial, [])
    foundry = MagicMock(TYPE_PARENTS=parents)
    client = foundry.HCGClient.return_value.__enter__.return_value
    session = client.driver.session.return_value.__enter__.return_value
    session.run.side_effect = [existing, [] if initial == "failed" else complete]
    config = SimpleNamespace(user="test", password="test-only")
    neo4j_config = MagicMock(return_value=config)
    monkeypatch.setitem(sys.modules, "logos_hcg", foundry)
    monkeypatch.setitem(
        sys.modules, "logos_config", SimpleNamespace(Neo4jConfig=neo4j_config)
    )
    uri = "bolt://127.0.0.1:47687"
    monkeypatch.setenv("NEO4J_URI", uri)
    monkeypatch.setenv("NEO4J_PASSWORD", config.password)
    if initial == "failed":
        with pytest.raises(RuntimeError, match="Incomplete"):
            runpy.run_path(str(ONTOLOGY), run_name="__main__")
    else:
        runpy.run_path(str(ONTOLOGY), run_name="__main__")
    neo4j_config.assert_called_once_with(password=config.password)
    foundry.HCGClient.assert_called_once_with(uri, config.user, config.password)
    if initial == "complete":
        foundry.HCGSeeder.assert_not_called()
    else:
        foundry.HCGSeeder.assert_called_once_with(client)
        foundry.HCGSeeder.return_value.seed_type_definitions.assert_called_once_with()
    foundry.HCGSeeder.return_value.clear.assert_not_called()
    foundry.HCGSeeder.return_value.seed_demo_scenario.assert_not_called()
