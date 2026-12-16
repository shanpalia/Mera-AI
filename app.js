import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword,
  createUserWithEmailAndPassword, signOut, GoogleAuthProvider, signInWithPopup
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyCn7GUkOaFO4l0x1zM5mwW4hFkW2ISxR10",
  authDomain: "shanpalia-apk-hub.firebaseapp.com",
  projectId: "shanpalia-apk-hub",
  storageBucket: "shanpalia-apk-hub.firebasestorage.app",
  messagingSenderId: "270953807883",
  appId: "1:270953807883:web:c900f4409938f16477870e",
  measurementId: "G-7BMQEGPY8C"
};
const API = "https://mera-ai-memory-api.shanpalia786.workers.dev";
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

const $ = id => document.getElementById(id);
let mode = "login";
let currentConversation = null;
let conversations = [];
let pendingGuestMessage = "";
let selectedAttachments = [];
let editingMessageId = null;
let editingMessageRow = null;

function authMessage(text, error = true) {
  $("authMessage").textContent = text;
  $("authMessage").style.color = error ? "#b34d43" : "#21855f";
}
function setMode(next) {
  mode = next;
  $("loginTab").classList.toggle("active", mode === "login");
  $("signupTab").classList.toggle("active", mode === "signup");
  $("authSubmit").textContent = mode === "login" ? "Login" : "Create account";
  $("password").autocomplete = mode === "login" ? "current-password" : "new-password";
  authMessage("");
}
$("loginTab").addEventListener("click", () => setMode("login"));
$("googleSignIn").addEventListener("click", async () => {
  const button = $("googleSignIn");
  button.disabled = true;
  authMessage("Opening Google sign-in…", false);
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    await signInWithPopup(auth, provider);
  } catch (error) {
    authMessage(error.code ? error.code.replace("auth/", "").replaceAll("-", " ") : "Google sign-in failed");
  } finally {
    button.disabled = false;
  }
});
$("signupTab").addEventListener("click", () => setMode("signup"));

$("authForm").addEventListener("submit", async event => {
  event.preventDefault();
  const email = $("email").value.trim();
  const password = $("password").value;
  $("authSubmit").disabled = true;
  authMessage("Please wait…", false);
  try {
    if (mode === "login") await signInWithEmailAndPassword(auth, email, password);
    else await createUserWithEmailAndPassword(auth, email, password);
  } catch (error) {
    authMessage(error.code ? error.code.replace("auth/", "").replaceAll("-", " ") : "Sign-in failed");
  } finally {
    $("authSubmit").disabled = false;
  }
});

