"use strict";

/**
 * kayra@career-portal — a small terminal-emulator puzzle gating a CV.
 *
 * Design: three short stages (filesystem exploration → a fake `psql`
 * session → a fake `docker` workflow) that together require someone to
 * actually know basic shell/SQL/Docker vocabulary. Not meant to be hard —
 * meant to filter for "has touched a terminal before."
 *
 * Update CV_CONFIG below with the real file/link once you have it.
 */
const CV_CONFIG = {
  // "download" | "link" — download expects a same-origin file path,
  // link opens an external URL (e.g. Google Drive, LinkedIn) in a new tab.
  type: "download",
  url: "cv.pdf",
  label: "Kayra Ülgen — CV.pdf",
};

// ---------------------------------------------------------------------
// Fake filesystem
// ---------------------------------------------------------------------

const fs = {
  "/": dir({
    "README.txt": file(
      `Merhaba.

Buraya bir arama motorundan, bir sertifika sayfasından ya da meraktan
geldiysen: burası benim CV'imin saklandığı yer. Doğrudan bir link
vermedim, çünkü bu sayfayı gören herkesin en azından bir terminalde
biraz vakit geçirmiş olduğunu bilmek istiyorum.

'help' yaz, başla.

— Kayra`
    ),
    projects: dir({
      "notes.txt": file(
        "Gerçek projelerim için asıl profilime bak: github.com/kayraulgen"
      ),
    }),
    ".secrets": dir(
      {
        ".pgpass": file(
          `# hostname:port:database:username:password
localhost:5432:kayra_db:kayra:********`
        ),
      },
      { hidden: true }
    ),
  }),
};

function dir(children, opts = {}) {
  return { type: "dir", children, hidden: !!opts.hidden };
}
function file(content, opts = {}) {
  return { type: "file", content, hidden: !!opts.hidden };
}

// ---------------------------------------------------------------------
// Fake SQL "database"
// ---------------------------------------------------------------------

const DB_TABLES = {
  red_herrings: [
    { id: 1, name: "Random Recruiter", status: "spam" },
    { id: 2, name: "Definitely Not a Bot", status: "spam" },
  ],
  candidates: [
    {
      id: 1,
      name: "Kayra Ülgen",
      role: "Software Engineer",
      status: "LOCKED",
      vault_file: "cv_gercekten_son_v2.pdf",
    },
  ],
};

const VAULT_FILENAME = DB_TABLES.candidates[0].vault_file;

// ---------------------------------------------------------------------
// State
// ---------------------------------------------------------------------

const state = {
  cwdPath: ["/"],
  mode: "shell", // "shell" | "psql"
  dockerRunning: false,
  history: [],
  historyIndex: -1,
};

// ---------------------------------------------------------------------
// DOM helpers
// ---------------------------------------------------------------------

const outputEl = document.getElementById("output");
const inputEl = document.getElementById("cmd-input");
const promptEl = document.getElementById("prompt");

function print(text, className) {
  const p = document.createElement("div");
  p.className = "line" + (className ? " " + className : "");
  p.textContent = text;
  outputEl.appendChild(p);
}

function printHTML(html, className) {
  const p = document.createElement("div");
  p.className = "line" + (className ? " " + className : "");
  p.innerHTML = html;
  outputEl.appendChild(p);
}

function printCommandEcho(promptText, cmd) {
  const p = document.createElement("div");
  p.className = "line line-cmd";
  const promptSpan = document.createElement("span");
  promptSpan.className = "echo-prompt";
  promptSpan.textContent = promptText + " ";
  p.appendChild(promptSpan);
  p.appendChild(document.createTextNode(cmd));
  outputEl.appendChild(p);
}

function scrollToBottom() {
  document.getElementById("terminal").scrollTop = 1e9;
}

function promptString() {
  return state.mode === "psql"
    ? "kayra_db=#"
    : `guest@career-portal:${cwdString()}$`;
}

function updatePrompt() {
  promptEl.textContent = promptString();
}

// ---------------------------------------------------------------------
// Filesystem helpers
// ---------------------------------------------------------------------

function resolveNode(path) {
  let node = fs["/"];
  for (const part of path) {
    if (part === "/") continue;
    if (!node.children || !(part in node.children)) return null;
    node = node.children[part];
  }
  return node;
}

