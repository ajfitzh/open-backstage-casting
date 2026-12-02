#!/usr/bin/env bash
set -euo pipefail

child_pid=""
exit_override=""

forward_term_to_child() {
  if [[ -n "$child_pid" ]] &&
     kill -0 "$child_pid" 2>/dev/null; then
    # The Node process performs the authoritative database, process, dist,
    # and temporary-file cleanup. TERM is reliable for an asynchronous child.
    kill -s TERM "$child_pid" 2>/dev/null || true
  fi
}

handle_int() {
  # Asynchronous children may inherit SIGINT as ignored from a non-interactive
  # shell. Translate Ctrl-C into TERM for the Node cleanup handler while
  # retaining the conventional shell exit status of 130.
  exit_override=130
  forward_term_to_child
}

handle_term() {
  exit_override=143
  forward_term_to_child
}

handle_hup() {
  exit_override=129
  forward_term_to_child
}

cleanup_wrapper() {
  local original_status=$?
  local final_status="$original_status"

  trap - EXIT INT TERM HUP

  if [[ -n "$child_pid" ]] &&
     kill -0 "$child_pid" 2>/dev/null; then
    kill -s TERM "$child_pid" 2>/dev/null || true
    wait "$child_pid" 2>/dev/null || true
  fi

  if [[ -n "$exit_override" ]]; then
    final_status="$exit_override"
  fi

  exit "$final_status"
}

trap handle_int INT
trap handle_term TERM
trap handle_hup HUP
trap cleanup_wrapper EXIT

node scripts/run-playwright-shards.ts "$@" &
child_pid=$!

while true; do
  set +e
  wait "$child_pid"
  child_status=$?
  set -e

  if kill -0 "$child_pid" 2>/dev/null; then
    # wait was interrupted by a shell signal. The handler has forwarded TERM;
    # continue waiting while the Node orchestrator performs cleanup.
    continue
  fi

  break
done

child_pid=""

if [[ -n "$exit_override" ]]; then
  child_status="$exit_override"
fi

trap - EXIT INT TERM HUP
exit "$child_status"
