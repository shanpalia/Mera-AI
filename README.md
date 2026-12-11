# Mera AI

Your Personal AI Assistant

**By PaliaAPK HUB**  
**Developer by ShanPalia**

Mera AI is a multi-user AI assistant. Planned stack: Firebase Authentication, Cloudflare Workers and D1 for user-isolated conversations and memory, and an Activepieces Agent for AI responses.

## Project status
- [x] GitHub repository created
- [x] Cloudflare Memory API deployed
- [ ] Firebase sign-in UI
- [ ] Secure Activepieces Agent integration
- [ ] Chat interface and conversation history
- [ ] Admin panel
- [ ] Cloudflare Pages deployment

## Security
Never expose Firebase Admin credentials or Activepieces API keys in browser code. Route AI requests through a protected server endpoint that verifies Firebase ID tokens and enforces per-user data isolation.