function cwdNode() {
  return resolveNode(state.cwdPath);
}

function cwdString() {
  return state.cwdPath.length === 1 ? "~" : "~/" + state.cwdPath.slice(1).join("/");
}

function normalizePath(target) {
  if (target === "/" || target === "~") return ["/"];
  let path = [...state.cwdPath];
  if (target.startsWith("/")) {
    path = ["/"];
  } else if (target.startsWith("~/")) {
    path = ["/"];
    target = target.slice(2);
  }
  const segments = target.split("/").filter(Boolean);
  for (const seg of segments) {
    if (seg === "..") {
      if (path.length > 1) path.pop();
    } else if (seg === ".") {
      // no-op
    } else {
      path.push(seg);
    }
  }
  return path;
}

// ---------------------------------------------------------------------
// Shell commands
// ---------------------------------------------------------------------

const SHELL_COMMANDS = {
  help() {
    print("Kullanılabilir komutlar:", "line-accent");
    print("  ls [-a]          dizin içeriğini listeler");
    print("  cd <dizin>       dizin değiştirir");
    print("  cat <dosya>      dosya içeriğini gösterir");
    print("  pwd              bulunduğun dizini gösterir");
    print("  whoami           kimliğini gösterir");
    print("  psql             bir veritabanına bağlanır");
    print("  docker <cmd>     container'ları yönetir (ps, start, exec)");
    print("  clear            ekranı temizler");
    print("  help             bu listeyi gösterir");
  },

  ls(args) {
    const showHidden = args.includes("-a") || args.includes("-la") || args.includes("-al");
    const node = cwdNode();
    if (!node || node.type !== "dir") {
      print("ls: bulunduğun konum bir dizin değil", "line-error");
      return;
    }
    // Real Unix behavior: a leading "." makes an entry hidden by name
    // alone, on top of any explicit `hidden` flag.
    const entries = Object.entries(node.children || {}).filter(
      ([name, v]) => showHidden || (!v.hidden && !name.startsWith("."))
    );
    if (entries.length === 0) {
      print("(boş)", "line-dim");
      return;
    }
    print(
      entries
        .map(([name, v]) => (v.type === "dir" ? name + "/" : name))
        .join("   ")
    );
  },

  cd(args) {
    if (args.length === 0) {
      state.cwdPath = ["/"];
      return;
    }
    const target = normalizePath(args[0]);
    const node = resolveNode(target);
    if (!node) {
      print(`cd: ${args[0]}: böyle bir dizin yok`, "line-error");
      return;
    }
    if (node.type !== "dir") {
      print(`cd: ${args[0]}: bir dizin değil`, "line-error");
      return;
    }
    state.cwdPath = target;
  },

  cat(args) {
    if (args.length === 0) {
      print("cat: dosya adı belirtmelisin", "line-error");
      return;
    }
    const target = normalizePath(args[0]);
    const node = resolveNode(target);
    if (!node) {
      print(`cat: ${args[0]}: böyle bir dosya yok`, "line-error");
      return;
    }
    if (node.type !== "file") {
      print(`cat: ${args[0]}: bu bir dizin`, "line-error");
      return;
    }
    print(node.content);
  },

  pwd() {
    print(cwdString());
  },

  whoami() {
    print("guest — ama biliyoruz ki asıl merak ettiğin kişi ben değilim.");
  },

  clear() {
    outputEl.innerHTML = "";
  },

  sudo() {
    print("guest bu kullanıcı için sudoers dosyasında değil. Bu olay bildirilecek. (bildirilmeyecek)", "line-error");
  },

  psql() {
    state.mode = "psql";
    updatePrompt();
    print("psql (16.4)");
    print("Yardım için \\? yaz.");
    print("");
    print("kayra_db veritabanına bağlanıldı.", "line-dim");
  },

  docker(args) {
    const sub = args[0];
    if (!sub || sub === "ps") {
      const all = args.includes("-a");
      print("CONTAINER ID   IMAGE       STATUS                     NAMES");
      if (state.dockerRunning) {
        print("a1b2c3d4e5f6   cv-vault    Up (healthy)               cv-vault");
      } else if (all) {
        print("a1b2c3d4e5f6   cv-vault    Exited (0)                 cv-vault");
      } else {
        print("(çalışan container yok — 'docker ps -a' dursanları da gösterir)", "line-dim");
      }
      return;
    }
    if (sub === "start") {
      const name = args[1];
      if (name !== "cv-vault") {
        print(`Error: No such container: ${name || "(belirtilmedi)"}`, "line-error");
        return;
      }
      state.dockerRunning = true;
      print("cv-vault");
      print("(container başlatıldı — şimdi içine girip kilidi açman lazım)", "line-dim");
      return;
    }
    if (sub === "exec") {
      if (!state.dockerRunning) {
        print("Error response from daemon: Container cv-vault is not running", "line-error");
        return;
      }
      // Standard docker syntax: docker exec [flags] <container> <command> [args]
      let rest = args.slice(1).filter((a) => a !== "-it" && a !== "-i" && a !== "-t");
      const nameIdx = rest.indexOf("cv-vault");
      const cmdArgs = nameIdx >= 0 ? rest.slice(nameIdx + 1) : rest;

      if (cmdArgs[0] === "ls") {
        // Deliberately generic — a real minimal container's root dir.
        // Doesn't reveal the vault filename; you still need the DB query.
        print("bin  dev  etc  home  lib  proc  root  tmp  usr  var");
        return;
      }

      if (cmdArgs[0] === "cat") {
        const target = (cmdArgs[1] || "").replace(/^\/+/, "");
        if (!target) {
          print("cat: dosya adı belirtmelisin", "line-error");
          return;
        }
        if (target === VAULT_FILENAME) {
          revealCV();
          return;
        }
        print(`cat: ${cmdArgs[1]}: No such file or directory`, "line-error");
        return;
      }

      print(`OCI runtime exec failed: exec failed: unable to start container process: exec: "${cmdArgs[0] || ""}": executable file not found`, "line-error");
      return;
    }
    print(`docker: '${sub}' bilinmeyen bir komut`, "line-error");
  },
};

