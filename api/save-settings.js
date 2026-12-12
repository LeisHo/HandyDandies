// Vercel function behind the dev panel's Save/Reset: POST commits the settings dump to
// SETTINGS_FILE_PATH via GitHub's Contents API; GET reads it live from the API (the deployed static
// file is only as new as the last deploy).
// Env: GITHUB_TOKEN (fine-grained PAT, contents read+write), DEV_PANEL_SAVE_SECRET (POST only; client
// copy must match).
// Optional: GITHUB_REPO, GITHUB_BRANCH, SETTINGS_FILE_PATH.

const DEFAULT_REPO = 'LeisHo/HandyDandies';
const DEFAULT_BRANCH = 'main';
const DEFAULT_PATH = 'data/processed/dev-panel-settings.json';

module.exports = async (req, res) => {
    if (req.method !== 'POST' && req.method !== 'GET') {
        res.status(405).json({ ok: false, error: 'Method not allowed' });
        return;
    }

    const token = process.env.GITHUB_TOKEN;
    const secret = process.env.DEV_PANEL_SAVE_SECRET;
    // Report exactly which var is missing. DEV_PANEL_SAVE_SECRET gates only POST (a write); GET is a
    // read and needs only GITHUB_TOKEN.
    const missing = [];
    if (!token) missing.push('GITHUB_TOKEN');
    if (req.method === 'POST' && !secret) missing.push('DEV_PANEL_SAVE_SECRET');
    if (missing.length) {
        res.status(500).json({ ok: false, error: `Server not configured - missing: ${missing.join(', ')}` });
        return;
    }
    if (req.method === 'POST' && req.headers['x-dev-panel-secret'] !== secret) {
        res.status(401).json({ ok: false, error: 'Unauthorized' });
        return;
    }

    const repo = process.env.GITHUB_REPO || DEFAULT_REPO;
    const branch = process.env.GITHUB_BRANCH || DEFAULT_BRANCH;
    const path = process.env.SETTINGS_FILE_PATH || DEFAULT_PATH;
    const apiUrl = `https://api.github.com/repos/${repo}/contents/${path}`;
    const headers = {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json',
    };

    if (req.method === 'GET') {
        try {
            const getResp = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, { headers, cache: 'no-store' });
            if (getResp.status === 404) {
                res.status(200).json({ ok: true, settings: null }); // nothing saved yet -- not an error
                return;
            }
            if (!getResp.ok) {
                const errText = await getResp.text();
                res.status(502).json({ ok: false, error: `GitHub lookup failed (${getResp.status}): ${errText}` });
                return;
            }
            const getData = await getResp.json();
            // The Contents API inlines `content` only for files up to about 1 MB; this file is larger,
            // so an empty `content` with a `sha` means fetch it raw.
            // see CLAUDE.md § Gotchas ("Settings GET must never go through")
            let jsonText;
            if (getData.content) {
                jsonText = Buffer.from(getData.content, 'base64').toString('utf-8');
            } else if (getData.sha) {
                // Raw media type on the Contents API, not download_url: raw.githubusercontent.com is
                // CDN-cached ~5 minutes and would serve the previous Save after a reload.
                const rawResp = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, {
                    headers: { ...headers, Accept: 'application/vnd.github.raw+json' },
                    cache: 'no-store',
                });
                if (!rawResp.ok) {
                    const errText = await rawResp.text();
                    res.status(502).json({ ok: false, error: `GitHub raw content fetch failed (${rawResp.status}): ${errText}` });
                    return;
                }
                jsonText = await rawResp.text();
            } else {
                jsonText = '';
            }
            res.setHeader('Cache-Control', 'no-store');
            res.status(200).json({ ok: true, settings: jsonText ? JSON.parse(jsonText) : null });
        } catch (err) {
            res.status(500).json({ ok: false, error: String((err && err.message) || err) });
        }
        return;
    }

    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        res.status(400).json({ ok: false, error: 'Body must be a JSON object' });
        return;
    }

    try {
        // Current file's sha is required to update an existing file (absent
        // entirely for a brand-new file -- a 404 here just means "create").
        let sha;
        const getResp = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, { headers });
        if (getResp.ok) {
            const getData = await getResp.json();
            sha = getData.sha;
        } else if (getResp.status !== 404) {
            const errText = await getResp.text();
            res.status(502).json({ ok: false, error: `GitHub lookup failed (${getResp.status}): ${errText}` });
            return;
        }

        const content = Buffer.from(JSON.stringify(body, null, 2) + '\n', 'utf-8').toString('base64');
        const putResp = await fetch(apiUrl, {
            method: 'PUT',
            headers,
            body: JSON.stringify({
                message: 'Update dev-panel-settings.json via Save Settings',
                content,
                branch,
                ...(sha ? { sha } : {}),
            }),
        });

        if (!putResp.ok) {
            const errText = await putResp.text();
            res.status(502).json({ ok: false, error: `GitHub commit failed (${putResp.status}): ${errText}` });
            return;
        }

        const putData = await putResp.json();
        res.status(200).json({ ok: true, commitSha: putData.commit && putData.commit.sha });
    } catch (err) {
        res.status(500).json({ ok: false, error: String((err && err.message) || err) });
    }
};
