jest.mock("../secureStorage", () => {
  const store = {
    getItem: jest.fn(),
    setItem: jest.fn(),
    removeItem: jest.fn(),
  };
  return {
    __esModule: true,
    default: store,
    secureStorage: store,
  };
});

import ConversationService from "../ConversationService";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { secureStorage } from "../secureStorage";

describe("ConversationService", () => {
  let storage = {};

  beforeEach(() => {
    jest.clearAllMocks();
    storage = {
      "@comparez_device_id": "dev_test_1",
    };
    AsyncStorage.getItem.mockImplementation(async (key) => storage[key] || null);
    AsyncStorage.setItem.mockImplementation(async (key, val) => {
      storage[key] = String(val);
    });
    AsyncStorage.removeItem.mockImplementation(async (key) => {
      delete storage[key];
    });
    global.fetch = jest.fn();
  });

  describe("listConversations", () => {
    it("returns local conversations when unauthenticated", async () => {
      secureStorage.getItem.mockResolvedValue(null);
      const mockLocal = [
        { id: "c1", title: "Milk comparison", updated_at: "2026-11-28" },
      ];
      storage["comparez_saved_conversations_guest"] = JSON.stringify(mockLocal);

      const res = await ConversationService.listConversations();
      expect(res).toEqual(mockLocal);
    });

    it("fetches from backend when token is present and caches locally", async () => {
      secureStorage.getItem.mockImplementation(async (key) => {
        if (key === "userToken") return "mock-jwt-token";
        if (key === "userData") return JSON.stringify({ id: "user_123" });
        return null;
      });
      const backendData = [
        { id: 101, title: "iPhone vs Galaxy", updated_at: "2026-11-28" },
      ];
      global.fetch.mockResolvedValueOnce({
        ok: true,
        json: async () => backendData,
      });

      const res = await ConversationService.listConversations();
      expect(res).toEqual(backendData);

      const cached = storage["comparez_saved_conversations_user_123"];
      expect(JSON.parse(cached)).toEqual(backendData);
    });
  });

  describe("saveLocalConversation & deleteConversation", () => {
    it("saves and deletes conversations from local storage", async () => {
      secureStorage.getItem.mockResolvedValue(null);
      await ConversationService.saveLocalConversation({
        id: "test-conv-1",
        title: "Test Chat",
      });

      let list = await ConversationService.listConversations();
      expect(list.length).toBe(1);
      expect(list[0].title).toBe("Test Chat");

      await ConversationService.deleteConversation("test-conv-1");
      list = await ConversationService.listConversations();
      expect(list.length).toBe(0);
    });
  });

  describe("getConversation", () => {
    it("retrieves a conversation by id from local storage", async () => {
      secureStorage.getItem.mockResolvedValue(null);
      await ConversationService.saveLocalConversation({
        id: "conv-42",
        title: "Protein powder review",
      });

      const found = await ConversationService.getConversation("conv-42");
      expect(found).toBeTruthy();
      expect(found.title).toBe("Protein powder review");
    });
  });

  describe("renameConversation, togglePinConversation & auto-save", () => {
    it("renames and pins conversations in local storage and sorts pinned first", async () => {
      secureStorage.getItem.mockResolvedValue(null);
      await ConversationService.saveLocalConversation({ id: "local-1", title: "First Chat" });
      await ConversationService.saveLocalConversation({ id: "local-2", title: "Second Chat" });

      await ConversationService.renameConversation("local-1", "Renamed First Chat");
      await ConversationService.togglePinConversation("local-1", true);

      const list = await ConversationService.listConversations();
      expect(list[0].id).toBe("local-1");
      expect(list[0].title).toBe("Renamed First Chat");
      expect(list[0].pinned).toBe(true);
    });

    it("skips auto-saving when ai_memory_enabled is false for guest device or authenticated user", async () => {
      // Guest device case using DiscoverService's @comparez_discover_preferences_dev_<id> key
      secureStorage.getItem.mockResolvedValue(null);
      storage["@comparez_device_id"] = "dev_test_1";
      storage["@comparez_discover_preferences_dev_dev_test_1"] = JSON.stringify({ ai_memory_enabled: false });

      await ConversationService.saveLocalConversation({ id: "local-99", title: "Private Guest Chat" });
      let list = await ConversationService.listConversations();
      expect(list.length).toBe(0);

      // Authenticated user case using DiscoverService's @comparez_discover_preferences_user_<uid> key
      secureStorage.getItem.mockImplementation(async (key) => {
        if (key === "userData") return JSON.stringify({ id: "user_123" });
        return null;
      });
      storage["@comparez_discover_preferences_user_user_123"] = JSON.stringify({ ai_memory_enabled: false });

      await ConversationService.saveLocalConversation({ id: "local-100", title: "Private User Chat" });
      list = await ConversationService.listConversations();
      expect(list.length).toBe(0);
    });

    it("preserves renamed title and pinned status on follow-up saveLocalConversation updates", async () => {
      secureStorage.getItem.mockResolvedValue(null);
      await ConversationService.saveLocalConversation({ id: "local-50", title: "Original Query" });
      await ConversationService.renameConversation("local-50", "Custom Renamed Title");
      await ConversationService.togglePinConversation("local-50", true);

      // Follow-up turn passes a new prompt as title
      await ConversationService.saveLocalConversation({
        id: "local-50",
        title: "Follow-up prompt text",
        messages: [{ role: "user", content: "Follow-up" }],
      });

      const list = await ConversationService.listConversations();
      expect(list[0].title).toBe("Custom Renamed Title");
      expect(list[0].pinned).toBe(true);
      expect(list[0].messages.length).toBe(1);
    });

    it("preserves cached offline messages when backend listConversations returns summaries without messages", async () => {
      secureStorage.getItem.mockImplementation(async (key) => {
        if (key === "userToken") return "mock-jwt-token";
        if (key === "userData") return JSON.stringify({ id: "user_123" });
        return null;
      });
      storage["comparez_saved_conversations_user_123"] = JSON.stringify([
        {
          id: 101,
          title: "iPhone vs Galaxy",
          pinned: true,
          messages: [{ role: "user", content: "Compare" }, { role: "assistant", content: "Summary" }],
        },
      ]);

      global.fetch.mockResolvedValueOnce({
        ok: true,
        json: async () => [{ id: 101, title: "iPhone vs Galaxy", pinned: true, updated_at: "2026-11-30" }],
      });

      const res = await ConversationService.listConversations();
      expect(res[0].messages).toHaveLength(2);
      const cached = JSON.parse(storage["comparez_saved_conversations_user_123"]);
      expect(cached[0].messages).toHaveLength(2);
    });
  });

  describe("clearAllConversations", () => {
    it("clears local data for guests (including account-isolated research and search history keys)", async () => {
      secureStorage.getItem.mockResolvedValue(null);
      await ConversationService.saveLocalConversation({ id: "local-7", title: "Temp" });
      storage["comparez_saved_research_guest"] = "[1]";
      storage["comparex_search_history_guest"] = "[\"q\"]";
      storage["comparez_saved_research"] = "[1]";
      storage["comparex_search_history"] = "[\"q\"]";

      expect(await ConversationService.clearAllConversations()).toBe(true);
      expect(await ConversationService.listConversations()).toEqual([]);
      expect(storage["comparez_saved_research_guest"]).toBeUndefined();
      expect(storage["comparex_search_history_guest"]).toBeUndefined();
      expect(storage["comparez_saved_research"]).toBeUndefined();
      expect(storage["comparex_search_history"]).toBeUndefined();
    });

    it("keeps local data when the server deletion fails", async () => {
      secureStorage.getItem.mockImplementation(async (key) => {
        if (key === "userToken") return "tok";
        if (key === "userData") return JSON.stringify({ id: "u1" });
        return null;
      });
      storage["comparez_saved_conversations_u1"] = JSON.stringify([{ id: 1, title: "Keep" }]);
      global.fetch.mockResolvedValueOnce({ ok: false, status: 500 });

      expect(await ConversationService.clearAllConversations()).toBe(false);
      expect(storage["comparez_saved_conversations_u1"]).toBeDefined();
    });
  });
});
