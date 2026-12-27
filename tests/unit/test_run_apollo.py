"""Fail fast when preinstalled runs lack isolated stack settings."""

import os
import subprocess
from pathlib import Path

import pytest


LAUNCHER = Path(__file__).resolve().parents[2] / "scripts" / "run_apollo.sh"


@pytest.mark.parametrize(
    ("extra_arg", "missing_setting", "error"),
    [
        ("--seed", None, "--seed cannot be used"),
        (None, "APOLLO_RUNTIME_DIR", "requires APOLLO_RUNTIME_DIR"),
        (None, "NEO4J_URI", "requires NEO4J_URI"),
        (None, "REDIS_PORT", "requires REDIS_PORT"),
        (None, "MILVUS_PORT", "requires MILVUS_PORT"),
    ],
)
def test_isolated_launcher_checks_before_creating_runtime_directory(
    tmp_path: Path, extra_arg: str | None, missing_setting: str | None, error: str
) -> None:
    runtime_dir = tmp_path / "runtime"
    env = {
        "PATH": os.defpath,
        "APOLLO_RUNTIME_DIR": str(runtime_dir),
        "NEO4J_URI": "bolt://127.0.0.1:47687",
        "REDIS_HOST": "127.0.0.1",
        "REDIS_PORT": "46379",
        "MILVUS_HOST": "127.0.0.1",
        "MILVUS_PORT": "49530",
    }
    if missing_setting:
        del env[missing_setting]

    cmd = ["bash", str(LAUNCHER), "--preinstalled", "--skip-infra"]
    if extra_arg:
        cmd.append(extra_arg)
    result = subprocess.run(cmd, env=env, capture_output=True, text=True, timeout=10)

    assert result.returncode == 1
    assert error in result.stderr
    assert not runtime_dir.exists()
