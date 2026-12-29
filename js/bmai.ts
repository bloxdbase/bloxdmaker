export type BmAiPage = "animation" | "cutscene" | "texturepack";

export interface BmAiConfig {
  page: BmAiPage;
  title: string;
  placeholder?: string;
  getCode(): string;
  applyCode?(code: string): void;
  getContext?(): string;
}

interface BmAiIssue {
  severity: "error" | "warning" | "info";
  line?: number | null;
  message: string;
  fix?: string;
}

interface BmAiResponse {
  verdict: "PASS" | "WARNING" | "ERROR";
  summary: string;
  answer: string;
  fixedCode?: string;
  issues: BmAiIssue[];
}

interface LocalSyntaxIssue {
  line: number;
  message: string;
}

function runLocalSyntaxCheck(code: string, page: BmAiPage): LocalSyntaxIssue[] {
  const issues: LocalSyntaxIssue[] = [];
  const trimmed = code.trim();
  if (!trimmed) {
    return [{ line: 1, message: "No code entered yet." }];
  }

  // Check balanced brackets, braces, parens ignoring strings & comments
  const stack: Array<{ char: string; line: number }> = [];
  const pairs: Record<string, string> = { ")": "(", "]": "[", "}": "{" };
  let line = 1;
  let inString: string | null = null;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < code.length; i += 1) {
    const ch = code[i];
    const next = code[i + 1];

    if (ch === "\n") {
      line += 1;
      inLineComment = false;
      continue;
    }
    if (inLineComment) continue;
    if (inBlockComment) {
      if (ch === "*" && next === "/") {
        inBlockComment = false;
        i += 1;
      }
      continue;
    }
    if (inString) {
      if (ch === "\\") {
        i += 1;
      } else if (ch === inString) {
        inString = null;
      }
      continue;
    }
    if (ch === "/" && next === "/") {
      inLineComment = true;
      i += 1;
      continue;
    }
    if (ch === "/" && next === "*") {
      inBlockComment = true;
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      inString = ch;
      continue;
    }
    if (ch === "(" || ch === "[" || ch === "{") {
      stack.push({ char: ch, line });
    } else if (ch === ")" || ch === "]" || ch === "}") {
      const top = stack.pop();
      if (!top || top.char !== pairs[ch]) {
        issues.push({
          line,
          message: `Unmatched closing "${ch}".`,
        });
      }
    }
  }

  if (inString) {
    issues.push({ line, message: `Unterminated string literal (${inString}).` });
  }
  if (inBlockComment) {
    issues.push({ line, message: "Unterminated /* block comment */." });
  }
  for (const unclosed of stack) {
    issues.push({
      line: unclosed.line,
      message: `Unclosed "${unclosed.char}".`,
    });
  }

  // If the snippet looks like JSON on texturepack page, verify JSON validity
  if (page === "texturepack" && trimmed.startsWith("{")) {
    try {
      JSON.parse(trimmed);
    } catch (err) {
      issues.push({
        line: 1,
        message: `Invalid JSON: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  }

  return issues.slice(0, 6);
}

function injectBmAiStyles(): void {
  if (document.getElementById("bm-ai-styles")) return;
  const style = document.createElement("style");
  style.id = "bm-ai-styles";
  style.textContent = `
    .bm-ai-dock {
      position: fixed;
      right: 20px;
      bottom: 20px;
      z-index: 900;
      font-family: Inter, system-ui, "Segoe UI", sans-serif;
    }
    .bm-ai-fab {
      display: inline-flex;
      align-items: center;
      gap: 9px;
      border: 1px solid #69dfa366;
      border-radius: 999px;
      background: linear-gradient(135deg, #1b2848 0%, #10192f 100%);
      color: #f4f7ff;
      padding: 10px 16px 10px 11px;
      font: 700 13px/1 Inter, system-ui, sans-serif;
      cursor: pointer;
      box-shadow: 0 12px 30px #0008, 0 0 0 1px #ffffff0d inset;
      transition: transform 0.16s ease, border-color 0.16s ease, box-shadow 0.16s ease;
    }
    .bm-ai-fab:hover {
      transform: translateY(-2px);
      border-color: #69dfa3;
      box-shadow: 0 16px 36px #000a, 0 0 18px #69dfa333;
    }
    .bm-ai-fab img {
      width: 24px;
      height: 24px;
      border-radius: 6px;
      display: block;
    }
    .bm-ai-fab-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #69dfa3;
      box-shadow: 0 0 8px #69dfa3;
    }
    .bm-ai-panel {
      position: fixed;
      right: 20px;
      bottom: 72px;
      width: min(410px, calc(100vw - 28px));
      max-height: min(640px, calc(100vh - 104px));
      display: flex;
      flex-direction: column;
      background: #0f172b;
      border: 1px solid #35476e;
      border-radius: 16px;
      box-shadow: 0 24px 60px #000b;
      overflow: hidden;
      z-index: 901;
      color: #eaf0ff;
    }
    .bm-ai-panel[hidden] {
      display: none !important;
    }
    .bm-ai-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 12px 14px;
      background: linear-gradient(135deg, #1a284a 0%, #111b33 100%);
      border-bottom: 1px solid #2b3c60;
    }
    .bm-ai-brand {
      display: flex;
      align-items: center;
      gap: 9px;
      min-width: 0;
    }
    .bm-ai-brand img {
      width: 26px;
      height: 26px;
      border-radius: 7px;
      flex: none;
    }
    .bm-ai-title {
      font-size: 13px;
      font-weight: 700;
      color: #f8fafc;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .bm-ai-sub {
      font-size: 11px;
      color: #8fa3c9;
    }
    .bm-ai-close {
      border: 0;
      background: #243354;
      color: #dbe6ff;
      width: 28px;
      height: 28px;
      border-radius: 8px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 14px;
      padding: 0;
      flex: none;
    }
    .bm-ai-close:hover {
      background: #334670;
    }
    .bm-ai-toolbar {
      display: flex;
      gap: 8px;
      padding: 12px 14px 10px;
      border-bottom: 1px solid #1f2c4a;
      background: #0c1426;
    }
    .bm-ai-test-btn {
      flex: 1;
      border: 0;
      border-radius: 10px;
      padding: 9px 12px;
      background: linear-gradient(135deg, #2fb87e 0%, #1f9264 100%);
      color: #061b12;
      font: 700 12px/1.2 Inter, system-ui, sans-serif;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 7px;
    }
    .bm-ai-test-btn:hover {
      filter: brightness(1.08);
    }
    .bm-ai-test-btn:disabled {
      opacity: 0.6;
      cursor: wait;
    }
    .bm-ai-clear-btn {
      border: 1px solid #2e4066;
      border-radius: 10px;
      padding: 9px 11px;
      background: #17233f;
      color: #c8d6f5;
      font: 600 12px/1.2 Inter, system-ui, sans-serif;
      cursor: pointer;
    }
    .bm-ai-clear-btn:hover {
      background: #223257;
    }
    .bm-ai-body {
      flex: 1;
      overflow-y: auto;
      padding: 12px 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      min-height: 150px;
    }
    .bm-ai-empty {
      font-size: 12px;
      line-height: 1.55;
      color: #96a8cc;
      background: #141f38;
      border: 1px dashed #2e4066;
      border-radius: 12px;
      padding: 12px;
    }
    .bm-ai-card {
      background: #131e38;
      border: 1px solid #2a3b61;
      border-radius: 12px;
      padding: 11px 12px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      font-size: 12px;
      line-height: 1.5;
    }
    .bm-ai-card.is-error {
      border-color: #f43f5e66;
      background: #231424;
    }
    .bm-ai-card.is-warning {
      border-color: #f59e0b66;
      background: #221d16;
    }
    .bm-ai-card.is-pass {
      border-color: #69dfa366;
      background: #102420;
    }
    .bm-ai-verdict-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .bm-ai-verdict {
      font-size: 11px;
      font-weight: 800;
      letter-spacing: 0.04em;
      padding: 2px 8px;
      border-radius: 6px;
      background: #243354;
      color: #f1f5ff;
    }
    .bm-ai-verdict.PASS {
      background: #69dfa330;
      color: #69dfa3;
    }
    .bm-ai-verdict.WARNING {
      background: #fbbf2430;
      color: #fcd34d;
    }
    .bm-ai-verdict.ERROR {
      background: #fb718530;
      color: #fda4af;
    }
    .bm-ai-summary {
      font-weight: 600;
      color: #f1f5ff;
    }
    .bm-ai-answer {
      color: #cbd7f0;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .bm-ai-issues {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .bm-ai-issue {
      background: #0b1224;
      border: 1px solid #263557;
      border-left: 3px solid #818cf8;
      border-radius: 8px;
      padding: 7px 9px;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .bm-ai-issue.sev-error {
      border-left-color: #fb7185;
    }
    .bm-ai-issue.sev-warning {
      border-left-color: #fbbf24;
    }
    .bm-ai-issue.sev-info {
      border-left-color: #69dfa3;
    }
    .bm-ai-issue-head {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 11px;
      font-weight: 700;
      color: #dbe6ff;
    }
    .bm-ai-issue-fix {
      font-size: 11px;
      color: #9ae6be;
    }
    .bm-ai-apply-btn {
      align-self: flex-start;
      border: 0;
      border-radius: 8px;
      padding: 7px 12px;
      background: #5969db;
      color: #ffffff;
      font: 700 12px/1.2 Inter, system-ui, sans-serif;
      cursor: pointer;
    }
    .bm-ai-apply-btn:hover {
      background: #7180f1;
    }
    .bm-ai-local-note {
      font-size: 11px;
      color: #9eb0d4;
    }
    .bm-ai-form {
      display: flex;
      gap: 8px;
      padding: 10px 12px 12px;
      border-top: 1px solid #1f2c4a;
      background: #0b1224;
    }
    .bm-ai-input {
      flex: 1;
      min-width: 0;
      background: #131e38;
      border: 1px solid #304269;
      color: #f4f7ff;
      border-radius: 10px;
      padding: 9px 11px;
      font: 12px/1.3 Inter, system-ui, sans-serif;
    }
    .bm-ai-input:focus {
      outline: none;
      border-color: #69dfa3;
    }
    .bm-ai-send {
      border: 0;
      border-radius: 10px;
      padding: 9px 13px;
      background: #5969db;
      color: #ffffff;
      font: 700 12px/1.2 Inter, system-ui, sans-serif;
      cursor: pointer;
      flex: none;
    }
    .bm-ai-send:hover {
      background: #7180f1;
    }
    .bm-ai-send:disabled {
      opacity: 0.55;
      cursor: wait;
    }
    .bm-ai-loading {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      color: #a9bbe0;
      font-size: 12px;
      padding: 8px 2px;
    }
    .bm-ai-spinner {
      width: 14px;
      height: 14px;
      border: 2px solid #334873;
      border-top-color: #69dfa3;
      border-radius: 50%;
      animation: bm-ai-spin 0.7s linear infinite;
    }
    @keyframes bm-ai-spin {
      to { transform: rotate(360deg); }
    }
    @media (max-width: 520px) {
      .bm-ai-dock {
        right: 12px;
        bottom: 12px;
      }
      .bm-ai-panel {
        right: 12px;
        bottom: 64px;
        width: calc(100vw - 24px);
      }
    }
  `;
  document.head.appendChild(style);
}

export function initBmAi(config: BmAiConfig): void {
  injectBmAiStyles();

  const dock = document.createElement("div");
  dock.className = "bm-ai-dock";

  const fab = document.createElement("button");
  fab.type = "button";
  fab.className = "bm-ai-fab";
  fab.setAttribute("aria-expanded", "false");
  fab.setAttribute("aria-controls", "bm-ai-panel");

  const fabIcon = document.createElement("img");
  fabIcon.src = "assets/bloxdmaker-icon.svg";
  fabIcon.alt = "";
  const fabLabel = document.createElement("span");
  fabLabel.textContent = "BM AI";
  const fabDot = document.createElement("span");
  fabDot.className = "bm-ai-fab-dot";
  fab.append(fabIcon, fabLabel, fabDot);

  const panel = document.createElement("section");
  panel.id = "bm-ai-panel";
  panel.className = "bm-ai-panel";
  panel.hidden = true;
  panel.setAttribute("aria-label", config.title);

  // Header
  const header = document.createElement("div");
  header.className = "bm-ai-header";
  const brand = document.createElement("div");
  brand.className = "bm-ai-brand";
  const brandIcon = document.createElement("img");
  brandIcon.src = "assets/bloxdmaker-icon.svg";
  brandIcon.alt = "BM AI";
  const brandText = document.createElement("div");
  const titleEl = document.createElement("div");
  titleEl.className = "bm-ai-title";
  titleEl.textContent = config.title;
  const subEl = document.createElement("div");
  subEl.className = "bm-ai-sub";
  subEl.textContent = "Fast Bloxd.io code checker & helper";
  brandText.append(titleEl, subEl);
  brand.append(brandIcon, brandText);

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "bm-ai-close";
  closeBtn.setAttribute("aria-label", "Close BM AI");
  closeBtn.textContent = "×";
  header.append(brand, closeBtn);

  // Toolbar
  const toolbar = document.createElement("div");
  toolbar.className = "bm-ai-toolbar";
  const testBtn = document.createElement("button");
  testBtn.type = "button";
  testBtn.className = "bm-ai-test-btn";
  testBtn.textContent = "Test code for errors";
  const clearBtn = document.createElement("button");
  clearBtn.type = "button";
  clearBtn.className = "bm-ai-clear-btn";
  clearBtn.textContent = "Clear";
  toolbar.append(testBtn, clearBtn);

  // Body
  const body = document.createElement("div");
  body.className = "bm-ai-body";

  const showEmptyState = (): void => {
    body.replaceChildren();
    const empty = document.createElement("div");
    empty.className = "bm-ai-empty";
    empty.textContent =
      "Click “Test code for errors” to run a fast syntax and Bloxd.io API check, or ask BM AI a question below.";
    body.appendChild(empty);
  };
  showEmptyState();

  // Ask form
  const form = document.createElement("form");
  form.className = "bm-ai-form";
  const input = document.createElement("input");
  input.type = "text";
  input.className = "bm-ai-input";
  input.placeholder = config.placeholder || "Ask BM AI about your code…";
  input.maxLength = 1000;
  const sendBtn = document.createElement("button");
  sendBtn.type = "submit";
  sendBtn.className = "bm-ai-send";
  sendBtn.textContent = "Ask";
  form.append(input, sendBtn);

  panel.append(header, toolbar, body, form);
  dock.append(fab);
  document.body.append(panel, dock);

  let busy = false;

  const setOpen = (open: boolean): void => {
    panel.hidden = !open;
    fab.setAttribute("aria-expanded", String(open));
    if (open) input.focus();
  };

  fab.addEventListener("click", () => setOpen(Boolean(panel.hidden)));
  closeBtn.addEventListener("click", () => setOpen(false));
  clearBtn.addEventListener("click", showEmptyState);

  const renderErrorCard = (message: string): void => {
    const card = document.createElement("div");
    card.className = "bm-ai-card is-error";
    const row = document.createElement("div");
    row.className = "bm-ai-verdict-row";
    const badge = document.createElement("span");
    badge.className = "bm-ai-verdict ERROR";
    badge.textContent = "ERROR";
    row.appendChild(badge);
    const bodyText = document.createElement("div");
    bodyText.className = "bm-ai-answer";
    bodyText.textContent = message;
    card.append(row, bodyText);
    body.appendChild(card);
    body.scrollTop = body.scrollHeight;
  };

  const renderResultCard = (
    data: BmAiResponse,
    localIssues: LocalSyntaxIssue[],
    elapsedMs: number,
  ): void => {
    const card = document.createElement("div");
    const statusClass =
      data.verdict === "PASS"
        ? "is-pass"
        : data.verdict === "WARNING"
          ? "is-warning"
          : "is-error";
    card.className = `bm-ai-card ${statusClass}`;

    const row = document.createElement("div");
    row.className = "bm-ai-verdict-row";
    const badge = document.createElement("span");
    badge.className = `bm-ai-verdict ${data.verdict}`;
    badge.textContent = data.verdict;
    const timing = document.createElement("span");
    timing.className = "bm-ai-local-note";
    timing.textContent = `${(elapsedMs / 1000).toFixed(2)}s`;
    row.append(badge, timing);
    card.appendChild(row);

    if (data.summary) {
      const summary = document.createElement("div");
      summary.className = "bm-ai-summary";
      summary.textContent = data.summary;
      card.appendChild(summary);
    }

    if (data.answer) {
      const ans = document.createElement("div");
      ans.className = "bm-ai-answer";
      ans.textContent = data.answer;
      card.appendChild(ans);
    }

    const combinedIssues: BmAiIssue[] = [
      ...localIssues.map((item) => ({
        severity: "error" as const,
        line: item.line,
        message: `Quick syntax check: ${item.message}`,
      })),
      ...(Array.isArray(data.issues) ? data.issues : []),
    ];

    if (combinedIssues.length > 0) {
      const list = document.createElement("ul");
      list.className = "bm-ai-issues";
      for (const issue of combinedIssues) {
        const li = document.createElement("li");
        const sev =
          issue.severity === "error" ||
          issue.severity === "warning" ||
          issue.severity === "info"
            ? issue.severity
            : "info";
        li.className = `bm-ai-issue sev-${sev}`;

        const head = document.createElement("div");
        head.className = "bm-ai-issue-head";
        const lineTag =
          typeof issue.line === "number" && issue.line > 0
            ? `Line ${issue.line} · `
            : "";
        head.textContent = `${lineTag}${sev.toUpperCase()}`;
        li.appendChild(head);

        const msg = document.createElement("div");
        msg.textContent = issue.message;
        li.appendChild(msg);

        if (issue.fix) {
          const fix = document.createElement("div");
          fix.className = "bm-ai-issue-fix";
          fix.textContent = `Fix: ${issue.fix}`;
          li.appendChild(fix);
        }
        list.appendChild(li);
      }
      card.appendChild(list);
    }

    if (data.fixedCode && data.fixedCode.trim() && config.applyCode) {
      const applyBtn = document.createElement("button");
      applyBtn.type = "button";
      applyBtn.className = "bm-ai-apply-btn";
      applyBtn.textContent = "Apply Fix";
      const fixed = data.fixedCode;
      applyBtn.addEventListener("click", () => {
        config.applyCode?.(fixed);
        applyBtn.textContent = "Applied!";
        applyBtn.disabled = true;
      });
      card.appendChild(applyBtn);
    }

    body.appendChild(card);
    body.scrollTop = body.scrollHeight;
  };

  const runRequest = async (action: "test" | "ask", promptText = ""): Promise<void> => {
    if (busy) return;
    busy = true;
    testBtn.disabled = true;
    sendBtn.disabled = true;

    const code = config.getCode();
    const context = config.getContext ? config.getContext() : "";
    const localIssues = action === "test" ? runLocalSyntaxCheck(code, config.page) : [];

    // Clear initial empty placeholder
    if (body.querySelector(".bm-ai-empty")) {
      body.replaceChildren();
    }

    if (action === "ask" && promptText) {
      const qCard = document.createElement("div");
      qCard.className = "bm-ai-card";
      qCard.style.background = "#182647";
      const qLabel = document.createElement("div");
      qLabel.className = "bm-ai-local-note";
      qLabel.textContent = "You";
      const qText = document.createElement("div");
      qText.textContent = promptText;
      qCard.append(qLabel, qText);
      body.appendChild(qCard);
    }

    const loading = document.createElement("div");
    loading.className = "bm-ai-loading";
    const spinner = document.createElement("span");
    spinner.className = "bm-ai-spinner";
    const loadingText = document.createElement("span");
    loadingText.textContent =
      action === "test" ? "BM AI is testing your code…" : "BM AI is thinking…";
    loading.append(spinner, loadingText);
    body.appendChild(loading);
    body.scrollTop = body.scrollHeight;

    const started = performance.now();
    try {
      const response = await fetch("/api/bm-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          page: config.page,
          action,
          code,
          prompt: promptText,
          context,
        }),
      });
      const payload = (await response.json().catch(() => null)) as
        | (BmAiResponse & { error?: string })
        | null;
      loading.remove();

      if (!response.ok) {
        renderErrorCard(
          payload?.error || `BM AI request failed (HTTP ${response.status}).`,
        );
        return;
      }
      if (!payload || !payload.verdict) {
        renderErrorCard("BM AI returned an unexpected response.");
        return;
      }
      renderResultCard(payload, localIssues, performance.now() - started);
    } catch (error) {
      loading.remove();
      renderErrorCard(
        `Could not reach BM AI: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      busy = false;
      testBtn.disabled = false;
      sendBtn.disabled = false;
    }
  };

  testBtn.addEventListener("click", () => {
    void runRequest("test");
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    input.value = "";
    void runRequest("ask", text);
  });
}