async function api(path, options = {}) {
  const token = await auth.currentUser.getIdToken();
  const response = await fetch(API + path, {
    ...options,
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token, ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "API request failed (" + response.status + ")");
  return data;
}
function maskEmail(email) {
  if (!email || !email.includes("@")) return email || "Mera AI User";
  const [name,domain] = email.split("@");
  const visible = name.length <= 2 ? name.charAt(0) : name.slice(0,2);
  return visible + "••••@" + domain;
}
function showApp(user, role) {
  $("authView").classList.add("hidden");
  $("authView").classList.remove("login-gate");
  $("appView").classList.remove("hidden");
  $("guestLogin").classList.add("hidden");
  $("logout").classList.remove("hidden");
  $("userEmail").textContent = maskEmail(user.email);
  $("avatar").textContent = (user.email || "U").charAt(0).toUpperCase();
  $("userRole").textContent = role === "admin" ? "Administrator" : "User account";
  $("rolePill").textContent = role.toUpperCase();
  const isAdmin = role === "admin";
  $("openMemories").classList.toggle("hidden", !isAdmin);
  $("openMemories").hidden = !isAdmin;
  if (!isAdmin) $("memoryModal").classList.add("hidden");
}
function escapeMessageHTML(value) {
  return value.replace(/[&<>"\x27]/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","\x27":"&#39;"}[ch]));
}
function formatAssistantMessage(value) {
  const source = String(value ?? "")
    .replace(/<\|[^|>]{1,80}\|>/g, "")
    .replace(/^\s*(?:We need to (?:list|read|fetch|inspect) files?.*|Calling (?:tool|function).*|Action request:.*)$/gim, "")
    // Normalize common escaped Markdown / HTML artifacts returned by some models.
    .replace(/&#x20;|&#32;|&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/&amp;/gi, "&")
    .replace(/\\\\(?=\r?\n)/g, "")
    .replace(/\\n{3,}/g, "\n\n")
    .replace(/\\([|*_ \x60[\]()])/g, "$1")
    .trim();
  const escapeHTML = text => String(text).replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
  const inline = text => {
    let out=escapeHTML(text);
    out=out.replace(/\x60([^\x60\n]+)\x60/g,"<code>$1</code>");
    out=out.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)/g,(_,label,url)=>'<a href="'+escapeHTML(url)+'" target="_blank" rel="noopener noreferrer">'+label+'</a>');
    out=out.replace(/\*\*(.+?)\*\*/g,"<strong>$1</strong>").replace(/__(.+?)__/g,"<strong>$1</strong>").replace(/~~(.+?)~~/g,"<del>$1</del>").replace(/(^|[^*])\*([^*\n]+)\*/g,"$1<em>$2</em>").replace(/(^|[^_])_([^_\n]+)_/g,"$1<em>$2</em>");
    return out;
  };
  const lines=source.split("\n"), blocks=[]; let i=0;
  while(i<lines.length){
    const line=lines[i]; if(!line.trim()){i++;continue;}
    const fence=line.match(/^\s*\x60{3}([a-zA-Z0-9_+.#-]*)\s*$/);
    if(fence){const language=fence[1]||"code",code=[];i++;while(i<lines.length&&!/^\s*\x60{3}\s*$/.test(lines[i]))code.push(lines[i++]);if(i<lines.length)i++;blocks.push('<div class="assistant-code-block"><div class="assistant-code-head"><span>'+escapeHTML(language)+'</span><span>Code</span></div><pre><code>'+escapeHTML(code.join("\n"))+'</code></pre></div>');continue;}
    if(/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line)){blocks.push("<hr>");i++;continue;}
    const heading=line.match(/^(#{1,6})\s+(.+)$/);
    if(heading){const n=heading[1].length;blocks.push("<h"+n+">"+inline(heading[2].replace(/\s+#+\s*$/,""))+"</h"+n+">");i++;continue;}
    if(/^\s*>/.test(line)){const quote=[];while(i<lines.length&&/^\s*>/.test(lines[i]))quote.push(lines[i++].replace(/^\s*>\s?/,""));blocks.push("<blockquote>"+quote.map(x=>"<p>"+inline(x)+"</p>").join("")+"</blockquote>");continue;}
    const isTable=i+1<lines.length&&/^\s*\|?.+\|.+\|?\s*$/.test(line)&&/^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(lines[i+1]);
    if(isTable){const cells=row=>row.trim().replace(/^\|/,"").replace(/\|$/,"").split("|").map(x=>x.trim());const headers=cells(line);i+=2;let table='<div class="table-scroll"><table class="assistant-table"><thead><tr>'+headers.map(x=>"<th>"+inline(x)+"</th>").join("")+"</tr></thead><tbody>";while(i<lines.length&&/^\s*\|.*\|\s*$/.test(lines[i])){const vals=cells(lines[i++]);table+="<tr>"+headers.map((_,n)=>"<td>"+inline(vals[n]||"")+"</td>").join("")+"</tr>";}blocks.push(table+"</tbody></table></div>");continue;}
    if(/^\s*[-*+]\s+/.test(line)){const items=[];while(i<lines.length&&/^\s*[-*+]\s+/.test(lines[i]))items.push("<li>"+inline(lines[i++].replace(/^\s*[-*+]\s+/,""))+"</li>");blocks.push("<ul>"+items.join("")+"</ul>");continue;}
    if(/^\s*\d+[.)]\s+/.test(line)){const items=[];while(i<lines.length&&/^\s*\d+[.)]\s+/.test(lines[i]))items.push("<li>"+inline(lines[i++].replace(/^\s*\d+[.)]\s+/,""))+"</li>");blocks.push("<ol>"+items.join("")+"</ol>");continue;}
    const paragraph=[line];i++;while(i<lines.length&&lines[i].trim()&&!/^\s*(?:\x60{3}|#{1,6}\s|>|[-*+]\s|\d+[.)]\s)/.test(lines[i])&&!/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(lines[i]))paragraph.push(lines[i++]);
    blocks.push("<p>"+paragraph.map(inline).join("<br>")+"</p>");
  }
  return '<div class="assistant-markdown">'+blocks.join("")+"</div>";
}
function attachCodeCopyButtons(root) {
  const copyIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M16 8V5.8A1.8 1.8 0 0 0 14.2 4H5.8A1.8 1.8 0 0 0 4 5.8v8.4A1.8 1.8 0 0 0 5.8 16H8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
  const copiedIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  root.querySelectorAll(".assistant-code-block").forEach(block => {
    if (block.querySelector(".copy-code-button")) return;
    const code = block.querySelector("pre code");
    if (!code) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "copy-code-button";
    button.innerHTML = copyIcon;
    button.title = "Copy code";
    button.setAttribute("aria-label", "Copy code");
    button.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(code.textContent || "");
        button.innerHTML = copiedIcon;
        button.classList.add("is-copied");
        button.title = "Copied";
        button.setAttribute("aria-label", "Copied");
        setTimeout(() => {
          button.innerHTML = copyIcon;
          button.classList.remove("is-copied");
          button.title = "Copy code";
          button.setAttribute("aria-label", "Copy code");
        }, 1600);
      } catch {
        const range = document.createRange();
        range.selectNodeContents(code);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        button.title = "Press Ctrl+C";
        button.setAttribute("aria-label", "Select code and press Ctrl+C");
      }
    });
    block.querySelector(".assistant-code-head")?.append(button);
  });
}
function openImageViewer(src, alt = "Image preview") {
  let viewer = document.getElementById("imageViewerModal");
  if (!viewer) {
    viewer = document.createElement("div");
    viewer.id = "imageViewerModal";
    viewer.className = "image-viewer-modal";
    viewer.innerHTML = '<button type="button" class="image-viewer-close" aria-label="Close image">×</button><img class="image-viewer-full" alt=""><div class="image-viewer-hint">Click outside or press Esc to close</div>';
    document.body.append(viewer);
    viewer.addEventListener("click", event => {
      if (event.target === viewer || event.target.classList.contains("image-viewer-close")) viewer.classList.remove("open");
    });
    document.addEventListener("keydown", event => {
      if (event.key === "Escape") viewer.classList.remove("open");
    });
  }
  const fullImage = viewer.querySelector(".image-viewer-full");
  fullImage.src = src;
  fullImage.alt = alt;
  viewer.classList.add("open");
}
function scrollChatTo(target) {
  if (!target) return;
  const main = document.querySelector(".main");
  const moveToLatest = () => {
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    if (main) {
      const targetTop = target.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop;
      const visibleBottom = main.clientHeight - (document.querySelector(".composer-wrap")?.offsetHeight || 0);
      const desired = Math.max(0, targetTop - Math.max(12, visibleBottom - target.offsetHeight - 12));
      main.scrollTo({top:desired,behavior});
    } else {
      target.scrollIntoView({behavior,block:"end",inline:"nearest"});
    }
  };
  requestAnimationFrame(() => {
    moveToLatest();
    requestAnimationFrame(moveToLatest);
  });
}
function addMessage(role, content, messageId = null, attachments = []) {
  $("welcome").classList.add("hidden");
  const row = document.createElement("div");
  row.className = "msg " + (role === "user" ? "user" : "assistant");
  if (messageId) row.dataset.messageId = messageId;
  const avatar = document.createElement("div");
  avatar.className = "msg-avatar";
  if (role === "user") { avatar.textContent = "U"; }
  else { const logo = document.createElement("img"); logo.src = "./icon.webp?v=3"; logo.alt = "Mera AI"; logo.className = "thinking-avatar-icon"; avatar.append(logo); }
  const messageBody = document.createElement("div");
  messageBody.className = "message-body";
  const bubble = document.createElement("div");
  bubble.className = "bubble";
  if (role === "assistant") { bubble.innerHTML = formatAssistantMessage(String(content ?? "")); attachCodeCopyButtons(bubble); }
  else bubble.textContent = String(content ?? ""); // Render user text as text, never as HTML; preserve pasted prompts verbatim.
  if (role === "user" && attachments.length) {
    attachments.filter(file => file.type && file.type.startsWith("image/") && file.preview).forEach(file => {
      const image = document.createElement("img");
      image.className = "user-message-image";
      image.src = file.preview;
      image.alt = file.name || "Uploaded image";
      image.loading = "eager";
      bubble.append(image);
    });
  }
  bubble.setAttribute("tabindex", "0");
  const actions = document.createElement("div");
  actions.className = "message-actions";
  const copy = document.createElement("button");
  copy.type = "button";
  copy.className = "copy-message";
  const copyIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M16 8V5.8A1.8 1.8 0 0 0 14.2 4H5.8A1.8 1.8 0 0 0 4 5.8v8.4A1.8 1.8 0 0 0 5.8 16H8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
  const copiedIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  copy.innerHTML = copyIcon;
  copy.title = "Copy";
  copy.setAttribute("aria-label", "Copy message");
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(content);
      copy.innerHTML = copiedIcon;
      copy.classList.add("is-copied");
      copy.title = "Copied";
      copy.setAttribute("aria-label", "Copied");
      setTimeout(() => {
        copy.innerHTML = copyIcon;
        copy.classList.remove("is-copied");
        copy.title = "Copy";
        copy.setAttribute("aria-label", "Copy message");
      }, 1600);
    } catch {
      const range = document.createRange();
      range.selectNodeContents(bubble);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      copy.title = "Press Ctrl+C";
      copy.setAttribute("aria-label", "Select text and press Ctrl+C");
    }
  });
  if (role === "assistant") { bubble.append(copy); copy.classList.add("copy-message-top"); }
  else actions.append(copy);
  if (role === "user") {
    const edit = document.createElement("button");
    edit.type = "button";
    edit.textContent = "Edit";
    edit.addEventListener("click", () => {
      if (!row.dataset.messageId) { $("prompt").value = content; $("prompt").focus(); return; }
      editingMessageId = row.dataset.messageId;
      editingMessageRow = row;
      $("prompt").value = content;
      updateSendState();
      $("prompt").focus();
      $("prompt").placeholder = "Edit your message...";
      $("send").title = "Update message";
    });
    actions.append(edit);
  } else {
    const regenerate = document.createElement("button");
    regenerate.type = "button";
    regenerate.className = "regenerate-message";
    regenerate.textContent = "Regenerate";
    regenerate.addEventListener("click", async () => {
      if (!currentConversation || regenerate.disabled) return;
      regenerate.disabled = true;
      regenerate.textContent = "Generating…";
      try {
        const result = await api("/chat", {method:"POST",body:JSON.stringify({conversation_id:currentConversation,regenerate:true})});
        bubble.innerHTML = formatAssistantMessage(result.reply); attachCodeCopyButtons(bubble);
      } catch (error) { alert("Regenerate failed: " + error.message); }
      finally { regenerate.disabled = false; regenerate.textContent = "Regenerate"; }
    });
    actions.append(regenerate);
  }
  messageBody.append(bubble, actions);
  row.append(avatar, messageBody);
  $("messages").append(row);
  $("messages").scrollTop = $("messages").scrollHeight;
  return row;
}
async function attachStoredImage(row, imageId, role = "assistant") {
  if (!row || !imageId || !auth.currentUser) return;
  const token = await auth.currentUser.getIdToken();
  const response = await fetch(API + "/image?id=" + encodeURIComponent(imageId), {headers:{Authorization:"Bearer " + token}});
  if (!response.ok) return;
  const blob = await response.blob();
  const image = document.createElement("img");
  image.className = role === "user" ? "user-message-image" : "assistant-result-image";
  image.src = URL.createObjectURL(blob);
  row.dataset.imageId = imageId;
  image.alt = role === "user" ? "Uploaded image" : "Saved image";
  image.loading = "eager";
  image.decoding = "async";
  image.title = "Click to view full size";
  image.tabIndex = 0;
  image.setAttribute("role","button");
  image.addEventListener("click",()=>openImageViewer(image.src,image.alt));
  row.querySelector(".bubble").append(image);
}

