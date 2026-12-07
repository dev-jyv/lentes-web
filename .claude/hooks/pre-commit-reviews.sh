#!/bin/sh
# Hook PreToolUse (Bash): antes de un `git commit`, pide confirmar que corrieron
# /code-review high y security-audit sobre los cambios staged (CLAUDE.md, «Reviews»).
# Responde `ask`: el commit espera la confirmación de la persona; no se ejecuta solo.

reason='Regla del proyecto (CLAUDE.md, «Reviews»): antes de este commit deben haber corrido /code-review high y security-audit sobre los cambios staged, con sus hallazgos resueltos o reportados. Confirma solo si ya corrieron.'
ask() {
  printf '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"ask","permissionDecisionReason":"%s"}}\n' "$reason"
  exit 0
}

input=$(cat)

# Sin jq no se puede leer el comando: falla cerrado y pregunta si el JSON (completo) menciona git y commit.
if ! command -v jq >/dev/null 2>&1; then
  printf '%s' "$input" | grep -q 'git' && printf '%s' "$input" | grep -q 'commit' && ask
  exit 0
fi

# Una sola línea: une las continuaciones con `\` y cambia los saltos de línea por espacios.
# Si jq falla (JSON roto), falla cerrado como sin jq.
cmd=$(printf '%s' "$input" | jq -r '.tool_input.command // "" | gsub("\\\\\n"; " ") | gsub("\n"; " ")') || ask

# `git` como palabra (también /usr/bin/git, $(git, `git, "git), opciones globales con o sin valor
# (-C/-c/--git-dir/--work-tree/--namespace llevan valor: con comillas, $(...) o sin espacios) y luego `commit`.
q="'"
val="([^[:space:]\"$q]|\"[^\"]*\"|$q[^$q]*$q|\\\$\\([^)]*\\))+"
re="(^|[^[:alnum:]_.-])git([[:space:]]+(-C|-c|--git-dir|--work-tree|--namespace)[[:space:]]+$val|[[:space:]]+-[^[:space:]]+)*[[:space:]]+commit([[:space:];&|)<>\`\"$q]|\$)"

printf '%s\n' "$cmd" | grep -Eq "$re" && ask
exit 0
