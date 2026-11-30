import AsyncStorage from "@react-native-async-storage/async-storage";
import { API_URL } from "../config/api";
import { secureStorage } from "./secureStorage";
import { getPreferencesStorageKey } from "./DiscoverService";

const BASE_CONVERSATIONS_KEY = "comparez_saved_conversations";
const BASE_SAVED_RESEARCH_KEY = "comparez_saved_research";
const BASE_SEARCH_HISTORY_KEY = "comparex_search_history";

async function getAccountSuffix() {
  try {
    const rawUser = await secureStorage.getItem("userData");
    if (rawUser) {
      const user = JSON.parse(rawUser);
      const uid = user?.id || user?.email || user?.userId;
      if (uid) return String(uid);
    }
  } catch {}
  return "guest";
}

/**
 * Returns account-isolated storage key to prevent conversation leaks across shared devices.
 */
async function getAccountStorageKey() {
  const suffix = await getAccountSuffix();
  return `${BASE_CONVERSATIONS_KEY}_${suffix}`;
}

export async function getSavedResearchKey() {
  const suffix = await getAccountSuffix();
  return `${BASE_SAVED_RESEARCH_KEY}_${suffix}`;
}

export async function getSearchHistoryKey() {
  const suffix = await getAccountSuffix();
  return `${BASE_SEARCH_HISTORY_KEY}_${suffix}`;
}

async function isConversationAutoSaveEnabled() {
  try {
    const prefKey = await getPreferencesStorageKey();
    const rawPrefs = await AsyncStorage.getItem(prefKey);
    if (rawPrefs) {
      const parsed = JSON.parse(rawPrefs);
      if (parsed && parsed.ai_memory_enabled === false) {
        return false;
      }
    }
  } catch {}
  return true;
}

function sortConversations(list) {
  if (!Array.isArray(list)) return [];
  return [...list].sort((a, b) => {
    const pinDiff = (b?.pinned ? 1 : 0) - (a?.pinned ? 1 : 0);
    if (pinDiff !== 0) return pinDiff;
    const tA = new Date(a?.updated_at || a?.created_at || 0).getTime();
    const tB = new Date(b?.updated_at || b?.created_at || 0).getTime();
    return tB - tA;
  });
}

