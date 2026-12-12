// Local-only flyer reader that uses your Claude Code login instead of an API key.
// Each flyer goes into its own throwaway folder. Claude runs there with only the
// Read tool and dontAsk permissions, so it can look at the flyer and nothing else.
import { query } from "@anthropic-ai/claude-agent-sdk";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";

const EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };

export async function extractWithLogin({ Flyer, system, prompt, imageUrl }) {
  const dir = await mkdtemp(join(tmpdir(), "crumbs-flyer-"));
  try {
    let file = null;
    if (imageUrl) {
      const r = await fetch(imageUrl).catch(() => null);
      const type = r?.ok ? (r.headers.get("content-type") || "").split(";")[0] : "";
      if (EXT[type]) {
        file = `flyer.${EXT[type]}`;
        await writeFile(join(dir, file), Buffer.from(await r.arrayBuffer()));
      }
    }
    const env = { ...process.env };
    delete env.ANTHROPIC_API_KEY; // force the Claude Code login
    delete env.ANTHROPIC_AUTH_TOKEN;

    let out = null;
    for await (const m of query({
      prompt: `${prompt}\n\n${file ? `The flyer image is ./${file}. Read it before answering.` : "No image is available."}`,
      options: {
        cwd: dir,
        tools: ["Read"],
        permissionMode: "dontAsk",
        settingSources: [],
        persistSession: false,
        maxTurns: 4,
        systemPrompt: system,
        outputFormat: { type: "json_schema", schema: z.toJSONSchema(Flyer, { target: "draft-7" }) },
        env,
      },
    })) {
      if (m.type === "result") {
        if (m.subtype !== "success" || m.is_error || !m.structured_output) throw new Error(`Claude login run failed: ${m.subtype}${m.errors ? " " + m.errors.join("; ") : ""}`);
        out = Flyer.parse(m.structured_output);
      }
    }
    return out;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