// ---------------------------------------------------------------------
// psql "mode" commands — deliberately tolerant, not a real SQL parser
// ---------------------------------------------------------------------

function handlePsqlInput(raw) {
  const trimmed = raw.trim();
  const cleaned = trimmed.replace(/;\s*$/, "");

  if (trimmed === "\\q" || trimmed === "exit" || trimmed === "quit") {
    state.mode = "shell";
    updatePrompt();
    return;
  }

  if (trimmed === "\\dt") {
    print("           List of relations");
    print(" Schema |     Name      | Type  ");
    print("--------+---------------+-------");
    for (const t of Object.keys(DB_TABLES)) {
      print(` public | ${t.padEnd(13)} | table`);
    }
    return;
  }

  if (trimmed === "\\?") {
    print("  \\dt        tabloları listele");
    print("  \\q         çıkış");
    print("  SELECT ...  standart SQL");
    return;
  }

  const selectMatch = cleaned.match(/^select\s+(.+?)\s+from\s+(\w+)(?:\s+where\s+(.+))?$/i);
  if (selectMatch) {
    const [, cols, tableName, whereClause] = selectMatch;
    const table = DB_TABLES[tableName.toLowerCase()];
    if (!table) {
      print(`ERROR:  relation "${tableName}" does not exist`, "line-error");
      return;
    }

    let rows = table;
    if (whereClause) {
      const condMatch = whereClause.match(/(\w+)\s*=\s*'([^']*)'/);
      if (condMatch) {
        const [, field, value] = condMatch;
        rows = rows.filter(
          (r) => String(r[field]).toLowerCase() === value.toLowerCase()
        );
      }
    }

    if (rows.length === 0) {
      print("(0 rows)", "line-dim");
      return;
    }

    const wantAll = cols.trim() === "*";
    const requestedCols = wantAll
      ? Object.keys(rows[0])
      : cols.split(",").map((c) => c.trim());

    printTable(requestedCols, rows);
    print(`(${rows.length} row${rows.length > 1 ? "s" : ""})`, "line-dim");
    return;
  }

  print(`ERROR:  syntax error at or near "${trimmed.split(/\s+/)[0] || ""}"`, "line-error");
  print("İpucu: SELECT ... FROM ... [WHERE kolon = 'değer']", "line-dim");
}

