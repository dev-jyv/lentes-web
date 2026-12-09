#!/bin/sh
# Hook PreToolUse (Bash): un `git commit` solo pasa cuando Claude declara que ya corrieron
# /code-review high y security-audit sobre los cambios staged (CLAUDE.md, «Reviews»).
# Sin la declaración responde `deny` con la instrucción; no le pide nada a la persona.
# La declaración es el prefijo CLAUDE_REVIEWS_DONE=1 delante del git del mismo segmento
# (`CLAUDE_REVIEWS_DONE=1 git commit ...`); git ignora la variable.
# La decisión la toma pre-commit-reviews.jq.

reason='Regla del proyecto (CLAUDE.md, «Reviews»): antes de commitear corre /code-review high y el skill security-audit sobre los cambios staged y resuelve o reporta sus hallazgos. Cuando hayan corrido, repite el comando con el prefijo CLAUDE_REVIEWS_DONE=1 delante de cada git commit (por ejemplo: CLAUDE_REVIEWS_DONE=1 git commit ...). Si el comando no hace un commit y solo menciona esas palabras, reformúlalo (por ejemplo git[ ]commit en una búsqueda) o pasa el texto en un archivo.'
deny() {
  printf '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"%s"}}\n' "$reason"
  exit 0
}

input=$(cat)

# Sin jq (o si jq falla) no se puede leer el comando: heurística gruesa sobre el JSON completo.
# Bloquea si menciona git y commit, salvo que el comando empiece con la declaración delante de git.
fallback() {
  printf '%s' "$input" | grep -q 'git' || exit 0
  printf '%s' "$input" | grep -q 'commit' || exit 0
  printf '%s' "$input" | grep -Eq '"command"[[:space:]]*:[[:space:]]*"CLAUDE_REVIEWS_DONE=1[[:space:]]+git[[:space:]]' && exit 0
  deny
}
command -v jq >/dev/null 2>&1 || fallback

decision=$(printf '%s' "$input" | jq -r -f "$(dirname "$0")/pre-commit-reviews.jq" 2>/dev/null) || fallback
[ "$decision" = deny ] && deny
exit 0