async function loadConversations() {
  const data = await api("/conversations");
  conversations = data.conversations || [];
  $("chatList").replaceChildren();
  const searchText = $("chatSearch").value.trim().toLowerCase();
  conversations.filter(item => (item.title || "New Chat").toLowerCase().includes(searchText)).forEach(item => {
    const wrap = document.createElement("div");
    wrap.className = "chat-row" + (item.id === currentConversation ? " active" : "");
    const button = document.createElement("button");
    button.className = "chat-item";
    button.textContent = item.title || "New Chat";
    button.title = item.title || "New Chat";
    button.addEventListener("click", () => openConversation(item.id));
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "chat-delete";
    remove.title = "Delete chat";
    remove.setAttribute("aria-label", "Delete chat");
    remove.textContent = "🗑";
    remove.addEventListener("click", async event => {
      event.stopPropagation();
      if (!confirm("Is chat ko aur iske messages ko delete karna hai?")) return;
      remove.disabled = true;
      try {
        await api("/conversations?id=" + encodeURIComponent(item.id), {method:"DELETE"});
        if (currentConversation === item.id) resetChatView();
        await loadConversations();
      } catch (error) {
        alert("Chat delete nahi hui: " + error.message);
        remove.disabled = false;
      }
    });
    wrap.append(button, remove);
    $("chatList").append(wrap);
  });
}
$("chatSearch").addEventListener("input", () => { const q = $("chatSearch").value.trim().toLowerCase(); document.querySelectorAll(".chat-row").forEach(row => { const title = row.querySelector(".chat-item") ? row.querySelector(".chat-item").textContent.toLowerCase() : ""; row.classList.toggle("hidden", !title.includes(q)); }); });
function resetChatView() {
  currentConversation = null;
  $("messages").replaceChildren();
  $("welcome").classList.remove("hidden");
  document.querySelectorAll(".chat-item").forEach(item => item.classList.remove("active"));
}
async function createConversationForMessage(firstMessage) {
  const title = firstMessage.replace(/\s+/g, " ").trim().slice(0, 64) || "New Chat";
  const data = await api("/conversations", {
    method: "POST", body: JSON.stringify({ title })
  });
  currentConversation = data.id;
  await loadConversations();
}
async function openConversation(id) {
  currentConversation = id;
  $("messages").replaceChildren();
  const data = await api("/messages?conversation_id=" + encodeURIComponent(id));
  if (!data.messages?.length) $("welcome").classList.remove("hidden");
  else {
    $("welcome").classList.add("hidden");
    for (const m of data.messages) { const row = addMessage(m.role, m.content, m.id); if (m.image_id) await attachStoredImage(row,m.image_id,m.role); }
  }
  await loadConversations();
  // Reopen archived chats at the newest message, not at the conversation start.
  const latestMessage = $("messages").lastElementChild;
  if (latestMessage) scrollChatTo(latestMessage);
}
function closeMobileSidebar() {
  $("appView").classList.remove("sidebar-open");
  $("mobileMenuButton").setAttribute("aria-expanded","false");
}
$("mobileMenuButton").addEventListener("click", () => {
  const opened = $("appView").classList.toggle("sidebar-open");
  $("mobileMenuButton").setAttribute("aria-expanded", String(opened));
});
$("appView").addEventListener("click", event => {
  if (event.target === $("appView") && $("appView").classList.contains("sidebar-open")) closeMobileSidebar();
});
document.addEventListener("keydown", event => { if (event.key === "Escape") closeMobileSidebar(); });
document.querySelectorAll(".side-nav .nav-action").forEach(button => button.addEventListener("click", closeMobileSidebar));
$("newChat").addEventListener("click", () => {
  resetChatView();
  editingMessageId = null;
  editingMessageRow = null;
  $("prompt").placeholder = "Message Mera AI...";
  closeMobileSidebar();
  clearAttachments();
  $("moreMenu").classList.add("hidden");
  $("prompt").focus();
});
$("libraryButton").addEventListener("click", async () => {
  $("libraryModal").classList.remove("hidden");
  await renderLibrary();
});
$("pluginsButton").addEventListener("click", () => $("pluginsModal").classList.remove("hidden"));

// Plugin directory search, category filters and honest connection setup prompts.
let activePluginCategory = "all";
function filterPluginDirectory() {
  const query = $("pluginSearch").value.trim().toLowerCase();
  let visible = 0;
  document.querySelectorAll(".directory-card").forEach(card => {
    const matchesCategory = activePluginCategory === "all" || card.dataset.category === activePluginCategory;
    const matchesSearch = card.dataset.name.includes(query) || card.textContent.toLowerCase().includes(query);
    const show = matchesCategory && matchesSearch;
    card.classList.toggle("hidden", !show);
    if (show) visible++;
  });
  $("pluginEmpty").classList.toggle("hidden", visible > 0);
}
$("pluginSearch").addEventListener("input", filterPluginDirectory);
document.querySelectorAll(".plugin-category").forEach(button => button.addEventListener("click", () => {
  activePluginCategory = button.dataset.category;
  document.querySelectorAll(".plugin-category").forEach(item => item.classList.toggle("active", item === button));
  filterPluginDirectory();
}));
async function refreshGitHubStatus() {
  try {
    const data = await api("/github/status");
    let valid = false;
    let login = data.login || "";
    let statusMessage = "GitHub account is not connected.";
    if (data.connected) {
      try {
        const test = await api("/github/test");
        login = test.login || login;
        const scopes = String(data.scopes || "").split(/[ ,]+/).filter(Boolean);
        valid = scopes.includes("repo") && scopes.includes("read:user");
        statusMessage = valid
          ? "Connected to GitHub as @" + login
          : "GitHub account mila, lekin repo permission missing hai. Disconnect karke dobara Connect karein aur repo permission approve karein.";
      } catch {
        statusMessage = "Purana GitHub connection valid nahi hai. Connect button se dobara authorization karein.";
      }
    }
    $("githubStatus").textContent = valid ? "Connected as @" + login : "Not connected";
    const githubCard = document.querySelector('.directory-card[data-app="GitHub"], .directory-card[data-name="github"]');
    const githubCardButton = githubCard?.querySelector(".plugin-connect");
    if (githubCardButton) {
      githubCardButton.textContent = valid ? "Connected" : "Connect";
      githubCardButton.classList.toggle("plugin-connected", valid);
      githubCardButton.title = valid ? "Manage GitHub connection" : "Connect GitHub";
      githubCard?.classList.toggle("is-connected", valid);
    }
    $("startGithubConnect").classList.toggle("hidden", valid);
    $("testGithubConnect").classList.toggle("hidden", !valid);
    $("disconnectGithub").classList.toggle("hidden", !data.connected);
    $("githubConnectStatus").textContent = statusMessage;
  } catch (error) {
    $("githubStatus").textContent = "Setup required";
    $("githubConnectStatus").textContent = error.message;
  }
}
$("closeGithubConnect").addEventListener("click", () => $("githubConnectModal").classList.add("hidden"));
$("githubConnectModal").addEventListener("click", event => { if (event.target === $("githubConnectModal")) $("githubConnectModal").classList.add("hidden"); });
document.querySelectorAll(".directory-card .plugin-connect").forEach(button => button.addEventListener("click", async () => {
  const provider = button.dataset.app;
  if (provider === "GitHub") {
    $("githubConnectModal").classList.remove("hidden");
    $("githubDeviceArea").classList.add("hidden");
    await refreshGitHubStatus();
  } else {
    alert(provider + " ka secure OAuth/API integration abhi configure nahi hua hai. Is button se abhi account connect nahi hota.");
  }
}));
let githubPollTimer = null;
$("startGithubConnect").addEventListener("click", async () => {
  const button = $("startGithubConnect");
  // Open a blank tab synchronously during the click so the browser does not block
  // the later redirect after the authorization API responds.
  const authTab = window.open("about:blank", "mera-ai-github-authorization");
  if (authTab) {
    try { authTab.document.title = "Opening GitHub authorization…"; } catch {}
  }
  button.disabled = true;
  $("githubConnectStatus").textContent = "GitHub authorization शुरू हो रहा है…";
  try {
    const data = await api("/github/device/start", {method:"POST",body:"{}"});
    const verifyUrl = data.verification_uri || "https://github.com/login/device";
    $("githubUserCode").textContent = data.user_code;
    $("githubVerifyLink").href = verifyUrl;
    $("githubDeviceArea").classList.remove("hidden");
    if (authTab && !authTab.closed) authTab.location.href = verifyUrl;
    else $("githubConnectStatus").textContent = "GitHub authorization page popup में block हुआ। नीचे दिए गए Open GitHub button पर क्लिक करें और code डालें।";
    if (githubPollTimer) clearTimeout(githubPollTimer);
    const poll = async () => {
      try {
        const result = await api("/github/device/poll", {method:"POST",body:JSON.stringify({device_code:data.device_code})});
        if (result.status === "connected") {
          $("githubConnectStatus").textContent = "Connected successfully as @" + result.login;
          $("githubDeviceArea").classList.add("hidden");
          await refreshGitHubStatus();
          return;
        }
        if (result.status === "error") {
          $("githubConnectStatus").textContent = result.error || "GitHub authorization failed.";
          button.disabled = false;
          return;
        }
        githubPollTimer = setTimeout(poll, Math.max(5, Number(result.interval || data.interval || 5)) * 1000);
      } catch (error) {
        $("githubConnectStatus").textContent = "Authorization check: " + error.message;
        button.disabled = false;
      }
    };
    githubPollTimer = setTimeout(poll, Math.max(5, Number(data.interval || 5)) * 1000);
  } catch (error) {
    if (authTab && !authTab.closed) authTab.close();
    $("githubConnectStatus").textContent = "GitHub authorization शुरू नहीं हुआ: " + error.message;
  } finally {
    button.disabled = false;
  }
});
$("copyGithubCode").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText($("githubUserCode").textContent); $("copyGithubCode").textContent = "Copied"; }
  catch { $("githubConnectStatus").textContent = "Code select karke copy kar lein."; }
});
$("testGithubConnect").addEventListener("click", async () => {
  $("testGithubConnect").disabled = true;
  try {
    const result = await api("/github/test");
    $("githubConnectStatus").textContent = "Connection OK · @" + result.login + " · Public repositories: " + result.public_repos;
  } catch (error) { $("githubConnectStatus").textContent = error.message; }
  finally { $("testGithubConnect").disabled = false; }
});
$("disconnectGithub").addEventListener("click", async () => {
  if (!confirm("Mera AI se GitHub disconnect karna hai?")) return;
  $("disconnectGithub").disabled = true;
  try {
    await api("/github/disconnect",{method:"POST",body:"{}"});
    await refreshGitHubStatus();
  } catch (error) { $("githubConnectStatus").textContent = error.message; }
  finally { $("disconnectGithub").disabled = false; }
});