function printTable(cols, rows) {
  const widths = cols.map((c) =>
    Math.max(c.length, ...rows.map((r) => String(r[c] ?? "").length))
  );
  print(cols.map((c, i) => c.padEnd(widths[i])).join(" | "));
  print(widths.map((w) => "-".repeat(w + 1)).join("+"));
  for (const row of rows) {
    print(cols.map((c, i) => String(row[c] ?? "").padEnd(widths[i])).join(" | "));
  }
}

// ---------------------------------------------------------------------
// CV reveal
// ---------------------------------------------------------------------

let revealed = false;

function revealCV() {
  if (revealed) {
    print("Zaten kilidi açtın. Aşağı kaydır.", "line-dim");
    return;
  }
  revealed = true;
  print("Unlocking cv-vault...", "line-success");
  print("done.", "line-success");

  const href = CV_CONFIG.type === "download" ? CV_CONFIG.url : CV_CONFIG.url;
  const attrs = CV_CONFIG.type === "download" ? `download` : `target="_blank" rel="noopener"`;

  printHTML(
    `<div class="reveal-card">
      Tebrikler — buraya kadar geldiysen muhtemelen zaten işe alınmayı hak ediyorsun.<br/>
      <a class="btn" href="${href}" ${attrs}>⬇ ${CV_CONFIG.label}</a>
    </div>`
  );
}

// ---------------------------------------------------------------------
// Input loop
// ---------------------------------------------------------------------

function runShellCommand(raw) {
  const parts = raw.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return;
  const [cmd, ...args] = parts;

  if (cmd === "rm" && args.includes("-rf")) {
    print("Güzel deneme. Burası production değil ama yine de hayır.", "line-error");
    return;
  }

  const handler = SHELL_COMMANDS[cmd];
  if (!handler) {
    print(`${cmd}: komut bulunamadı`, "line-error");
    print("'help' yazarak mevcut komutları görebilirsin.", "line-dim");
    return;
  }
  handler(args);
}

function handleSubmit() {
  const raw = inputEl.value;
  inputEl.value = "";

  printCommandEcho(promptString(), raw);
  lastTabValue = null;

  if (raw.trim().length > 0) {
    state.history.push(raw);
  }
  state.historyIndex = state.history.length;

  if (state.mode === "psql") {
    handlePsqlInput(raw);
  } else {
    runShellCommand(raw);
  }

  updatePrompt();
  scrollToBottom();
}

// ---------------------------------------------------------------------
// Tab completion — mirrors bash/readline: a unique match is completed,
// several matches are completed up to their common prefix, and a second
// Tab on the same input lists the candidates.
// ---------------------------------------------------------------------

const VISIBLE_COMMANDS = ["cat", "cd", "clear", "docker", "help", "ls", "psql", "pwd", "whoami"];
const DOCKER_SUBCOMMANDS = ["exec", "ps", "start"];
const PSQL_META = ["\\?", "\\dt", "\\q"];
const SQL_KEYWORDS = ["from", "select", "where"];

let lastTabValue = null;

function commonPrefix(words) {
  let prefix = words[0] || "";
  for (const w of words) {
    while (!w.startsWith(prefix)) prefix = prefix.slice(0, -1);
  }
  return prefix;
}

// Candidates are { text, display, final }: `text` replaces the token,
// `display` is what the listing shows, `final` adds a trailing space.
function wordCandidates(words, token) {
  return words
    .filter((w) => w.startsWith(token))
    .map((w) => ({ text: w, display: w, final: true }));
}

function pathCandidates(token, dirsOnly) {
  const slash = token.lastIndexOf("/");
  const dirPart = slash >= 0 ? token.slice(0, slash + 1) : "";
  const namePart = slash >= 0 ? token.slice(slash + 1) : token;
  const node = dirPart ? resolveNode(normalizePath(dirPart)) : cwdNode();
  if (!node || node.type !== "dir") return [];
  return Object.entries(node.children || {})
    .filter(([name, v]) => !dirsOnly || v.type === "dir")
    .filter(([name]) => name.startsWith(namePart))
    // Like bash: dotfiles are offered only once you type the dot.
    .filter(([name]) => namePart.startsWith(".") || !name.startsWith("."))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, v]) => {
      const isDir = v.type === "dir";
      return {
        text: dirPart + name + (isDir ? "/" : ""),
        display: name + (isDir ? "/" : ""),
        final: !isDir,
      };
    });
}

