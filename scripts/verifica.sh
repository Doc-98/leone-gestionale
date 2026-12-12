#!/usr/bin/env bash
# Wrapper di verifica compatto per Leone Gestionale (Linux / macOS / Git Bash / Claude cloud).
# Riduce il rumore nei log per gli agenti e stampa sempre il percorso del log completo.
#
# Uso:
#   ./scripts/verifica.sh [backend | frontend | static | tutto]
#
# Variabili d'ambiente rispettate (se impostate, vengono esportate invariate al backend):
#   TEST_DB_ESTERNO, DB_URL, DB_USER, DB_PASSWORD, SERVER_PORT
#
# Ambienti demo locali separati (vedi issue GitHub «Lavori in corso»):
#   Claude:      DB gestionale_claude · backend 8080 · Vite 5173
#   Antigravity: DB gestionale_agy    · backend 8081 · Vite 5174 (BACKEND_URL=http://localhost:8081)

set -u
export NO_COLOR=1

AMBITO="${1:-tutto}"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TMP_DIR="${TMPDIR:-/tmp}"
STAMP="$(date +%Y%m%d-%H%M%S)"
EXIT_CODE=0

run_backend() {
  local log="${TMP_DIR}/leone-verifica-backend-${STAMP}.log"
  local code=0

  # Mantiene invariate eventuali variabili del DB esterno (es. sessioni cloud senza Docker)
  [ -n "${TEST_DB_ESTERNO+x}" ] && export TEST_DB_ESTERNO
  [ -n "${DB_URL+x}" ] && export DB_URL
  [ -n "${DB_USER+x}" ] && export DB_USER
  [ -n "${DB_PASSWORD+x}" ] && export DB_PASSWORD
  [ -n "${SERVER_PORT+x}" ] && export SERVER_PORT

  (cd "${REPO_ROOT}/backend" && ./mvnw -B -ntp verify) > "${log}" 2>&1 || code=$?

  if [ "${code}" -eq 0 ]; then
    echo "BACKEND: OK"
    grep -E 'Tests run: .*Time elapsed:|BUILD (SUCCESS|FAILURE)' "${log}" | tail -n 6 | sed 's/^/  /'
  else
    echo "BACKEND: FALLITO (codice ${code})"
    grep -E '^\[ERROR\]' "${log}" | grep -vE '^\[ERROR\] *$|Re-run Maven|full stack trace|Help 1|^\[ERROR\] -> ' | head -n 25 | sed 's/^/  /'
    for f in "${REPO_ROOT}"/backend/target/surefire-reports/*.txt; do
      if [ -f "${f}" ] && grep -qE 'FAILURE|ERROR' "${f}"; then
        echo "  --- $(basename "${f}") ---"
        head -c 2000 "${f}"
        echo ""
      fi
    done
  fi
  echo "Log backend completo: ${log}"
  return "${code}"
}

run_frontend() {
  local log="${TMP_DIR}/leone-verifica-frontend-${STAMP}.log"
  local code=0
  : > "${log}"

  run_fe_step() {
    local name="$1"
    shift
    local step_log="${TMP_DIR}/leone-verifica-fe-${name}-${STAMP}.log"
    local step_code=0
    echo "=== frontend: ${name} ===" >> "${log}"
    (cd "${REPO_ROOT}/frontend" && "$@") > "${step_log}" 2>&1 || step_code=$?
    cat "${step_log}" >> "${log}"
    if [ "${step_code}" -ne 0 ]; then
      echo "FRONTEND (${name}): FALLITO (codice ${step_code})"
      tail -n 40 "${step_log}" | sed 's/^/  /'
      rm -f "${step_log}"
      return "${step_code}"
    fi
    echo "FRONTEND (${name}): OK"
    grep -E 'Test Files|Tests[[:space:]]+[0-9]|built in|0 errors' "${step_log}" | tail -n 3 | sed 's/^/  /'
    rm -f "${step_log}"
    return 0
  }

  run_fe_step check npm run check || code=$?
  if [ "${code}" -eq 0 ]; then
    run_fe_step test npx vitest run --reporter=dot || code=$?
  fi
  if [ "${code}" -eq 0 ]; then
    run_fe_step build npm run build || code=$?
  fi

  echo "Log frontend completo: ${log}"
  return "${code}"
}

run_static() {
  (cd "${REPO_ROOT}/frontend" && npm run --silent coerenza:static)
}

case "${AMBITO}" in
  static|coerenza)
    run_static || EXIT_CODE=$?
    ;;
  frontend)
    run_frontend || EXIT_CODE=$?
    ;;
  backend)
    run_backend || EXIT_CODE=$?
    ;;
  tutto)
    run_static || EXIT_CODE=$?
    run_frontend || EXIT_CODE=$?
    run_backend || EXIT_CODE=$?
    ;;
  *)
    echo "Uso: $0 [backend | frontend | static | tutto]" >&2
    exit 2
    ;;
esac

exit "${EXIT_CODE}"