$("closeLibrary").addEventListener("click", () => $("libraryModal").classList.add("hidden"));
$("closePlugins").addEventListener("click", () => $("pluginsModal").classList.add("hidden"));
$("libraryModal").addEventListener("click", event => { if(event.target === $("libraryModal")) $("libraryModal").classList.add("hidden"); });
$("pluginsModal").addEventListener("click", event => { if(event.target === $("pluginsModal")) $("pluginsModal").classList.add("hidden"); });
const webSearchEnabled = () => localStorage.getItem("mera_ai_web_search") === "true";
$("webSearchToggle").checked = webSearchEnabled();
$("webSearchStatus").textContent = webSearchEnabled() ? "Enabled" : "Off";

// Voice input: browser speech recognition (no audio is uploaded).
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let speechRecognition = null;
let isListening = false;
if (!SpeechRecognition) {
  $("voiceButton").disabled = true;
  $("voiceButton").title = "Voice input is not supported in this browser. Try Chrome.";
} else {
  speechRecognition = new SpeechRecognition();
  speechRecognition.lang = "hi-IN";
  speechRecognition.continuous = true;
  speechRecognition.interimResults = true;
  let finalTranscript = "";
  speechRecognition.onstart = () => {
    isListening = true;
    finalTranscript = "";
    $("voiceButton").classList.add("listening");
    $("voiceButton").title = "Listening… click to stop";
    $("prompt").placeholder = "Mera AI sun raha hai…";
  };
  speechRecognition.onresult = event => {
    let interim = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const text = event.results[i][0].transcript;
      if (event.results[i].isFinal) finalTranscript += text;
      else interim += text;
    }
    $("prompt").value = [finalTranscript, interim].filter(Boolean).join(" ").trim();
    $("prompt").dispatchEvent(new Event("input", {bubbles:true}));
  };
  speechRecognition.onerror = event => {
    if (event.error !== "no-speech" && event.error !== "aborted") alert("Voice input: " + event.error);
  };
  speechRecognition.onend = () => {
    isListening = false;
    $("voiceButton").classList.remove("listening");
    $("voiceButton").title = "Speak to type";
    $("prompt").placeholder = "Message Mera AI...";
  };
  $("voiceButton").addEventListener("click", () => {
    if (isListening) speechRecognition.stop();
    else {
      try { speechRecognition.start(); }
      catch (error) { alert("Microphone start nahi ho paya. Browser permission check karein."); }
    }
  });
}

