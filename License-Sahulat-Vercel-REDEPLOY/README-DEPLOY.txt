LICENSE SAHULAT — STATIC VERCEL DEPLOYMENT

This is a static site. The chat retrieval runs in the visitor's browser from knowledge-base.json.
No Python runtime, serverless function, external API, API key, environment variable, package install, or build command is required.

UPLOAD
1. Extract this ZIP.
2. In Vercel, create a NEW project using the extracted folder as the project root (the root must contain index.html, app.js, styles.css, config.js, knowledge-base.json, favicon.svg, and vercel.json).
3. Framework Preset: Other.
4. Build Command: leave empty.
5. Output Directory: leave empty (or set to . only if Vercel requires a value).
6. Install Command: leave empty.
7. Deploy.

After deployment, open the NEW production URL shown by Vercel. Do not assume the previous domain is fixed by uploading files again. If the new deployment URL works but the old project domain does not, remove and re-add the old domain under Project Settings > Domains and ensure it is assigned to the Production environment. If all Vercel project URLs fail with TLS connection reset while vercel.com works, this is a Vercel edge/domain or network path issue, not a missing API key or frontend file.

The knowledge base is public and downloaded by browsers. Do not add secrets or personal records to it.
A vercel.app URL is automatically assigned. A custom domain requires a domain you own and DNS configuration.
