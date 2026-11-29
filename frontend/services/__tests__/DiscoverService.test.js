import DiscoverService, { DISCOVER_TABS, FALLBACK_DISCOVER_FEED } from "../DiscoverService";
import AsyncStorage from "@react-native-async-storage/async-storage";

describe("DiscoverService", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("exports standard discover tabs", () => {
    expect(DISCOVER_TABS).toHaveLength(5);
    expect(DISCOVER_TABS.map((t) => t.id)).toEqual([
      "for_you",
      "trending",
      "technology",
      "lifestyle",
      "auto",
    ]);
  });

  it("returns fallback feed when network fails or offline", async () => {
    global.fetch = jest.fn().mockImplementation(() => Promise.resolve({ ok: false }));
    const feed = await DiscoverService.getDiscoverFeed("for_you");
    expect(feed).toBeDefined();
    expect(feed.today_intelligence.title).toContain("flagship");
    expect(feed.comparison_of_the_day.title).toContain("Sony WH-1000XM5");
    expect(feed.buying_guides.length).toBeGreaterThan(0);
  });

  it("filters feed by technology category correctly", async () => {
    const feed = await DiscoverService.getDiscoverFeed("technology");
    expect(feed.category).toBe("technology");
    expect(feed.today_intelligence).toBeDefined();
    expect(feed.comparison_of_the_day).toBeDefined();
  });

  it("fetches single article by ID", async () => {
    const article = await DiscoverService.getArticle("today-flagship-premium");
    expect(article).toBeDefined();
    expect(article.id).toBe("today-flagship-premium");
    expect(article.source_domain).toBe("chinamobilemag.de");
    expect(article.sections).toBeDefined();
  });

  it("toggles and checks article bookmark state in AsyncStorage", async () => {
    let storage = null;
    AsyncStorage.getItem.mockImplementation(async () => storage);
    AsyncStorage.setItem.mockImplementation(async (key, val) => {
      storage = val;
    });

    const isBookmarkedInitial = await DiscoverService.isArticleBookmarked("test-article-1");
    expect(isBookmarkedInitial).toBe(false);

    const toggledOn = await DiscoverService.toggleBookmark("test-article-1");
    expect(toggledOn).toBe(true);

    const isBookmarkedAfter = await DiscoverService.isArticleBookmarked("test-article-1");
    expect(isBookmarkedAfter).toBe(true);

    const toggledOff = await DiscoverService.toggleBookmark("test-article-1");
    expect(toggledOff).toBe(false);
  });
});
