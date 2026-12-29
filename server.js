import "dotenv/config";
import { GoogleGenAI } from "@google/genai";
import express from "express";
import { existsSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT) || 3000;
const host = "0.0.0.0";

const app = express();
app.use(express.json({ limit: "64kb" }));

const ALLOWED_PAGES = new Set(["animation", "cutscene", "texturepack"]);
const ALLOWED_ACTIONS = new Set(["test", "ask"]);

const SYSTEM_PROMPTS = {
  animation: [
    "You are BM AI, a fast, sharp Bloxd.io World Code debugger and animation expert inside BloxdMaker Animation Maker.",
    "Check JavaScript code using api.animateEntity(entityId, { animationDurationMs, loop, nodeAnimations }, argA, argB).",
    "Valid Bloxd player node names include HeadMesh, TorsoNode, ArmLeftMesh, ArmRightMesh, LegLeftMesh, LegRightMesh.",
    "Verify timeline entries have timeFraction in [0, 1] sorted ascending, position: [x, y, z], rotation: [x, y, z] in radians, valid JS syntax, positive animationDurationMs, and boolean loop.",
    "If there are issues, explain them clearly with exact line numbers when possible and return corrected runnable JS in fixedCode. If the code is clean and valid, return verdict PASS and omit fixedCode (or leave it empty).",
    "Keep summary to 1 crisp sentence and answer concise and practical.",
  ].join(" "),
  cutscene: [
    "You are BM AI, a fast, sharp Bloxd.io World Code debugger and camera cutscene expert inside BloxdMaker Cutscene Maker.",
    "Check JavaScript code using api.setClientOption(playerId, \"gameCamera\", options).",
    "For follow mode, valid fields include mode: \"follow\", target (entity/player id), offset: [x, y, z], offsetSpace: \"target\" | \"world\", avoidTerrain: boolean.",
    "For path mode, valid fields include mode: \"path\", keyframes: [{ timeMs, position: [x, y, z], lookAt: [x, y, z] }] with sorted non-negative timeMs numbers and 3-number arrays.",
    "Catch syntax errors, wrong types, missing commas, invalid mode or offsetSpace values, malformed arrays, and bad timeMs ordering.",
    "If there are issues, return corrected runnable JS in fixedCode so the user can click Apply Fix and immediately preview it. If the code is clean and valid, return verdict PASS and leave fixedCode empty.",
    "Keep summary to 1 crisp sentence and answer concise and practical.",
  ].join(" "),
  texturepack: [
    "You are BM AI, a fast, sharp Bloxd.io texture pack, CSS, and manifest.json expert inside BloxdMaker Texture Pack Maker.",
    "Check custom UI CSS or JSON snippets for syntax errors, unclosed braces/rules, invalid property names or values, broken selectors, or Bloxd texture pack manifest issues.",
    "Remember Bloxd.io texture packs commonly organize textures/, models/, skyboxes/, css/styles.css, and manifest.json.",
    "If there are issues, return corrected CSS/JSON in fixedCode when applicable. If valid, return verdict PASS and leave fixedCode empty.",
    "Keep summary to 1 crisp sentence and answer concise and practical.",
  ].join(" "),
};

const BM_AI_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    verdict: {
      type: "string",
      enum: ["PASS", "WARNING", "ERROR"],
    },
    summary: { type: "string" },
    answer: { type: "string" },
    fixedCode: { type: "string" },
    issues: {
      type: "array",
      items: {
        type: "object",
        properties: {
          severity: { type: "string", enum: ["error", "warning", "info"] },
          line: { type: "integer" },
          message: { type: "string" },
          fix: { type: "string" },
        },
        required: ["severity", "message"],
      },
    },
  },
  required: ["verdict", "summary", "answer", "issues"],
};

let geminiClient = null;
function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return geminiClient;
}

