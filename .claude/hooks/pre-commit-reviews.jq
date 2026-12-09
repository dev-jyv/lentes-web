# Decide si un comando Bash hace un git commit sin la declaración de revisiones (pre-commit-reviews.sh).
# Imprime "deny" o "allow". Regex Oniguruma.
# Objetivo: que Claude no olvide las revisiones, no resistir comandos ofuscados a propósito
# (la declaración la pone el mismo Claude). Los límites conocidos están en CLAUDE.md, «Reviews».

def Q: "[\"']";
def ENV: "(?:\\w+=(?:\\$\\([^)]*\\)|[^\\s$]|\\$(?!\\())*\\s+)*";
def END: "(?:[\\s;&|)<>`\"']|$)";
# Lo que puede ir antes de un comando: subshell, grupo, negación y envoltorios comunes.
def PRE: "(?:[({!]\\s*|(?:time|env|command|exec|nohup|xargs|if|elif|while|until|then|do|else)\\s+|timeout\\s+(?:-\\S+\\s+)*\\S+\\s+|nice\\s+(?:-n\\s*\\S+\\s+)?)*";
def GIT: "(?:\\S*/)?" + Q + "?git" + Q + "?";
# Valor de una opción: $(...) entero, comillas, escapes o caracteres sueltos (un $ que no abre $( ).
def VAL: "(?:\\$\\([^)]*\\)|\"[^\"]*\"|'[^']*'|\\\\.|[^\\s\"'\\\\`$]|\\$(?!\\())+";
def VALOPTS: "(?:-C|-c|--git-dir|--work-tree|--namespace|--config-env|--attr-source)";
# Subcomandos que no crean commits en la rama (pull sí puede: no está).
def NONCOMMIT: "(?:log|show|grep|status|diff|blame|reflog|rev-list|shortlog|describe|ls-files|ls-tree|rev-parse|cat-file|help|notes|add|push|fetch|branch|checkout|switch|tag|stash|restore|reset|worktree|remote|config)";
# Opciones globales: las de VALOPTS siempre llevan su valor; las demás son banderas.
def OPTS: "(?:\\s+" + VALOPTS + "\\s+" + VAL + "|\\s+(?!" + VALOPTS + "\\s)-\\S+)*";
def DECL: "CLAUDE_REVIEWS_DONE=1\\s+" + ENV + PRE;
# Pasada de izquierda a derecha sobre comillas, escapes y comentarios.
def TOKENS: "(?<m>\\$'(?:[^'\\\\]|\\\\.)*'|'[^']*'|\"(?:[^\"\\\\]|\\\\.)*\"|\\\\[\\s\\S]|(?:^|(?<=\\s))#[^\\n]*)";

(.tool_input.command // "" | if type == "string" then . else error("command no es texto") end) as $raw

# 1. Fuera el cuerpo de los heredocs (el mensaje de un commit -F - puede mencionar lo que sea); el resto de la
#    línea que lo abre se queda. `<<` pegado a una palabra o a `(` no es heredoc ($((1<<2))).
| ($raw | gsub("(?<op>(?<![\\d(])<<-?\\s*\\\\?(?<q>['\"]?)(?<tag>[A-Za-z_][\\w.-]*)\\k<q>)(?<rest>[^\\n]*)\\n[\\s\\S]*?\\n\\s*\\k<tag>(?=\\n|$)"; .op + .rest)) as $noheredoc

# 2. Comentarios fuera, comillas tapadas ($'...', '...', "..."), escapes resueltos (g\it es git) salvo espacios y
#    separadores. Un salto de línea separa comandos como `;`.
| ($noheredoc
    | gsub(TOKENS;
        if (.m | startswith("#")) then ""
        elif (.m | startswith("\\")) then (.m[1:] | if test("[\\s;&|]") then " " else . end)
        # Una sola palabra entre comillas queda a la vista ("git" commit, git 'commit').
        elif (.m | test("^[\"'][\\w./-]+[\"']$")) then .m[1:-1]
        # bash ejecuta $(...) y `...` dentro de "...": ese contenido queda a la vista.
        elif (.m | startswith("\"")) and (.m | test("\\$\\(|`")) then .m[1:-1]
        else "Q" end)
    | gsub("\n"; ";")) as $masked
# Igual pero con las comillas a la vista, para buscar commits dentro de ellas.
| ($noheredoc | gsub(TOKENS; if (.m | startswith("#")) then "" else .m end) | gsub("\\\\\n"; " ") | gsub("\n"; ";")) as $cmd

| ("(?:^|[^\\w.-])git" + Q + "?" + OPTS + "\\s+" + Q + "?commit" + END) as $exact
| ($masked | [splits("&&|\\|\\||[;&|]")]) as $segs

# Por segmento: git en posición de comando y más adelante la palabra commit, salvo que el segmento empiece con un git
# cuyo subcomando no crea commits. Dentro de $(...) o `...`, el commit tiene que estar en esa misma sustitución.
| ("^\\s*" + PRE + ENV + PRE + GIT + "\\s+(?:.*\\s)?" + Q + "?commit" + END) as $top
| ("^\\s*" + PRE + ENV + PRE + "(?:\\S*/)?git" + OPTS + "\\s+" + NONCOMMIT + "(?:\\s|$)") as $noncommit
| ("(?:\\$\\(\\s*" + PRE + ENV + PRE + GIT + "\\s+(?:(?:\\$\\([^)]*\\)|[^)])*\\s)?|`\\s*" + PRE + ENV + PRE + GIT + "\\s+(?:[^`]*\\s)?)" + Q + "?commit" + END) as $sub
# La declaración vale como asignación delante del git que hace ese commit.
| ("^\\s*" + PRE + ENV + DECL + GIT + "(?:\\s|$)") as $declTop
| ("(?:\\$\\(\\s*" + PRE + ENV + DECL + GIT + "\\s+(?:(?:\\$\\([^)]*\\)|[^)])*\\s)?|`\\s*" + PRE + ENV + DECL + GIT + "\\s+(?:[^`]*\\s)?)" + Q + "?commit" + END) as $declSub

| [$segs[] | (test($top) and (test($noncommit) | not)) as $t
    | select($t or test($sub))
    | {seg: ., declared: (($t and test($declTop)) or test($declSub))}] as $commits
| ([$commits[] | select(.declared)] | length) as $declaredCount
# Un intérprete que ejecuta texto: sh -c '...', eval "...", ssh host '...'.
| ("(?:^|[;&|(`]\\s*|\\$\\(\\s*)" + PRE + ENV + "(?:\\S*/)?(?:sh|bash|zsh|dash|ksh|eval|ssh|sudo|su|watch)(?:\\s|$)|git\\s(?:.*\\s)?(?:foreach|-x|--exec)(?:[\\s=]|$)") as $shell

| if ($commits | length) > $declaredCount then "deny"
  # Commits fuera de comillas que la red por segmento no vio: cada uno necesita su declaración.
  elif ([$masked | scan($exact)] | length) > $declaredCount then "deny"
  # git commit dentro de comillas que un intérprete va a ejecutar: pasa solo junto a un git commit declarado.
  elif ($cmd | test($exact)) and ($masked | test($shell))
       and ($commits | any(.declared and (.seg | test($exact))) | not) then "deny"
  else "allow" end