$("webSearchToggle").addEventListener("change", event => {
  localStorage.setItem("mera_ai_web_search", String(event.target.checked));
  $("webSearchStatus").textContent = event.target.checked ? "Enabled" : "Off";
});
$("moreButton").addEventListener("click", event => {
  event.stopPropagation();
  $("moreMenu").classList.toggle("hidden");
});
$("aboutButton").addEventListener("click", () => {
  $("moreMenu").classList.add("hidden");
  alert("Mera AI — Your Personal AI Assistant\\nBy PaliaAPK HUB\\nDeveloper: Shan Palia");
});
document.addEventListener("click", event => {
  if (!$("moreMenu").contains(event.target) && !$("moreButton").contains(event.target)) $("moreMenu").classList.add("hidden");
});
$("guestLogin").addEventListener("click", () => {
  setMode("login");
  $("authView").classList.remove("hidden");
  $("authView").classList.add("login-gate");
  $("authMessage").textContent = "";
  $("email").focus();
});
$("logout").addEventListener("click", () => signOut(auth));
$("chatForm").addEventListener("submit", async event => {
  event.preventDefault();
  const typedContent = $("prompt").value.trim();
  const content = typedContent || (selectedAttachments.length ? "Please review the attached file(s)." : "");
  if (!content) return;
  if (!auth.currentUser) {
    pendingGuestMessage = content;
    $("email").value = "";
    $("password").value = "";
    authMessage("Chat shuru karne ke liye pehle login ya account create karein.", false);
    $("authView").classList.remove("hidden");
    $("authView").classList.add("login-gate");
    $("email").focus();
    return;
  }
  $("send").disabled = true;
  $("prompt").disabled = true;
  try {
    const attachmentsForSend = selectedAttachments.map(file => ({...file}));
    const displayContent = content + (attachmentsForSend.length ? "\n\nAttached: " + attachmentsForSend.map(f=>f.name).join(", ") : "");
    // Show the user's message and full image preview immediately, before any network request.
    const userRow = editingMessageRow || addMessage("user", displayContent, null, attachmentsForSend);
    if (editingMessageRow) {
      const editedBubble = editingMessageRow.querySelector(".bubble");
      editedBubble.textContent = displayContent;
      attachmentsForSend.filter(file => file.type && file.type.startsWith("image/") && file.preview).forEach(file => {
        const image = document.createElement("img");
        image.className = "user-message-image";
        image.src = file.preview;
        image.alt = file.name || "Uploaded image";
        image.loading = "lazy";
        editedBubble.append(image);
      });
    }
    clearAttachments();
    $("prompt").value = "";
    const waiting = document.createElement("div");
    waiting.className = "msg assistant";
    waiting.dataset.waiting = "true";
    const waitingAvatar = document.createElement("div");
    waitingAvatar.className = "msg-avatar";
    const waitingIcon = document.createElement("img");
    waitingIcon.src = "./icon.webp?v=4";
    waitingIcon.alt = "Mera AI";
    waitingIcon.className = "thinking-avatar-icon";
    waitingAvatar.append(waitingIcon);
    const waitingBubble = document.createElement("div");
    waitingBubble.className = "bubble";
    waitingBubble.classList.add("thinking-bubble");
    waitingBubble.innerHTML = '<span class="thinking-label">Thinking</span><span class="thinking-dots" aria-label="Thinking"><i></i><i></i><i></i></span>';
    waiting.append(waitingAvatar, waitingBubble);
    $("messages").append(waiting);
    const focusLatestMessage = () => {
      if (waiting.isConnected) scrollChatTo(waiting);
    };
    focusLatestMessage();
    // Create a new conversation only after the Thinking row is visible, so
    // the initial network request cannot delay the user's feedback.
    if (!currentConversation) await createConversationForMessage(content);
    // The sent photo may finish loading after the first scroll and shift the chat.
    const sentImages = [...userRow.querySelectorAll(".user-message-image")];
    Promise.all(sentImages.map(img => img.decode().catch(() => {}))).then(focusLatestMessage);
    try {
      const hasImageAttachment = attachmentsForSend.some(file => file.type.startsWith("image/"));
      const normalizedImageRequest = content.normalize("NFKC").toLowerCase().replace(/[’']/g, "").replace(/\s+/g, " ").trim();
      const mentionsBackground = /\b(background|back ground|bg)\b|बैकग्राउंड|पृष्ठभूमि/.test(normalizedImageRequest);
      const asksToRemoveOrWhiten = /\b(remove|removal|erase|delete|cut ?out|hatao|hatana|nikalo|nikalna|white|whiten|safed|plain|clean)\b|हटाओ|हटा|निकालो|सफेद|व्हाइट|सफ़ेद/.test(normalizedImageRequest);
      const wantsBackgroundRemoval = hasImageAttachment && (
        /\b(remove|erase|delete|cut\s*out)\s+(the\s+)?background\b|\bbackground\s+(remove|hatao|hatana|nikal|white|whiten)\b|\b(white|plain\s+white)\s+background\b|\bmake\s+(the\s+)?background\s+white\b|\btransparent\s+background\b|\bbg\s*remove\b|बैकग्राउंड|पृष्ठभूमि/.test(normalizedImageRequest) ||
        (mentionsBackground && asksToRemoveOrWhiten)
      );
      let localBackgroundResult = null;
      let requestMessage = content;
      if (wantsBackgroundRemoval) {
        waiting.querySelector(".thinking-label").textContent = "Preparing image…";
        const imageFile = attachmentsForSend.find(file => file.type.startsWith("image/"));
        localBackgroundResult = await processBackgroundAttachment(imageFile, (label) => {
          const status = waiting.querySelector(".thinking-label");
          if (status) status.textContent = label;
        });
        waiting.querySelector(".thinking-label").textContent = "Saving photos to Recent Chats…";
        // Keep the on-screen result as full-resolution PNG; compact JPEG copies
        // are made only for the chat-history archive.
        const [historyOriginal, historyResult] = await Promise.all([
          makeHistoryImage(imageFile.data, 2600000, 2400),
          makeHistoryImage(localBackgroundResult, 5500000, 2800)
        ]);
        const saved = await api("/image/local-result", {
          method:"POST",
          body:JSON.stringify({
            conversation_id:currentConversation,
            message:content,
            original_image:historyOriginal,
            result_image:historyResult
          })
        });
        if (userRow && saved.user_message_id) userRow.dataset.messageId = saved.user_message_id;
        waiting.remove();
        const assistantRow = addMessage("assistant", "फोटो का background सफेद कर दिया गया है। इमेज अब Recent Chats में भी सेव रहेगी।", saved.assistant_message_id);
        const resultImage = document.createElement("img");
        resultImage.className = "assistant-result-image result-image-arrive";
        resultImage.src = localBackgroundResult;
        resultImage.alt = "Original photo with white background";
        resultImage.loading = "eager";
        resultImage.decoding = "async";
        resultImage.title = "Click to view full size";
        resultImage.tabIndex = 0;
        resultImage.setAttribute("role","button");
        resultImage.setAttribute("aria-label","View full-size image");
        const showFullImage = () => openImageViewer(resultImage.src, resultImage.alt);
        resultImage.addEventListener("click", showFullImage);
        resultImage.addEventListener("keydown", event => {
          if (event.key === "Enter" || event.key === " ") { event.preventDefault(); showFullImage(); }
        });
        assistantRow.querySelector(".bubble").append(resultImage);
        const focusBackgroundResult = () => scrollChatTo(resultImage);
        resultImage.decode().then(focusBackgroundResult).catch(focusBackgroundResult);
        focusBackgroundResult();
        editingMessageId = null;
        editingMessageRow = null;
        $("prompt").placeholder = "Message Mera AI...";
        $("send").title = "Send message";
        await loadConversations();
        return;
      }
      // If the user asks to edit the image already shown in this chat, reuse that image automatically.
      // This keeps follow-up photo edits in the same conversation effortless.
      let effectiveAttachments = attachmentsForSend;
      const refersToPreviousImage = /(?:\b(this|that|same|previous|last)\s+(?:image|photo|picture)\b|\b(edit|change|transform|turn|make|enhance)\s+(?:it|this|that)\b|\bimage\s+above\b|\bphoto\s+above\b|\bisi\s+(?:photo|tasveer|image)\b|\b(?:is|iss)\s+(?:photo|tasveer|image)\s+(?:ko|ka|ki|ke|mein|par)\b|इसी\s*(?:फोटो|तस्वीर|इमेज)|इस\s*(?:फोटो|तस्वीर|इमेज)\s*(?:को|का|की|के|में|पर)|पिछली\s*(?:फोटो|तस्वीर|इमेज))/i.test(requestMessage);
      const looksLikeImageEdit = /(?:\b(edit|change|transform|turn|make|replace|remove|erase|enhance|retouch|redesign|crop|brighten|darken|sharpen|recolor|cinematic|night|sunset|rain|snow|background|portrait|passport)\b|बदल|बना|कर\s*दो|कर\s*दे|सिनेमैटिक|रात|दिन|बैकग्राउंड|हटा|सुधार)/i.test(requestMessage);
      if (!effectiveAttachments.some(file => file.type?.startsWith("image/")) && refersToPreviousImage && looksLikeImageEdit) {
        const previousImageRow = [...$("messages").querySelectorAll(".msg.assistant")].reverse().find(row =>
          row.dataset.imageId || row.querySelector(".assistant-result-image")
        );
        if (previousImageRow) {
          const previousImage = previousImageRow.querySelector(".assistant-result-image");
          if (previousImage) {
            const response = await fetch(previousImage.src);
            if (response.ok) {
              const blob = await response.blob();
              const data = await new Promise((resolve,reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result);
                reader.onerror = reject;
                reader.readAsDataURL(blob);
              });
              effectiveAttachments = [{name:"previous-chat-image.png",type:blob.type || "image/png",data,preview:data}];
            }
          }
        }
      }
      const result = await api("/chat", {
        method: "POST",
        body: JSON.stringify({ conversation_id: currentConversation, message: webSearchEnabled() ? "web search " + requestMessage : requestMessage, attachments: effectiveAttachments.map(file => file.type.startsWith("image/") ? {name:file.name,type:file.type,data:file.data} : {name:file.name,type:file.type,text:file.text}), edit_message_id: editingMessageId })
      });
      waiting.remove();
      if (userRow && result.user_message_id) userRow.dataset.messageId = result.user_message_id;
      editingMessageId = null;
      editingMessageRow = null;
      $("prompt").placeholder = "Message Mera AI...";
      $("send").title = "Send message";
      const assistantRow = addMessage("assistant", result.reply, result.assistant_message_id);
      if (localBackgroundResult) {
        const resultImage = document.createElement("img");
        resultImage.className = "assistant-result-image";
        resultImage.src = localBackgroundResult;
        resultImage.alt = "Background removed transparent PNG";
        resultImage.loading = "eager";
        resultImage.decoding = "async";
        assistantRow.querySelector(".bubble").append(resultImage);
        resultImage.title = "Click to view full size";
        resultImage.tabIndex = 0;
        resultImage.setAttribute("role","button");
        resultImage.setAttribute("aria-label","View full-size image");
        const showFullImage = () => openImageViewer(resultImage.src, resultImage.alt);
        resultImage.addEventListener("click", showFullImage);
        resultImage.addEventListener("keydown", event => {
          if (event.key === "Enter" || event.key === " ") { event.preventDefault(); showFullImage(); }
        });
      }
      if (result.image_data) {
        if (result.image_id) assistantRow.dataset.imageId = result.image_id;
        const resultImage = document.createElement("img");
        resultImage.className = "assistant-result-image";
        resultImage.src = "data:" + (result.image_mime || "image/png") + ";base64," + result.image_data;
        resultImage.alt = "Edited image result";
        resultImage.loading = "eager";
        resultImage.decoding = "async";
        assistantRow.querySelector(".bubble").append(resultImage);
        resultImage.title = "Click to view full size";
        resultImage.tabIndex = 0;
        resultImage.setAttribute("role","button");
        resultImage.setAttribute("aria-label","View full-size image");
        const showFullImage = () => openImageViewer(resultImage.src, resultImage.alt);
        resultImage.addEventListener("click", showFullImage);
        resultImage.addEventListener("keydown", event => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            showFullImage();
          }
        });
      }
      const finalImages = [...assistantRow.querySelectorAll(".assistant-result-image")];
      const focusFinalResult = () => scrollChatTo(finalImages[finalImages.length - 1] || assistantRow);
      Promise.all(finalImages.map(img => img.decode().catch(() => {}))).then(focusFinalResult);
      focusFinalResult();
      await loadConversations();
    } catch (error) {
      waiting.remove();
      addMessage("assistant", "Maaf kijiye, abhi jawab nahi mil paya: " + error.message);
    }
  } finally {
    $("prompt").disabled = false;
    updateSendState();
    if (document.activeElement !== $("prompt")) $("prompt").blur();
  }
});
document.querySelectorAll(".suggestion").forEach(button => button.addEventListener("click", () => {
  $("prompt").value = button.dataset.prompt;
  updateSendState();
  $("prompt").focus();
}));