app.post("/api/bm-ai", async (req, res) => {
  try {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const page = typeof body.page === "string" ? body.page : "";
    const action = typeof body.action === "string" ? body.action : "test";
    const code = typeof body.code === "string" ? body.code : "";
    const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
    const context = typeof body.context === "string" ? body.context.trim() : "";

    if (!ALLOWED_PAGES.has(page)) {
      res.status(400).json({ error: "Invalid maker page parameter." });
      return;
    }
    if (!ALLOWED_ACTIONS.has(action)) {
      res.status(400).json({ error: "Invalid BM AI action parameter." });
      return;
    }
    if (code.length > 32000) {
      res.status(400).json({ error: "Code is too large (max 32,000 characters)." });
      return;
    }
    if (prompt.length > 2000) {
      res.status(400).json({ error: "Prompt is too long (max 2,000 characters)." });
      return;
    }
    if (context.length > 4000) {
      res.status(400).json({ error: "Context is too long (max 4,000 characters)." });
      return;
    }
    if (action === "ask" && !prompt) {
      res.status(400).json({ error: "Please enter a question for BM AI." });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: "BM AI is not configured on this server (missing GEMINI_API_KEY).",
      });
      return;
    }

    const userParts = [];
    if (action === "test") {
      userParts.push(
        "Test the following code thoroughly for syntax errors, Bloxd.io API mistakes, type bugs, and edge cases. Provide fixedCode only if changes are needed.",
      );
    } else {
      userParts.push(`User request: ${prompt}`);
    }
    if (context) {
      userParts.push(`Workspace context:\n${context}`);
    }
    userParts.push(
      `Current code:\n\`\`\`\n${code || "(empty)"}\n\`\`\``,
    );

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      system_instruction: SYSTEM_PROMPTS[page],
      input: userParts.join("\n\n"),
      store: false,
      generation_config: {
        thinking_level: "low",
      },
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: BM_AI_RESPONSE_SCHEMA,
      },
    });

    const rawText = (interaction.output_text || "").trim();
    if (!rawText) {
      res.status(502).json({ error: "BM AI returned an empty response." });
      return;
    }

    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      res.status(502).json({ error: "BM AI returned invalid JSON output." });
      return;
    }

    const verdict =
      parsed.verdict === "PASS" ||
      parsed.verdict === "WARNING" ||
      parsed.verdict === "ERROR"
        ? parsed.verdict
        : "WARNING";

    res.json({
      verdict,
      summary: typeof parsed.summary === "string" ? parsed.summary : "",
      answer: typeof parsed.answer === "string" ? parsed.answer : "",
      fixedCode: typeof parsed.fixedCode === "string" ? parsed.fixedCode : "",
      issues: Array.isArray(parsed.issues) ? parsed.issues.slice(0, 12) : [],
    });
  } catch (error) {
    console.error("BM AI error:", error);
    const message =
      error instanceof Error ? error.message : "Unexpected BM AI server error.";
    res.status(500).json({ error: message });
  }
});

function setAssetHeaders(res, filePath) {
  if (filePath.endsWith(".glb")) {
    res.setHeader("Content-Type", "model/gltf-binary");
  } else if (filePath.endsWith(".md")) {
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
  }
}

app.use(
  "/assets",
  express.static(join(root, "assets"), {
    dotfiles: "deny",
    setHeaders: setAssetHeaders,
  }),
);

app.use(
  "/js/build",
  express.static(join(root, "js", "build"), {
    dotfiles: "deny",
  }),
);

app.get("/js/page-transitions.js", (_req, res) => {
  res.sendFile(join(root, "js", "page-transitions.js"));
});

const releasesFile = join(root, "RELEASES.md");
if (existsSync(releasesFile)) {
  const sendReleases = (_req, res) => {
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    res.sendFile(releasesFile);
  };
  app.get("/RELEASES.md", sendReleases);
  app.get("/releases.md", sendReleases);
}

app.get("/texturepackmaker.html", (_req, res) => {
  res.sendFile(join(root, "tpackmaker.html"));
});

const allowedHtml = new Set(
  readdirSync(root).filter((entry) => entry.endsWith(".html")),
);

app.get("/", (_req, res) => {
  res.sendFile(join(root, "index.html"));
});

app.get("/:page", (req, res, next) => {
  const page = req.params.page;
  if (allowedHtml.has(page)) {
    res.sendFile(resolve(root, page));
    return;
  }
  next();
});

app.use((_req, res) => {
  res.status(404).send("Not found");
});

app.listen(port, host, () => {
  console.log(`BloxdMaker running at http://${host}:${port}`);
});
