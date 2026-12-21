import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";

async function startServer() {
  const app = express();
  const PORT = 3000;

  // 0. API: Fetch latest scenarios.ts from allowlisted public GitHub repos (fallback for restricted browsers)
  const ALLOWED_GITHUB_REPOS = new Set([
    "towaz-pfs/Adv_Player",
    "micchy-ken/Adv_Player",
    "towaz-pfs/VisuNov",
  ]);
  app.get("/api/github-scenarios", async (req, res) => {
    const requestedOwner = typeof req.query.owner === "string" ? req.query.owner : "towaz-pfs";
    const requestedRepo = typeof req.query.repo === "string" ? req.query.repo : "Adv_Player";
    const repoKey = `${requestedOwner}/${requestedRepo}`;
    const [owner, repo] = ALLOWED_GITHUB_REPOS.has(repoKey)
      ? [requestedOwner, requestedRepo]
      : ["towaz-pfs", "Adv_Player"];
    const branches = ["main", "master"];
    const cacheBuster = Date.now();
    const commitShaRegex = /^[0-9a-f]{7,40}$/i;

    for (const branch of branches) {
      let commitSha: string | undefined;
      let etag: string | undefined;

      // 1. Resolve latest commit SHA first
      const commitUrl = `https://api.github.com/repos/${owner}/${repo}/commits/${encodeURIComponent(branch)}`;
      try {
        const commitRes = await fetch(commitUrl, {
          headers: {
            Accept: "application/vnd.github.sha",
            "Cache-Control": "no-cache",
            "User-Agent": "adv-scenario-editor",
          },
          signal: AbortSignal.timeout(10000),
        });
        if (commitRes.ok) {
          const shaText = (await commitRes.text()).trim();
          if (commitShaRegex.test(shaText)) {
            commitSha = shaText;
            etag = commitRes.headers.get("etag") || undefined;
          }
        }
      } catch {
        // Fall through to branch-level fetches
      }

      // 2. Fetch scenarios.ts at commit SHA via raw.githubusercontent.com (immutable, zero CDN lag)
      if (commitSha) {
        const shaRawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(commitSha)}/src/data/scenarios.ts`;
        try {
          const shaRawRes = await fetch(shaRawUrl, {
            headers: { "Cache-Control": "no-cache" },
            signal: AbortSignal.timeout(10000),
          });
          if (shaRawRes.ok) {
            const sourceCode = await shaRawRes.text();
            return res.json({ success: true, owner, repo, branch, commitSha, etag, sourceCode });
          }
        } catch {
          // Fall through to Contents API
        }
      }

      // 3. Fallback to GitHub Contents API
      const refParam = commitSha || branch;
      const apiUrl = `https://api.github.com/repos/${owner}/${repo}/contents/src/data/scenarios.ts?ref=${encodeURIComponent(refParam)}`;
      try {
        const response = await fetch(apiUrl, {
          headers: {
            Accept: "application/vnd.github.v3.raw",
            "Cache-Control": "no-cache",
            "User-Agent": "adv-scenario-editor",
          },
          signal: AbortSignal.timeout(10000),
        });
        if (response.ok) {
          const sourceCode = await response.text();
          return res.json({ success: true, owner, repo, branch, commitSha, etag, sourceCode });
        }
      } catch {
        // Fall through to raw.githubusercontent.com
      }

      const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/src/data/scenarios.ts?t=${cacheBuster}`;
      try {
        const response = await fetch(rawUrl, {
          headers: { "Cache-Control": "no-cache" },
          signal: AbortSignal.timeout(10000),
        });
        if (response.ok) {
          const sourceCode = await response.text();
          return res.json({ success: true, owner, repo, branch, commitSha, etag, sourceCode });
        }
      } catch {
        // Try next branch
      }
    }
    return res.status(502).json({
      success: false,
      error: "GitHubから scenarios.ts を取得できませんでした。",
    });
  });

  // 1. Vite middleware setup
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