async function makeHistoryImage(dataUrl, maxBytes = 2600000, maxSide = 2400) {
  const blob = await (await fetch(dataUrl)).blob();
  const objectUrl = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = objectUrl;
    await image.decode();
    const baseScale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
    for (const dimensionScale of [1, 0.85, 0.7, 0.55]) {
      const scale = baseScale * dimensionScale;
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext("2d", {alpha:false});
      if (!context) throw new Error("History image canvas unavailable.");
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.9, 0.84, 0.78, 0.7]) {
        const jpeg = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
        if (jpeg && jpeg.size <= maxBytes) {
          return await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(jpeg);
          });
        }
      }
    }
    throw new Error("Photo ko history ke liye optimize nahi kar paye.");
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function processBackgroundAttachment(file, onStatus = () => {}) {
  onStatus("Loading background-removal AI…");
  const { removeBackground } = await import("https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.7.0/+esm");
  onStatus("Normalizing original photo orientation…");
  const sourceData = file.originalData || file.data;
  const originalBlob = await (await fetch(sourceData)).blob();
  // Use the browser's EXIF-aware bitmap decoder exactly once. Do not add
  // manual EXIF transforms on top of this; that double-rotates some devices.
  let sourceBitmap;
  try {
    sourceBitmap = await createImageBitmap(originalBlob);
  } catch {
    sourceBitmap = await createImageBitmap(originalBlob, {imageOrientation:"from-image"});
  }
  try {
    const width = sourceBitmap.width;
    const height = sourceBitmap.height;
    if (!width || !height) throw new Error("Photo dimensions read nahi ho paye.");
    const scale = Math.min(1, 2400 / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d", {alpha:true});
    if (!context) throw new Error("Photo canvas create nahi ho paya.");
    context.clearRect(0,0,canvas.width,canvas.height);
    context.drawImage(sourceBitmap,0,0,canvas.width,canvas.height);
    const sourceBlob = await new Promise(resolve => canvas.toBlob(resolve,"image/png"));
    if (!sourceBlob) throw new Error("Photo prepare nahi ho payi.");
    onStatus("Removing background…");
    const transparentBlob = await removeBackground(sourceBlob,{
      // FP16 is the balanced model: much lighter than full FP32 with
      // visually comparable results for normal photos.
      model:"isnet_fp16",
      output:{format:"image/png",quality:1},
      progress:(key,current,total)=>{
        if (total > 0) {
          const percent = Math.round(current / total * 100);
          onStatus(/fetch|download/i.test(key) ? "Downloading AI model " + percent + "%…" : "AI processing " + percent + "%…");
        }
      }
    });
    onStatus("Adding clean white background…");
    const cutoutBitmap = await createImageBitmap(transparentBlob);
    try {
      const whiteCanvas = document.createElement("canvas");
      whiteCanvas.width = cutoutBitmap.width;
      whiteCanvas.height = cutoutBitmap.height;
      const whiteContext = whiteCanvas.getContext("2d",{alpha:false});
      if (!whiteContext) throw new Error("White background canvas create nahi ho paya.");
      whiteContext.fillStyle="#ffffff";
      whiteContext.fillRect(0,0,whiteCanvas.width,whiteCanvas.height);
      whiteContext.drawImage(cutoutBitmap,0,0);
      // Avoid a full-resolution per-pixel sharpening pass here.
      // It was adding CPU time and could create halos around hair and edges.
      const resultBlob=await new Promise(resolve=>whiteCanvas.toBlob(resolve,"image/png"));
      if(!resultBlob) throw new Error("White background PNG nahi ban payi.");
      const dataUrl=await new Promise((resolve,reject)=>{
        const reader=new FileReader(); reader.onload=()=>resolve(reader.result);
        reader.onerror=reject; reader.readAsDataURL(resultBlob);
      });
      file.name=file.name.replace(/\.[^.]+$/,"")+"-white-bg.png";
      file.type="image/png"; file.size=resultBlob.size;
      file.data=dataUrl; file.preview=dataUrl; file.backgroundRemoved=true;
      return dataUrl;
    } finally { cutoutBitmap.close(); }
  } finally { sourceBitmap.close(); }
}

async function removeImageBackground(index, button) {
  const file = selectedAttachments[index];
  if (!file || !file.type.startsWith("image/") || file.processingBackground) return;
  file.processingBackground = true;
  button.disabled = true;
  button.textContent = "Loading AI…";
  try {
    const { removeBackground } = await import("https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.7.0/+esm");
    const sourceBlob = await (await fetch(file.data)).blob();
    const resultBlob = await removeBackground(sourceBlob, {
      model: "isnet_fp16",
      output: { format: "image/png", quality: 1 },
      progress: (key, current, total) => {
        if (total > 0) button.textContent = "Removing " + Math.round(current / total * 100) + "%";
      }
    });
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(resultBlob);
    });
    file.name = file.name.replace(/\.[^.]+$/, "") + "-no-bg.png";
    file.type = "image/png";
    file.size = resultBlob.size;
    file.data = dataUrl;
    file.preview = dataUrl;
    file.backgroundRemoved = true;
    const link = document.createElement("a");
    link.href = dataUrl;
    link.download = file.name;
    document.body.append(link);
    link.click();
    link.remove();
    renderAttachments();
  } catch (error) {
    file.processingBackground = false;
    button.disabled = false;
    button.textContent = "Retry BG";
    alert("Background remove nahi ho paya: " + error.message);
  }
}
function clearAttachments() {
  selectedAttachments = [];
  $("attachmentTray").replaceChildren();
  $("attachmentTray").classList.add("hidden");
  $("fileInput").value = "";
}
function updateSendState() {
  const hasContent = Boolean($("prompt").value.trim() || selectedAttachments.length);
  $("send").disabled = !hasContent || $("prompt").disabled;
  $("send").setAttribute("aria-disabled", String($("send").disabled));
}
$("prompt").addEventListener("input", updateSendState);

