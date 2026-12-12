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
function showApp(user, role) {
  $("authView").classList.add("hidden");
  $("authView").classList.remove("login-gate");
  $("appView").classList.remove("hidden");
  $("userEmail").textContent = user.email || "Mera AI User";
  $("avatar").textContent = (user.email || "U").charAt(0).toUpperCase();
  $("userRole").textContent = role === "admin" ? "Administrator" : "User account";
  $("rolePill").textContent = role.toUpperCase();
  const isAdmin = role === "admin";
  $("openMemories").classList.toggle("hidden", !isAdmin);
  $("openMemories").hidden = !isAdmin;
  if (!isAdmin) $("memoryModal").classList.add("hidden");
}
function addMessage(role, content) {
  $("welcome").classList.add("hidden");
  const row = document.createElement("div");
  row.className = "msg " + (role === "user" ? "user" : "assistant");
  const avatar = document.createElement("div");
  avatar.className = "msg-avatar";
  avatar.textContent = role === "user" ? "U" : "M";
  const bubble = document.createElement("div");
  bubble.className = "bubble";
  bubble.textContent = content;
  row.append(avatar, bubble);
  $("messages").append(row);
  $("messages").scrollTop = $("messages").scrollHeight;
}
async function loadConversations() {
  const data = await api("/conversations");
  conversations = data.conversations || [];
  $("chatList").replaceChildren();
  conversations.forEach(item => {
    const button = document.createElement("button");
    button.className = "chat-item" + (item.id === currentConversation ? " active" : "");
    button.textContent = item.title || "New Chat";
    button.addEventListener("click", () => openConversation(item.id));
    $("chatList").append(button);
  });
}
function resetChatView() {
  currentConversation = null;
  $("messages").replaceChildren();
  $("welcome").classList.remove("hidden");
  document.querySelectorAll(".chat-item").forEach(item => item.classList.remove("active"));
}
async function createConversationForMessage(firstMessage) {
  const title = firstMessage.replace(/\\s+/g, " ").trim().slice(0, 64) || "New Chat";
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
    data.messages.forEach(m => addMessage(m.role, m.content));
  }
  await loadConversations();
}
$("newChat").addEventListener("click", resetChatView);
$("logout").addEventListener("click", () => signOut(auth));
$("chatForm").addEventListener("submit", async event => {
  event.preventDefault();
  const content = $("prompt").value.trim();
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
    if (!currentConversation) await createConversationForMessage(content);
    addMessage("user", content);
    $("prompt").value = "";
    const waiting = document.createElement("div");
    waiting.className = "msg assistant";
    waiting.dataset.waiting = "true";
    const waitingAvatar = document.createElement("div");
    waitingAvatar.className = "msg-avatar";
    waitingAvatar.textContent = "M";
    const waitingBubble = document.createElement("div");
    waitingBubble.className = "bubble";
    waitingBubble.classList.add("thinking-bubble");
    waitingBubble.innerHTML = '<span class="thinking-label">Mera AI soch raha hai</span><span class="thinking-dots" aria-label="Thinking"><i></i><i></i><i></i></span>';
    waiting.append(waitingAvatar, waitingBubble);
    $("messages").append(waiting);
    $("messages").scrollTop = $("messages").scrollHeight;
    try {
      const result = await api("/chat", {
        method: "POST",
        body: JSON.stringify({ conversation_id: currentConversation, message: content })
      });
      waiting.remove();
      addMessage("assistant", result.reply);
    } catch (error) {
      waiting.remove();
      addMessage("assistant", "Maaf kijiye, abhi jawab nahi mil paya: " + error.message);
    }
  } finally {
    $("send").disabled = false;
    $("prompt").disabled = false;
    $("prompt").focus();
  }
});
document.querySelectorAll(".suggestion").forEach(button => button.addEventListener("click", () => {
  $("prompt").value = button.dataset.prompt;
  $("prompt").focus();
}));
$("prompt").addEventListener("keydown", event => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    $("chatForm").requestSubmit();
  }
});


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

onAuthStateChanged(auth, async user => {
  if (!user) {
    currentConversation = null;
    conversations = [];
    $("authView").classList.add("hidden");
    $("authView").classList.remove("login-gate");
    $("appView").classList.remove("hidden");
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