function shellCandidates(before, token) {
  const words = before.split(/\s+/).filter(Boolean);
  if (words.length === 0) return wordCandidates(VISIBLE_COMMANDS, token);
  const cmd = words[0];
  if (cmd === "cd") return pathCandidates(token, true);
  if (cmd === "cat" || cmd === "ls") {
    return token.startsWith("-") ? [] : pathCandidates(token, false);
  }
  if (cmd === "docker") {
    if (words.length === 1) return wordCandidates(DOCKER_SUBCOMMANDS, token);
    if ((words[1] === "start" || words[1] === "exec") && !words.includes("cv-vault")) {
      return token.startsWith("-") ? [] : wordCandidates(["cv-vault"], token);
    }
  }
  return [];
}

function psqlCandidates(before, token) {
  if (token.startsWith("\\")) return wordCandidates(PSQL_META, token);
  const words = before.split(/\s+/).filter(Boolean);
  const prev = (words[words.length - 1] || "").toLowerCase();
  if (prev === "from") return wordCandidates(Object.keys(DB_TABLES), token.toLowerCase());
  if (!token) return [];
  const upper = token === token.toUpperCase();
  return wordCandidates(SQL_KEYWORDS, token.toLowerCase()).map((c) =>
    upper ? { ...c, text: c.text.toUpperCase(), display: c.display.toUpperCase() } : c
  );
}

function handleTab() {
  const value = inputEl.value;
  const cursor = inputEl.selectionStart ?? value.length;
  const head = value.slice(0, cursor);
  const tail = value.slice(cursor);
  const tokenStart = head.search(/\S*$/);
  const before = head.slice(0, tokenStart);
  const token = head.slice(tokenStart);

  const candidates =
    state.mode === "psql" ? psqlCandidates(before, token) : shellCandidates(before, token);
  if (candidates.length === 0) return;

  let completed;
  if (candidates.length === 1) {
    completed = candidates[0].text + (candidates[0].final && !tail.startsWith(" ") ? " " : "");
  } else {
    completed = commonPrefix(candidates.map((c) => c.text));
  }

  if (completed.length > token.length) {
    inputEl.value = before + completed + tail;
    const pos = (before + completed).length;
    inputEl.setSelectionRange(pos, pos);
    lastTabValue = null;
    return;
  }

  if (candidates.length > 1) {
    if (lastTabValue === value) {
      printCommandEcho(promptString(), value);
      print(candidates.map((c) => c.display).join("   "));
      scrollToBottom();
      lastTabValue = null;
    } else {
      lastTabValue = value;
    }
  }
}

inputEl.addEventListener("keydown", (e) => {
  if (e.key === "Tab") {
    e.preventDefault();
    handleTab();
    return;
  }
  lastTabValue = null;
  if (e.key === "Enter") {
    handleSubmit();
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    if (state.historyIndex > 0) {
      state.historyIndex -= 1;
      inputEl.value = state.history[state.historyIndex] || "";
    }
  } else if (e.key === "ArrowDown") {
    e.preventDefault();
    if (state.historyIndex < state.history.length - 1) {
      state.historyIndex += 1;
      inputEl.value = state.history[state.historyIndex] || "";
    } else {
      state.historyIndex = state.history.length;
      inputEl.value = "";
    }
  }
});

document.getElementById("terminal").addEventListener("click", () => inputEl.focus());

// ---------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------

function boot() {
  print("kayra-shell v1.0.0 — connection established.", "line-dim");
  print("");
  print("Burada bir CV'nin gerçekten aranmaya değip değmediğini");
  print("test ediyorsun. 'help' ile başla, 'cat README.txt' iyi bir");
  print("ilk adım olabilir.");
  print("");
  updatePrompt();
  inputEl.focus();
}

boot();
