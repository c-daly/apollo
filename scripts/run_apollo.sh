#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORKSPACE_ROOT="$(cd "${PROJECT_ROOT}/.." && pwd)"
LOGOS_ROOT="${WORKSPACE_ROOT}/logos"
HERMES_ROOT="${WORKSPACE_ROOT}/hermes"
SOPHIA_ROOT="${WORKSPACE_ROOT}/sophia"
DOCKER_COMPOSE_FILE="${LOGOS_ROOT}/infra/docker-compose.hcg.dev.yml"
CONFIG_FILE="${PROJECT_ROOT}/config.yaml"

# Import common library
source "${PROJECT_ROOT}/scripts/lib/common.sh"

DETACH=false
SEED_DATA=false
PREINSTALLED=false
SKIP_INFRA=false
for arg in "$@"; do
  case $arg in
    -d|--detach)
      DETACH=true
      ;;
    --seed)
      SEED_DATA=true
      ;;
    --preinstalled)
      PREINSTALLED=true
      ;;
    --skip-infra)
      SKIP_INFRA=true
      ;;
  esac
done

ISOLATED=false
if [ "$PREINSTALLED" = true ] && [ "$SKIP_INFRA" = true ]; then
    ISOLATED=true
    if [ "$SEED_DATA" = true ]; then
        log_error "--seed cannot be used with --preinstalled --skip-infra."
        exit 1
    fi
    for setting in APOLLO_RUNTIME_DIR NEO4J_URI NEO4J_PASSWORD REDIS_HOST REDIS_PORT MILVUS_HOST MILVUS_PORT; do
        if [[ -z "${!setting:-}" ]]; then
            log_error "--preinstalled --skip-infra requires ${setting} to be set."
            exit 1
        fi
    done
    export PYTHON_DOTENV_DISABLED=true
    export SEED_PICK_AND_PLACE_DATA=false
    export CLEAR_BEFORE_SEED=false
elif [[ -f "${PROJECT_ROOT}/.env" ]]; then
    log_info "Sourcing .env file..."
    set -a
    source "${PROJECT_ROOT}/.env"
    set +a
fi

APOLLO_RUNTIME_DIR="${APOLLO_RUNTIME_DIR:-/tmp}"
mkdir -p "${APOLLO_RUNTIME_DIR}"
APOLLO_RUNTIME_DIR="$(cd "${APOLLO_RUNTIME_DIR}" && pwd -P)"
if [ "$ISOLATED" = true ] && [[ "${APOLLO_RUNTIME_DIR}" == "$(cd /tmp && pwd -P)" || "${APOLLO_RUNTIME_DIR}" == / ]]; then
    log_error "APOLLO_RUNTIME_DIR must be a dedicated directory for this stack."
    exit 1
fi
APOLLO_API_PID_FILE="${APOLLO_RUNTIME_DIR}/apollo-api.pid"
APOLLO_WEB_PID_FILE="${APOLLO_RUNTIME_DIR}/apollo-web.pid"
HERMES_PID_FILE="${APOLLO_RUNTIME_DIR}/hermes.pid"
SOPHIA_PID_FILE="${APOLLO_RUNTIME_DIR}/sophia.pid"
APOLLO_API_LOG="${APOLLO_RUNTIME_DIR}/apollo-api.log"
APOLLO_WEB_LOG="${APOLLO_RUNTIME_DIR}/apollo-webapp.log"
HERMES_LOG="${APOLLO_RUNTIME_DIR}/hermes.log"
SOPHIA_LOG="${APOLLO_RUNTIME_DIR}/sophia.log"

if [ "$PREINSTALLED" = true ]; then
    export SOPHIA_BIND_HOST="${SOPHIA_BIND_HOST:-127.0.0.1}"
    export HERMES_HOST="${HERMES_HOST:-127.0.0.1}"
    export APOLLO_HOST="${APOLLO_HOST:-127.0.0.1}"
    export WEBAPP_HOST="${WEBAPP_HOST:-127.0.0.1}"
    export WEBAPP_PORT="${WEBAPP_PORT:-3010}"
