"""Keep ordinary tests independent of the shared telemetry collector."""

import os


os.environ.setdefault("OTEL_SDK_DISABLED", "true")