function renderAttachments() {
  const tray = $("attachmentTray");
  tray.replaceChildren();
  tray.classList.toggle("hidden", !selectedAttachments.length);
  updateSendState();
  selectedAttachments.forEach((file,index) => {
    const chip = document.createElement("div");
    chip.className = "attachment-chip";
    if (file.type.startsWith("image/")) {
      const img = document.createElement("img");
      img.src = file.preview;
      img.alt = file.name;
      chip.append(img);
    } else {
      const glyph = document.createElement("span");
      glyph.className = "file-glyph";
      glyph.textContent = "▤";
      chip.append(glyph);
    }
    const name = document.createElement("span");
    name.textContent = file.name;
    if (file.type.startsWith("image/")) {
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "attachment-edit";
      edit.textContent = "Edit";
      edit.title = "Edit this photo";
      edit.addEventListener("click", () => openPhotoStudio(file));
      chip.append(edit);
    }
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "×";
    remove.setAttribute("aria-label","Remove " + file.name);
    remove.addEventListener("click",()=>{selectedAttachments.splice(index,1);renderAttachments();});
    chip.append(name,remove);
    tray.append(chip);
  });
}
$("attachButton").addEventListener("click", event => {
  event.stopPropagation();
  $("attachMenu").classList.toggle("hidden");
});
$("pickPhoto").addEventListener("click", () => { $("attachMenu").classList.add("hidden"); $("photoInput").click(); });
$("pickVideo").addEventListener("click", () => {
  $("attachMenu").classList.add("hidden");
  $("videoInput").click();
});
$("pickFile").addEventListener("click", () => { $("attachMenu").classList.add("hidden"); $("fileInput").click(); });
document.addEventListener("click", event => {
  if (!$("attachMenu").contains(event.target) && !$("attachButton").contains(event.target)) $("attachMenu").classList.add("hidden");
});
$("photoInput").addEventListener("change", event => handlePickedFiles(event, "photo"));
$("fileInput").addEventListener("change", event => handlePickedFiles(event, "file"));
$("videoInput").addEventListener("change", event => {
  const files = [...event.target.files];
  if (files.length) alert("Video option ready hai, lekin Mera AI ka current AI model abhi video ko dekhkar analyze nahi kar sakta. Video analysis feature abhi supported nahi hai.");
  event.target.value = "";
});
async function extractPdfText(file) {
  const pdfjs = await import("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.min.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.worker.min.mjs";
  const pdf = await pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise;
  const pageLimit = Math.min(pdf.numPages, 20);
  let extracted = "";
  for (let pageNo = 1; pageNo <= pageLimit; pageNo++) {
    const page = await pdf.getPage(pageNo);
    const content = await page.getTextContent();
    extracted += "\n[Page " + pageNo + "]\n" + content.items.map(item => item.str || "").join(" ");
    if (extracted.length >= 8500) break;
  }
  if (!extracted.trim()) throw new Error("PDF mein selectable text nahi mila. Scanned PDF ke liye OCR abhi available nahi hai.");
  return extracted.slice(0, 9000) + (pdf.numPages > pageLimit ? "\n[Only first 20 pages extracted]" : "");
}
async function handlePickedFiles(event, kind) {
  const files = [...event.target.files];
  for (const file of files) {
    const image = file.type.startsWith("image/");
    const pdfFile = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    const textFile = /^(text\/|application\/json)/i.test(file.type) || /\.(txt|md|csv|json)$/i.test(file.name);
    if (kind === "photo" && !image) { alert("Please choose an image file."); continue; }
    if (kind === "file" && !textFile && !pdfFile) { alert("Abhi PDF, TXT, MD, CSV aur JSON files supported hain."); continue; }
    if (!image && !textFile && !pdfFile) { alert("Unsupported file type."); continue; }
    if (file.size > (image ? 15 : pdfFile ? 10 : 1) * 1024 * 1024) { alert(file.name + (image ? " image 15 MB se badi hai." : pdfFile ? " PDF 10 MB se badi hai." : " file size limit se badi hai.")); continue; }
    if (selectedAttachments.length >= 4) { alert("Ek message mein maximum 4 files attach kar sakte hain."); break; }
    try {
      if (image) {
        let uploadBlob = file;
        let uploadType = file.type;
        let uploadName = file.name;
        if (file.size > 2.5 * 1024 * 1024) {
          const bitmap = await createImageBitmap(file);
          let scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
          let canvas = document.createElement("canvas");
          let compressed = null;
          for (let attempt = 0; attempt < 5; attempt++) {
            canvas.width = Math.max(1, Math.round(bitmap.width * scale));
            canvas.height = Math.max(1, Math.round(bitmap.height * scale));
            canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
            const quality = [0.86,0.78,0.70,0.62,0.54][attempt];
            compressed = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
            if (compressed && compressed.size <= 2.5 * 1024 * 1024) break;
            scale *= 0.82;
          }
          bitmap.close();
          if (!compressed) throw new Error("Image compress nahi ho payi.");
          uploadBlob = compressed;
          uploadType = "image/jpeg";
          uploadName = file.name.replace(/\.[^.]+$/, "") + ".jpg";
        }
        const dataUrl = await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(uploadBlob);});
        const originalData = image ? await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);}) : null;
        selectedAttachments.push({name:uploadName,type:uploadType,size:uploadBlob.size,data:dataUrl,preview:dataUrl,...(originalData ? {originalData} : {})});
      } else {
        const text = pdfFile ? await extractPdfText(file) : await file.text();
        selectedAttachments.push({name:file.name,type:pdfFile ? "application/pdf" : file.type,size:file.size,text,preview:""});
      }
    } catch(error) { alert(file.name + " read nahi ho payi: " + error.message); }
  }
  renderAttachments();
  event.target.value = "";
}
async function prepareAttachments() {
  return selectedAttachments.map(file => file.type.startsWith("image/")
    ? {name:file.name,type:file.type,data:file.data}
    : {name:file.name,type:file.type,text:file.text});
}
$("prompt").addEventListener("keydown", event => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    $("chatForm").requestSubmit();
  }
});