fi

cleanup() {
  log_info "Stopping Apollo services..."
  if [[ -n "${SOPHIA_PID:-}" ]]; then
    kill "${SOPHIA_PID}" >/dev/null 2>&1 || true
  fi
  if [[ -n "${HERMES_PID:-}" ]]; then
    kill "${HERMES_PID}" >/dev/null 2>&1 || true
  fi
  if [[ -n "${API_PID:-}" ]]; then
    kill "${API_PID}" >/dev/null 2>&1 || true
  fi
  if [[ -n "${WEB_PID:-}" ]]; then
    kill "${WEB_PID}" >/dev/null 2>&1 || true
  fi
  rm -f "${APOLLO_API_PID_FILE}" "${APOLLO_WEB_PID_FILE}" "${HERMES_PID_FILE}" "${SOPHIA_PID_FILE}"
}

start_sophia() {
    local -a runner=(poetry run uvicorn)
    local status=$(get_pid_status "${SOPHIA_PID_FILE}")
    if [[ "$status" == "running"* ]]; then
        log_info "Sophia is already $status."
        SOPHIA_PID=$(cat "${SOPHIA_PID_FILE}")
    else
        if [[ "$status" == "stale pid file" ]]; then
            log_warn "Removing stale Sophia PID file."
            rm -f "${SOPHIA_PID_FILE}"
        fi

        SOPHIA_PORT="${SOPHIA_PORT:-47000}"
        # Token for authenticating incoming requests (matched by Hermes/Apollo)
        export SOPHIA_API_TOKEN="${SOPHIA_API_TOKEN:-sophia_dev}"
        log_info "Starting Sophia on port ${SOPHIA_PORT}..."

        cd "${SOPHIA_ROOT}"
        if [ "$PREINSTALLED" = true ]; then
            runner=("${SOPHIA_ROOT}/.venv/bin/python" -m uvicorn)
            if [ "$ISOLATED" = true ]; then
                # The proposal consumer resolves realm roots on first ingestion.
                # Use Sophia's installed Foundry version and its store settings.
                log_info "Checking the isolated graph ontology..."
                "${SOPHIA_ROOT}/.venv/bin/python" "${PROJECT_ROOT}/scripts/ensure_isolated_ontology.py"
            fi
        else
            poetry install --sync -E otel
        fi

        if [ "$DETACH" = true ]; then
            OTEL_SERVICE_NAME="${SOPHIA_OTEL_SERVICE_NAME:-sophia}" SOPHIA_API_TOKEN="${SOPHIA_API_TOKEN}" nohup "${runner[@]}" sophia.api.app:app --host "${SOPHIA_BIND_HOST:-0.0.0.0}" --port "${SOPHIA_PORT}" >"${SOPHIA_LOG}" 2>&1 &
            SOPHIA_PID=$!
            echo $SOPHIA_PID > "${SOPHIA_PID_FILE}"
        else
            OTEL_SERVICE_NAME="${SOPHIA_OTEL_SERVICE_NAME:-sophia}" SOPHIA_API_TOKEN="${SOPHIA_API_TOKEN}" "${runner[@]}" sophia.api.app:app --host "${SOPHIA_BIND_HOST:-0.0.0.0}" --port "${SOPHIA_PORT}" >"${SOPHIA_LOG}" 2>&1 &
            SOPHIA_PID=$!
            echo $SOPHIA_PID > "${SOPHIA_PID_FILE}"
        fi
        cd "${PROJECT_ROOT}"
    fi
}