const ConversationService = {
  isAutoSaveEnabled: isConversationAutoSaveEnabled,
  getSavedResearchKey,
  getSearchHistoryKey,
  /**
   * Fetches list of conversations (from PostgreSQL backend if authenticated, fallback to account-isolated local storage).
   */
  async listConversations() {
    const storageKey = await getAccountStorageKey();

    try {
      const token = await secureStorage.getItem("userToken");
      if (token) {
        const resp = await fetch(`${API_URL}/ai/conversations`, {
          method: "GET",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
        });
        if (resp.ok) {
          const data = await resp.json();
          if (Array.isArray(data)) {
            let existingById = {};
            try {
              const rawLocal = await AsyncStorage.getItem(storageKey);
              if (rawLocal) {
                for (const c of JSON.parse(rawLocal)) {
                  if (c?.id) existingById[String(c.id)] = c;
                }
              }
            } catch {}

            const merged = data.map((conv) => {
              const local = existingById[String(conv.id)];
              if (!local) return conv;
              const hasBackendMessages = Array.isArray(conv.messages) && conv.messages.length > 0;
              const hasLocalMessages = Array.isArray(local.messages) && local.messages.length > 0;
              return {
                ...conv,
                messages: hasBackendMessages ? conv.messages : (hasLocalMessages ? local.messages : conv.messages),
                pinned: conv.pinned !== undefined ? conv.pinned : Boolean(local.pinned),
              };
            });

            const sorted = sortConversations(merged);
            // Cache locally for offline availability under the active account's key
            await AsyncStorage.setItem(storageKey, JSON.stringify(sorted));
            return sorted;
          }
        }
      }
    } catch (e) {
      // Backend unreachable; fallback to local storage
    }

    try {
      const raw = await AsyncStorage.getItem(storageKey);
      return raw ? sortConversations(JSON.parse(raw)) : [];
    } catch {
      return [];
    }
  },

  /**
   * Loads a full conversation with its message turns, sources, and metadata.
   */
  async getConversation(id) {
    if (!id) return null;
    const isLocalOnly = String(id).startsWith("local-") || isNaN(Number(id));
    const storageKey = await getAccountStorageKey();

    try {
      const token = await secureStorage.getItem("userToken");
      if (token && !isLocalOnly) {
        const resp = await fetch(`${API_URL}/ai/conversations/${id}`, {
          method: "GET",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
        });
        if (resp.ok) {
          const conv = await resp.json();
          return conv;
        }
      }
    } catch (e) {
      // Backend error; check local cache
    }

    try {
      const raw = await AsyncStorage.getItem(storageKey);
      if (raw) {
        const list = JSON.parse(raw);
        const found = list.find((c) => String(c.id) === String(id));
        if (found) return found;
      }
    } catch {}

    return null;
  },

  /**
   * Deletes a conversation session. Confirms with backend before reporting success.
   */
  async deleteConversation(id) {
    if (!id) return false;
    const isLocalOnly = String(id).startsWith("local-") || isNaN(Number(id));
    const storageKey = await getAccountStorageKey();

    try {
      const token = await secureStorage.getItem("userToken");
      if (token && !isLocalOnly) {
        const resp = await fetch(`${API_URL}/ai/conversations/${id}`, {
          method: "DELETE",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
        });
        if (!resp.ok && resp.status !== 404) {
          return false;
        }
      }
    } catch (e) {
      const token = await secureStorage.getItem("userToken");
      if (token && !isLocalOnly) {
        return false;
      }
    }

    try {
      const raw = await AsyncStorage.getItem(storageKey);
      if (raw) {
        const list = JSON.parse(raw);
        const filtered = list.filter((c) => String(c.id) !== String(id));
        await AsyncStorage.setItem(storageKey, JSON.stringify(filtered));
      }
      return true;
    } catch {
      return false;
    }
  },

  /**
   * Updates conversation metadata (title, pinned) on backend and local storage.
   */
  async updateConversation(id, updates) {
    if (!id || !updates) return false;
    const isLocalOnly = String(id).startsWith("local-") || isNaN(Number(id));
    const storageKey = await getAccountStorageKey();

    try {
      const token = await secureStorage.getItem("userToken");
      if (token && !isLocalOnly) {
        const resp = await fetch(`${API_URL}/ai/conversations/${id}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(updates),
        });
        if (!resp.ok && resp.status !== 404) {
          return false;
        }
      }
    } catch {
      const token = await secureStorage.getItem("userToken");
      if (token && !isLocalOnly) {
        return false;
      }
    }

    try {
      const raw = await AsyncStorage.getItem(storageKey);
      if (raw) {
        const list = JSON.parse(raw);
        const updated = list.map((c) => {
          if (String(c.id) === String(id)) {
            return { ...c, ...updates, updated_at: new Date().toISOString() };
          }
          return c;
        });
        await AsyncStorage.setItem(storageKey, JSON.stringify(sortConversations(updated)));
      }
      return true;
    } catch {
      return false;
    }
  },

  /**
   * Deletes every saved conversation (server copy for signed-in users, plus the local cache).
   * Returns false without touching local data if the server deletion fails.
   */
  async clearAllConversations() {
    const storageKey = await getAccountStorageKey();
    try {
      const token = await secureStorage.getItem("userToken");
      if (token) {
        const resp = await fetch(`${API_URL}/ai/conversations`, {
          method: "DELETE",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
        });
        if (!resp.ok && resp.status !== 404) return false;
      }
    } catch {
      return false;
    }
    try {
      const [researchKey, historyKey] = await Promise.all([
        getSavedResearchKey(),
        getSearchHistoryKey(),
      ]);
      await AsyncStorage.removeItem(storageKey);
      await AsyncStorage.removeItem(researchKey);
      await AsyncStorage.removeItem(historyKey);
      await AsyncStorage.removeItem(BASE_SAVED_RESEARCH_KEY);
      await AsyncStorage.removeItem(BASE_SEARCH_HISTORY_KEY);
      return true;
    } catch {
      return false;
    }
  },

  async renameConversation(id, title) {
    const trimmed = String(title || "").trim();
    if (!trimmed) return false;
    return this.updateConversation(id, { title: trimmed });
  },

  async togglePinConversation(id, pinned) {
    return this.updateConversation(id, { pinned: Boolean(pinned) });
  },

  /**
   * Saves or updates a local conversation session with full metadata (takeaways, followups),
   * respecting the user's AI memory / auto-save setting.
   */
  async saveLocalConversation(conv) {
    if (!conv || !conv.id) return;
    try {
      const allowed = await isConversationAutoSaveEnabled();
      if (!allowed) return;

      const storageKey = await getAccountStorageKey();
      const raw = await AsyncStorage.getItem(storageKey);
      let list = raw ? JSON.parse(raw) : [];
      const idx = list.findIndex((c) => String(c.id) === String(conv.id));
      if (idx >= 0) {
        const existing = list[idx];
        list[idx] = {
          ...existing,
          ...conv,
          // Preserve renamed title and pinned status on follow-up turns
          title: existing.title || conv.title,
          pinned: existing.pinned !== undefined ? existing.pinned : Boolean(conv.pinned),
          updated_at: new Date().toISOString(),
        };
      } else {
        list.unshift({ pinned: false, ...conv, created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
      }
      await AsyncStorage.setItem(storageKey, JSON.stringify(sortConversations(list).slice(0, 50)));
    } catch {}
  },

  /**
   * Truncates messages after an edited or regenerated turn so history stays synchronized.
   */
  async truncateConversation(id, messageCount) {
    if (!id) return;
    const isBackend = Number.isInteger(Number(id)) && Number(id) > 0;
    if (isBackend) {
      try {
        const token = await secureStorage.getItem("userToken");
        if (token) {
          await fetch(`${API_URL}/ai/conversations/${id}/messages?keep_count=${messageCount}`, {
            method: "DELETE",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
          });
        }
      } catch {}
    }

    try {
      const storageKey = await getAccountStorageKey();
      const raw = await AsyncStorage.getItem(storageKey);
      if (raw) {
        const list = JSON.parse(raw);
        const idx = list.findIndex((c) => String(c.id) === String(id));
        if (idx >= 0 && Array.isArray(list[idx].messages)) {
          list[idx].messages = list[idx].messages.slice(0, messageCount);
          list[idx].updated_at = new Date().toISOString();
          await AsyncStorage.setItem(storageKey, JSON.stringify(list));
        }
      }
    } catch {}
  },
};

export default ConversationService;