const LIBRARY_DB = "mera-ai-library";
function openLibraryDB() {
  return new Promise((resolve,reject) => {
    const request = indexedDB.open(LIBRARY_DB,1);
    request.onupgradeneeded = () => request.result.createObjectStore("files",{keyPath:"id"});
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function libraryRequest(mode, action) {
  const db = await openLibraryDB();
  return new Promise((resolve,reject) => {
    const tx = db.transaction("files",mode);
    const store = tx.objectStore("files");
    const req = action(store);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
    tx.onerror = () => reject(tx.error);
  });
}
async function renderLibrary() {
  const list = $("libraryList");
  list.textContent = "Loading files…";
  try {
    const files = await libraryRequest("readonly", store => store.getAll());
    list.replaceChildren();
    if (!files.length) { list.textContent = "Library abhi khaali hai. Upar se files upload karein."; return; }
    files.sort((a,b)=>b.savedAt-a.savedAt).forEach(file => {
      const card = document.createElement("article"); card.className="memory-card library-file";
      const info = document.createElement("div");
      const name = document.createElement("b"); name.textContent=file.name;
      const meta = document.createElement("p"); meta.className="memory-empty"; meta.textContent=(file.type||"File")+" · "+(file.size/1024).toFixed(1)+" KB";
      info.append(name,meta);
      const actions=document.createElement("div"); actions.className="memory-actions";
      const download=document.createElement("button"); download.className="memory-save"; download.textContent="Download";
      download.addEventListener("click",()=>{const url=URL.createObjectURL(file.blob);const a=document.createElement("a");a.href=url;a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
      const del=document.createElement("button");del.className="memory-delete";del.textContent="Delete";
      del.addEventListener("click",async()=>{await libraryRequest("readwrite",s=>s.delete(file.id));await renderLibrary();});
      actions.append(download,del);card.append(info,actions);list.append(card);
    });
  } catch(error) { list.textContent="Library error: "+error.message; }
}
$("libraryInput").addEventListener("change",async event=>{
  const files=[...event.target.files];
  for(const file of files){
    if(file.size>100*1024*1024){$("libraryStatus").textContent=file.name+" 100 MB se badi hai. Is browser mein maximum 100 MB per file hai.";continue;}
    try{
      await libraryRequest("readwrite",store=>store.put({id:crypto.randomUUID(),name:file.name,type:file.type,size:file.size,savedAt:Date.now(),blob:file}));
      $("libraryStatus").textContent="File Library mein save ho gayi.";
    }catch(error){$("libraryStatus").textContent="Save nahi hua: "+error.message;}
  }
  event.target.value=""; await renderLibrary();
});
$("libraryRefresh").addEventListener("click",renderLibrary);

function memoryStatus(message, error = false) {
  $("memoryStatus").textContent = message;
  $("memoryStatus").style.color = error ? "#b34d43" : "#21855f";
}
async function loadMemories() {
  $("memoryList").textContent = "Loading memories…";
  try {
    const data = await api("/memories");
    const memories = data.memories || [];
    $("memoryList").replaceChildren();
    if (!memories.length) {
      const empty = document.createElement("p");
      empty.className = "memory-empty";
      empty.textContent = "अभी कोई saved memory नहीं है। ऊपर लिखकर पहली memory जोड़ें।";
      $("memoryList").append(empty);
      return;
    }
    memories.forEach(item => {
      const card = document.createElement("article");
      card.className = "memory-card";
      const content = document.createElement("textarea");
      content.className = "memory-edit";
      content.rows = Math.min(5, Math.max(2, Math.ceil(item.memory.length / 75)));
      content.maxLength = 10000;
      content.value = item.memory;
      const actions = document.createElement("div");
      actions.className = "memory-actions";
      const save = document.createElement("button");
      save.type = "button"; save.className = "memory-save"; save.textContent = "Save changes";
      save.addEventListener("click", async () => {
        save.disabled = true;
        try {
          await api("/memories", {method:"PATCH",body:JSON.stringify({id:item.id,memory:content.value})});
          memoryStatus("Memory updated successfully.");
        } catch (error) { memoryStatus(error.message,true); }
        finally { save.disabled = false; }
      });
      const remove = document.createElement("button");
      remove.type = "button"; remove.className = "memory-delete"; remove.textContent = "Delete";
      remove.addEventListener("click", async () => {
        if (!confirm("इस memory को हमेशा के लिए हटाना है?")) return;
        remove.disabled = true;
        try { await api("/memories?id=" + encodeURIComponent(item.id),{method:"DELETE"}); memoryStatus("Memory deleted."); await loadMemories(); }
        catch (error) { memoryStatus(error.message,true); remove.disabled = false; }
      });
      actions.append(save,remove);
      card.append(content,actions);
      $("memoryList").append(card);
    });
  } catch (error) {
    $("memoryList").textContent = error.message;
    memoryStatus(error.message,true);
  }
}
$("openMemories").addEventListener("click", async () => {
  if ($("rolePill").textContent !== "ADMIN") return;
  $("memoryModal").classList.remove("hidden");
  memoryStatus("");
  await loadMemories();
});
$("closeMemories").addEventListener("click", () => $("memoryModal").classList.add("hidden"));
$("memoryModal").addEventListener("click", event => {
  if (event.target === $("memoryModal")) $("memoryModal").classList.add("hidden");
});
$("refreshMemories").addEventListener("click", loadMemories);
$("memoryForm").addEventListener("submit", async event => {
  event.preventDefault();
  const input = $("memoryInput");
  const memory = input.value.trim();
  if (!memory) return;
  $("memorySave").disabled = true;
  try {
    await api("/memories",{method:"POST",body:JSON.stringify({memory})});
    input.value = "";
    memoryStatus("Memory saved successfully.");
    await loadMemories();
  } catch (error) { memoryStatus(error.message,true); }
  finally { $("memorySave").disabled = false; }
});


// AI Photo Studio: local canvas tools; background removal runs in the browser.
let studioBitmap = null;
let studioCutout = null;
let studioResultUrl = null;
const studio = id => document.getElementById(id);
function studioStatus(message, error=false) {
  studio("studioStatus").textContent=message;
  studio("studioStatus").style.color=error?"#b34d43":"#21855f";
}
async function studioLoadImage(file) {
  const blob = file.data ? await (await fetch(file.data)).blob() : file;
  const bitmap = await createImageBitmap(blob);
  if(studioBitmap) studioBitmap.close();
  studioBitmap=bitmap; studioCutout=null;
  const preview=studio("studioPreview");
  preview.src=file.preview || URL.createObjectURL(blob);
  preview.classList.remove("hidden");
  studio("studioEmpty").classList.add("hidden");
  studio("studioFileName").textContent=file.name || "Selected photo";
  studio("studioRemoveBg").disabled=false;
  studio("studioApply").disabled=false;
  studioStatus("Photo ready · "+bitmap.width+" × "+bitmap.height);
}
function openPhotoStudio(file) {
  studio("imageStudioModal").classList.remove("hidden");
  studioLoadImage(file).catch(err=>studioStatus("Photo open nahi hui: "+err.message,true));
}
studio("closeImageStudio").addEventListener("click",()=>studio("imageStudioModal").classList.add("hidden"));
studio("imageStudioModal").addEventListener("click",e=>{if(e.target===studio("imageStudioModal"))studio("imageStudioModal").classList.add("hidden");});
studio("studioImageInput").addEventListener("change",async e=>{
  const file=e.target.files?.[0]; if(!file)return;
  if(file.size>15*1024*1024){studioStatus("Maximum photo size 15 MB hai.",true);return;}
  try{await studioLoadImage(file);}catch(err){studioStatus("Photo open nahi hui: "+err.message,true);}
});
studio("studioRemoveBg").addEventListener("click",async()=>{
  if(!studioBitmap)return;
  const button=studio("studioRemoveBg");button.disabled=true;button.textContent="Loading AI…";
  try{
    studioStatus("AI model load ho raha hai…");
    const {removeBackground}=await import("https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.7.0/+esm");
    const source=await new Promise(resolve=>{const c=document.createElement("canvas");const scale=Math.min(1,2200/Math.max(studioBitmap.width,studioBitmap.height));c.width=Math.round(studioBitmap.width*scale);c.height=Math.round(studioBitmap.height*scale);c.getContext("2d").drawImage(studioBitmap,0,0,c.width,c.height);c.toBlob(resolve,"image/png");});
    studioStatus("Background remove ho raha hai…");
    studioCutout=await removeBackground(source,{model:"isnet_fp16",output:{format:"image/png",quality:1},progress:(key,current,total)=>{if(total>0)studioStatus((/fetch|download/i.test(key)?"AI model download ":"AI processing ")+Math.round(current/total*100)+"%…");}});
    studioStatus("Background remove ho gaya. Ab color aur crop select karke Apply edits karein.");
  }catch(err){studioStatus("Background remove nahi hua: "+err.message,true);}
  finally{button.disabled=false;button.textContent="Remove background";}
});
async function studioRender(){
  if(!studioBitmap)return;
  const source=studioCutout ? await createImageBitmap(studioCutout) : studioBitmap;
  try {
  const sourceCanvas=document.createElement("canvas");
  sourceCanvas.width=source.width;sourceCanvas.height=source.height;
  sourceCanvas.getContext("2d").drawImage(source,0,0);
  let ratio=studio("studioRatio").value;
  if(ratio==="original")ratio=sourceCanvas.width/sourceCanvas.height;
  else {const [w,h]=ratio.split(":").map(Number);ratio=w/h;}
  let sw=sourceCanvas.width,sh=sourceCanvas.height,sx=0,sy=0;
  if(sw/sh>ratio){const nw=sh*ratio;sx=(sw-nw)/2;sw=nw;}else{const nh=sw/ratio;sy=(sh-nh)/2;sh=nh;}
  let maxSide=Math.max(sw,sh),outW=Math.round(sw),outH=Math.round(sh);
  const size=studio("studioSize").value;
  if(size==="1080"){const f=1080/maxSide;outW=Math.round(outW*f);outH=Math.round(outH*f);}
  if(size==="2048"){const f=2048/maxSide;outW=Math.round(outW*f);outH=Math.round(outH*f);}
  if(size==="passport"){outW=413;outH=531;}
  const canvas=document.createElement("canvas");canvas.width=Math.max(1,outW);canvas.height=Math.max(1,outH);
  const ctx=canvas.getContext("2d");
  const bg=studio("studioBackground").value;
  if(bg!=="transparent"){ctx.fillStyle=bg;ctx.fillRect(0,0,canvas.width,canvas.height);}
  ctx.filter="brightness("+studio("studioBrightness").value+"%) contrast("+studio("studioContrast").value+"%)";
  ctx.drawImage(sourceCanvas,sx,sy,sw,sh,0,0,canvas.width,canvas.height);ctx.filter="none";
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,bg==="transparent"?"image/png":"image/jpeg",0.94));
  if(!blob)throw new Error("Image export nahi hui.");
  if(studioResultUrl)URL.revokeObjectURL(studioResultUrl);
  studioResultUrl=URL.createObjectURL(blob);
  studio("studioPreview").src=studioResultUrl;
  studio("studioDownload").disabled=false;
  studioStatus("Edits applied · "+canvas.width+" × "+canvas.height);
  } finally { if(studioCutout && source!==studioBitmap) source.close(); }
}
studio("studioApply").addEventListener("click",async()=>{try{studio("studioApply").disabled=true;studioStatus("Applying edits…");await studioRender();}catch(e){studioStatus(e.message,true);}finally{studio("studioApply").disabled=!studioBitmap;}});
studio("studioDownload").addEventListener("click",()=>{
  if(!studioResultUrl)return;
  const a=document.createElement("a");a.href=studioResultUrl;a.download="mera-ai-photo-studio."+ (studio("studioBackground").value==="transparent"?"png":"jpg");a.click();
});
studio("studioBrightness").addEventListener("input",()=>studioStatus("Brightness "+studio("studioBrightness").value+"% · Apply edits dabayein."));
studio("studioContrast").addEventListener("input",()=>studioStatus("Contrast "+studio("studioContrast").value+"% · Apply edits dabayein."));

onAuthStateChanged(auth, async user => {
  if (!user) {
    currentConversation = null;
    conversations = [];
    $("authView").classList.add("hidden");
    $("authView").classList.remove("login-gate");
    $("appView").classList.remove("hidden");
    $("guestLogin").classList.remove("hidden");
    $("logout").classList.add("hidden");
    $("userEmail").textContent = "Guest";
    $("avatar").textContent = "G";
    $("userRole").textContent = "Login to save chats";
    $("rolePill").textContent = "GUEST";
    $("openMemories").classList.add("hidden");
    $("openMemories").hidden = true;
    $("chatList").replaceChildren();
    resetChatView();
    return;
  }
  try {
    const me = await api("/me");
    showApp(user, me.role || "user");
    await loadConversations();
    resetChatView();
    if (pendingGuestMessage) {
      $("prompt").value = pendingGuestMessage;
      pendingGuestMessage = "";
      $("chatForm").requestSubmit();
    }
  } catch (error) {
    await signOut(auth);
    authMessage("Backend connection: " + error.message);
  }
});
