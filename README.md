# Mera AI

Your Personal AI Assistant

**By PaliaAPK HUB**  
**Developer by ShanPalia**

Mera AI is a multi-user AI assistant. The web app uses Firebase Authentication, Cloudflare Workers and D1 for protected user-isolated conversations and saved memories, and Cloudflare Workers AI for direct model inference.

## Architecture

- GitHub Pages: web interface
- Firebase Authentication: user sign-in
- Cloudflare Worker: authenticated API and AI orchestration
- Cloudflare D1: conversations, messages, and saved memories
- Cloudflare Workers AI: direct Hindi/English-capable text generation
- Activepieces: not required by the direct AI chat route

## Project status

- [x] GitHub repository and web interface
- [x] Firebase sign-in UI
- [x] Cloudflare Worker API with Firebase token verification
- [x] D1 conversation and memory storage
- [x] Direct Cloudflare Workers AI integration in `worker/index.js`
- [x] AI binding configured on the deployed Worker
- [ ] End-to-end authenticated chat test from the website
- [ ] Admin panel and automatic memory extraction

## Worker deployment

Worker source and configuration are in the `worker/` folder.

From that folder, deploy with Wrangler:

```bash
npx wrangler deploy
```

The Worker needs the `AI` binding, the existing D1 database binding `DB`, and the variables `FIREBASE_PROJECT_ID` and `ADMIN_UID`. Do not put API tokens or Firebase Admin credentials in this repository.

## Security

The browser sends a Firebase ID token to the Worker. The Worker verifies it before accessing a user's conversations or memories. AI inference runs server-side through the Workers AI binding; no model API key is exposed in browser code.