start_hermes() {
    local -a runner=(poetry run python -m hermes.main)
    local status=$(get_pid_status "${HERMES_PID_FILE}")
    if [[ "$status" == "running"* ]]; then
        log_info "Hermes is already $status."
        HERMES_PID=$(cat "${HERMES_PID_FILE}")
    else
        if [[ "$status" == "stale pid file" ]]; then
            log_warn "Removing stale Hermes PID file."
            rm -f "${HERMES_PID_FILE}"
        fi

        HERMES_PORT="${HERMES_PORT:-17000}"
        log_info "Starting Hermes on port ${HERMES_PORT}..."

        # Pass LLM API key to Hermes (provider-agnostic)
        export HERMES_LLM_API_KEY="${HERMES_LLM_API_KEY:-${OPENAI_API_KEY:-}}"
        # Token for Hermes→Sophia authentication. Fall back to SOPHIA_API_TOKEN
        # (Sophia's gate token) so setting that one documented var is enough for
        # the whole stack; an explicit SOPHIA_API_KEY still takes precedence.
        export SOPHIA_API_KEY="${SOPHIA_API_KEY:-${SOPHIA_API_TOKEN:-sophia_dev}}"
        # Sophia connection settings
        export SOPHIA_HOST="${SOPHIA_HOST:-localhost}"
        export SOPHIA_PORT="${SOPHIA_PORT:-47000}"

        cd "${HERMES_ROOT}"
        if [ "$PREINSTALLED" = true ]; then
            runner=("${HERMES_ROOT}/.venv/bin/python" -m hermes.main)
        else
            poetry install --sync -E otel
        fi

        if [ "$DETACH" = true ]; then
            OTEL_SERVICE_NAME="${HERMES_OTEL_SERVICE_NAME:-hermes}" HERMES_PORT="${HERMES_PORT}" HERMES_LLM_API_KEY="${HERMES_LLM_API_KEY}" SOPHIA_API_KEY="${SOPHIA_API_KEY}" SOPHIA_HOST="${SOPHIA_HOST}" SOPHIA_PORT="${SOPHIA_PORT}" nohup "${runner[@]}" >"${HERMES_LOG}" 2>&1 &
            HERMES_PID=$!
            echo $HERMES_PID > "${HERMES_PID_FILE}"
        else
            OTEL_SERVICE_NAME="${HERMES_OTEL_SERVICE_NAME:-hermes}" HERMES_PORT="${HERMES_PORT}" HERMES_LLM_API_KEY="${HERMES_LLM_API_KEY}" SOPHIA_API_KEY="${SOPHIA_API_KEY}" SOPHIA_HOST="${SOPHIA_HOST}" SOPHIA_PORT="${SOPHIA_PORT}" "${runner[@]}" >"${HERMES_LOG}" 2>&1 &
            HERMES_PID=$!
            echo $HERMES_PID > "${HERMES_PID_FILE}"
        fi
        cd "${PROJECT_ROOT}"
    fi
}

start_api() {
    local -a runner=(poetry run apollo-api)
    local status=$(get_pid_status "${APOLLO_API_PID_FILE}")
    if [[ "$status" == "running"* ]]; then
        log_info "Apollo API is already $status."
        API_PID=$(cat "${APOLLO_API_PID_FILE}")
    else
        if [[ "$status" == "stale pid file" ]]; then
            log_warn "Removing stale Apollo API PID file."
            rm -f "${APOLLO_API_PID_FILE}"
        fi

        APOLLO_PORT="${APOLLO_PORT:-27000}"
        log_info "Starting apollo-api (FastAPI) on port ${APOLLO_PORT}..."

        # Ensure poetry env is ready
        if [ "$PREINSTALLED" = true ]; then
            runner=("${PROJECT_ROOT}/.venv/bin/apollo-api")
        else
            poetry install --sync -E otel
        fi

        if [ "$DETACH" = true ]; then
            nohup "${runner[@]}" >"${APOLLO_API_LOG}" 2>&1 &
            API_PID=$!
            echo $API_PID > "${APOLLO_API_PID_FILE}"
        else
            "${runner[@]}" >"${APOLLO_API_LOG}" 2>&1 &
            API_PID=$!
            echo $API_PID > "${APOLLO_API_PID_FILE}"
        fi
    fi
}

