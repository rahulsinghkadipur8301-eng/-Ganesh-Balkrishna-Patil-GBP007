GBP007 • Updated website kit v5

For Google AI Studio
1. Extract the ZIP. Keep a backup of your existing project.
2. Open the existing project. Add reference/ as a temporary reference folder, keeping paths intact. If the editor accepts only individual files, supply index.html, app.js, style.css, sw.js and the complete gbp/ directory. Never overwrite your current entry point with the demo.
3. Paste the entire GBP007-Master-Prompt-v5.txt into the project chat.
4. Compare the resulting preview with the original reference before deployment.

For local comparison
Open a terminal inside reference/ and run
python3 -m http.server 8097 --bind 127.0.0.1
Then visit http://127.0.0.1:8097/ in your browser. For the alternate device layout open http://127.0.0.1:8097/preview.html
Use a separate port for your actual application. The service worker requires a secure context such as localhost or HTTPS. Stop the local server with Ctrl+C.

Contents
reference/index.html, style.css and app.js contain the working responsive website, all three languages, SVG controls and motion.
reference/gbp/ holds all 23 photos, the original transparent portrait, lotus, icons, fonts, licences and manifest.
reference/sw.js is the static demo service worker.
reference/preview.html is the optional desktop/mobile switcher. home.html is a compatibility redirect.
SHA256SUMS covers all 42 deployed files. No private hosting configuration or credentials are included.

This is a static reference export. It does not contain a live database, booking backend or admin service. Review photo permissions and personal details before public use.