start_webapp() {
    local -a runner=(npm run dev --)
    local status=$(get_pid_status "${APOLLO_WEB_PID_FILE}")
    if [[ "$status" == "running"* ]]; then
        log_info "Apollo Webapp is already $status."
        WEB_PID=$(cat "${APOLLO_WEB_PID_FILE}")
    else
        if [[ "$status" == "stale pid file" ]]; then
            log_warn "Removing stale Apollo Webapp PID file."
            rm -f "${APOLLO_WEB_PID_FILE}"
        fi

        WEBAPP_PORT="${WEBAPP_PORT:-3010}"
        log_info "Starting Vite dev server on port ${WEBAPP_PORT}..."

        # Generate the webapp's Vite env so the dashboard can reach Sophia
        # (HCG, persona and cognitive inspection), Hermes (inspection),
        # and the Apollo API (chat and media). .env.local is gitignored and regenerated on each launch from
        # the live ports/token set by start_sophia/start_api above, so a fresh
        # checkout needs no manual setup. Without it the webapp falls back to
        # the wrong host and sends no token -> empty dashboard.
        # Only (re)generate the file we own: write it when absent or empty, or
        # when its first line is our header (so launch-to-launch port/token
        # changes propagate). If a developer has replaced it with their own
        # (a non-empty file without our header), leave it untouched. Values are
        # quoted so a token containing '#' isn't truncated as an inline comment
        # by Vite/dotenv.
        if [ "$ISOLATED" = true ]; then
            export VITE_SOPHIA_API_URL="http://localhost:${SOPHIA_PORT:-47000}"
            export VITE_SOPHIA_API_KEY="${SOPHIA_API_TOKEN:-sophia_dev}"
            export VITE_HERMES_API_URL="http://localhost:${HERMES_PORT:-17000}"
            export VITE_HERMES_API_KEY="${HERMES_API_KEY:-${HERMES_API_TOKEN:-}}"
            export VITE_HCG_API_URL="http://localhost:${APOLLO_PORT:-27000}"
            # An isolated stack only uses a graph stream when one is supplied.
            export VITE_HCG_WS_URL="${VITE_HCG_WS_URL:-}"
        elif [ ! -s "${PROJECT_ROOT}/webapp/.env.local" ] || head -n1 "${PROJECT_ROOT}/webapp/.env.local" | grep -q "^# Generated by run_apollo.sh"; then
            cat > "${PROJECT_ROOT}/webapp/.env.local" <<EOF
# Generated by run_apollo.sh -- do not edit; regenerated on each launch.
VITE_SOPHIA_API_URL="http://localhost:${SOPHIA_PORT:-47000}"
VITE_SOPHIA_API_KEY="${SOPHIA_API_TOKEN:-sophia_dev}"
VITE_HERMES_API_URL="http://localhost:${HERMES_PORT:-17000}"
VITE_HERMES_API_KEY="${HERMES_API_KEY:-${HERMES_API_TOKEN:-}}"
VITE_HCG_API_URL="http://localhost:${APOLLO_PORT:-27000}"
EOF
            log_info "Wrote webapp/.env.local (Sophia :${SOPHIA_PORT:-47000}, API :${APOLLO_PORT:-27000})"
        else
            log_info "Kept custom webapp/.env.local (no run_apollo.sh header; not overwriting)."
        fi

        cd "${PROJECT_ROOT}/webapp"

        # Vendored @logos/* SDKs are file: deps whose `prepare` step runs `tsc`.
        # Build each one first (its own `npm install` pulls typescript + emits
        # dist/), otherwise the webapp install fails with `tsc: not found`.
        if [ "$PREINSTALLED" = true ]; then
            runner=("${PROJECT_ROOT}/webapp/node_modules/.bin/vite" --host "${WEBAPP_HOST}")
        else
            for sdk in vendor/@logos/*/; do
                if [[ -f "${sdk}package.json" && ! -d "${sdk}dist" ]]; then
                    log_info "Building vendored SDK: ${sdk}"
                    (cd "${sdk}" && npm install >/dev/null)
                fi
            done

            if [[ ! -d node_modules ]]; then
                log_info "Installing webapp dependencies..."
                npm install >/dev/null
            fi
        fi

        if [ "$DETACH" = true ]; then
            nohup "${runner[@]}" --port "${WEBAPP_PORT}" --strictPort >"${APOLLO_WEB_LOG}" 2>&1 &
            WEB_PID=$!
            echo $WEB_PID > "${APOLLO_WEB_PID_FILE}"
        else
            "${runner[@]}" --port "${WEBAPP_PORT}" --strictPort >"${APOLLO_WEB_LOG}" 2>&1 &
            WEB_PID=$!
            echo $WEB_PID > "${APOLLO_WEB_PID_FILE}"
        fi
        cd "${PROJECT_ROOT}"
    fi
}

# Main execution
cd "${PROJECT_ROOT}"

if [ "$PREINSTALLED" = true ]; then
    for required in "${SOPHIA_ROOT}/.venv/bin/python" "${HERMES_ROOT}/.venv/bin/python" "${PROJECT_ROOT}/.venv/bin/apollo-api" "${PROJECT_ROOT}/webapp/node_modules/.bin/vite"; do
        if [[ ! -x "${required}" ]]; then
            log_error "Preinstalled dependency missing: ${required}"
            exit 1
        fi
    done
    for sdk in "${PROJECT_ROOT}/webapp/vendor/@logos/"*/; do
        if [[ -f "${sdk}package.json" && ! -d "${sdk}dist" ]]; then
            log_error "Preinstalled vendored SDK missing dist: ${sdk}"
            exit 1
        fi
    done
fi

# Check infra (redundant if called from start_demo but good for standalone)
if [ "$SKIP_INFRA" = false ] && [[ -f "${DOCKER_COMPOSE_FILE}" ]]; then
    log_info "Ensuring infra containers are up..."
    # Sophia drains retained graph proposals when the vector client is ready.
    docker compose -f "${DOCKER_COMPOSE_FILE}" up -d milvus-standalone >/dev/null 2>&1 \
        || log_warn "Milvus start failed. Graph processing will wait for recovery."
    docker compose -f "${DOCKER_COMPOSE_FILE}" up -d --wait neo4j redis >/dev/null 2>&1 \
        || log_warn "Infra bring-up reported a problem (continuing; services may already be running)."
fi

# Start in dependency order: Sophia → Hermes → Apollo
start_sophia
start_hermes
start_api
start_webapp

# Seed database if requested
if [ "$SEED_DATA" = true ]; then
    SEED_SCRIPT="${PROJECT_ROOT}/tests/e2e/seed_data.py"
    if [[ -f "$SEED_SCRIPT" ]]; then
        log_info "Seeding database..."
        sleep 3  # Give services a moment to initialize
        seed_runner=(poetry run python)
        if [ "$PREINSTALLED" = true ]; then
            seed_runner=("${PROJECT_ROOT}/.venv/bin/python")
        fi
        if "${seed_runner[@]}" "$SEED_SCRIPT"; then
            log_success "Database seeded."
        else
            log_warn "Seed script failed."
        fi
    else
        log_warn "Seed script not found at $SEED_SCRIPT"
    fi
fi

if [ "$DETACH" = true ]; then
    log_success "Apollo stack started in background."
    log_info "Sophia logs: ${SOPHIA_LOG}"
    log_info "Hermes logs: ${HERMES_LOG}"
    log_info "API logs: ${APOLLO_API_LOG}"
    log_info "Web logs: ${APOLLO_WEB_LOG}"
else
    trap cleanup EXIT INT TERM

    echo ""
    log_success "Apollo stack is up:"
    echo "  • Sophia logs: tail -f ${SOPHIA_LOG}"
    echo "  • Hermes logs: tail -f ${HERMES_LOG}"
    echo "  • API logs: tail -f ${APOLLO_API_LOG}"
    echo "  • Webapp logs: tail -f ${APOLLO_WEB_LOG}"
    echo "  • Sophia: http://localhost:${SOPHIA_PORT:-47000}"
    echo "  • Hermes: http://localhost:${HERMES_PORT:-17000}"
    echo "  • API: http://localhost:${APOLLO_PORT:-27000}"
    echo "  • UI: http://localhost:${WEBAPP_PORT:-3010}"
    echo ""
    echo "Press Ctrl+C to stop all services."

    wait $SOPHIA_PID $HERMES_PID $API_PID $WEB_PID
fi
