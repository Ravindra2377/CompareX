import AsyncStorage from "@react-native-async-storage/async-storage";

const LOCATION_STORAGE_KEY = "@CompareZ_location";

const DEFAULT_LOCATION = {
  latitude: null,
  longitude: null,
  city: "",
  pincode: "",
};

const REGIONAL_TARIFF_TABLE = [
  {
    match: /hyderabad|secunderabad|warangal|nizamabad|telangana/i,
    pinPrefix: "50",
    region: "Telangana",
    rate: 8.0,
    climate: "Hot & semi-arid summer climate",
    source: "TGSPDCL / TSERC domestic slab reference",
    updated_at: "2026-12-01",
  },
  {
    match: /visakhapatnam|vizag|vijayawada|guntur|tirupati|nellore|kurnool|andhra\s*pradesh/i,
    pinPrefix: "51|52|53",
    region: "Andhra Pradesh",
    rate: 7.5,
    climate: "Hot & humid coastal/inland climate",
    source: "APERC domestic slab reference",
    updated_at: "2026-12-01",
  },
  {
    match: /bengaluru|bangalore|mysuru|mangaluru|hubballi|karnataka/i,
    pinPrefix: "56|57|58|59",
    region: "Karnataka",
    rate: 7.5,
    climate: "Moderate tropical climate",
    source: "BESCOM / KERC domestic slab reference",
    updated_at: "2026-12-01",
  },
  {
    match: /mumbai|pune|nagpur|thane|nashik|maharashtra/i,
    pinPrefix: "40|41|42|43|44",
    region: "Maharashtra",
    rate: 9.5,
    climate: "Warm & humid coastal/inland climate",
    source: "MERC / MSEDCL domestic slab reference",
    updated_at: "2026-12-01",
  },
  {
    match: /delhi|new delhi|noida|gurgaon|gurugram|faridabad|ghaziabad|ncr/i,
    pinPrefix: "11",
    region: "Delhi NCR",
    rate: 7.0,
    climate: "Extreme summer heat",
    source: "DERC domestic slab reference",
    updated_at: "2026-12-01",
  },
  {
    match: /chennai|coimbatore|madurai|trichy|salem|tamil\s*nadu/i,
    pinPrefix: "60|61|62|63|64",
    region: "Tamil Nadu",
    rate: 6.5,
    climate: "Hot & humid coastal climate",
    source: "TNERC / TANGEDCO domestic slab reference",
    updated_at: "2026-12-01",
  },
  {
    match: /kochi|thiruvananthapuram|kozhikode|kerala/i,
    pinPrefix: "67|68|69",
    region: "Kerala",
    rate: 7.0,
    climate: "Warm & humid tropical climate",
    source: "KSERC domestic slab reference",
    updated_at: "2026-12-01",
  },
  {
    match: /kolkata|howrah|siliguri|west\s*bengal/i,
    pinPrefix: "70|71|72|73|74",
    region: "West Bengal",
    rate: 7.5,
    climate: "Humid subtropical climate",
    source: "WBERC / CESC domestic slab reference",
    updated_at: "2026-12-01",
  },
  {
    match: /ahmedabad|surat|vadodara|rajkot|gujarat/i,
    pinPrefix: "36|37|38|39",
    region: "Gujarat",
    rate: 7.0,
    climate: "Hot & dry summer climate",
    source: "GERC domestic slab reference",
    updated_at: "2026-12-01",
  },
  {
    match: /jaipur|jodhpur|udaipur|rajasthan/i,
    pinPrefix: "30|31|32|33|34",
    region: "Rajasthan",
    rate: 7.5,
    climate: "Extreme dry summer heat",
    source: "RERC domestic slab reference",
    updated_at: "2026-12-01",
  },
];

class LocationService {
  constructor() {
    this._location = null;
    this._loaded = false;
    this._listeners = new Set();
  }

  subscribe(listener) {
    if (typeof listener !== "function") return () => {};
    this._listeners.add(listener);
    return () => this._listeners.delete(listener);
  }

  _notify() {
    const loc = this.getLocation();
    this._listeners.forEach((fn) => {
      try {
        fn(loc);
      } catch {}
    });
  }

  async init() {
    if (this._loaded) return this._location;
    try {
      const stored = await AsyncStorage.getItem(LOCATION_STORAGE_KEY);
      if (stored) {
        this._location = JSON.parse(stored);
      }
    } catch (e) {
      console.warn("[LocationService] Failed to load stored location:", e);
    }
    this._loaded = true;
    return this._location;
  }

  getLocation() {
    return this._location || DEFAULT_LOCATION;
  }

  hasLocationSet() {
    return Boolean(this._location && (this._location.city || this._location.pincode));
  }

  async setLocation(location = {}) {
    this._location = {
      latitude: location.latitude ?? null,
      longitude: location.longitude ?? null,
      city: String(location.city || "").trim(),
      pincode: String(location.pincode || "").trim(),
    };
    this._loaded = true;
    try {
      await AsyncStorage.setItem(
        LOCATION_STORAGE_KEY,
        JSON.stringify(this._location)
      );
    } catch (e) {
      console.warn("[LocationService] Failed to persist location:", e);
    }
    this._notify();
    return this._location;
  }

  async clearLocation() {
    this._location = null;
    try {
      await AsyncStorage.removeItem(LOCATION_STORAGE_KEY);
    } catch {}
    this._notify();
  }

  /**
   * Returns an editable regional electricity tariff reference (₹/kWh), source metadata,
   * and climate context for Local Intelligence (AC True Cost & appliance recommendations).
   */
  getRegionalTariff(cityOverride, pincodeOverride) {
    const loc = this.getLocation();
    const city = String(cityOverride ?? loc.city ?? "").trim();
    const pincode = String(pincodeOverride ?? loc.pincode ?? "").trim();

    for (const entry of REGIONAL_TARIFF_TABLE) {
      const cityMatch = city && entry.match.test(city);
      const pinPrefixes = entry.pinPrefix.split("|");
      const pinMatch = pincode && pinPrefixes.some((p) => pincode.startsWith(p));
      if (cityMatch || (!city && pinMatch)) {
        return {
          city: city || entry.region,
          region: entry.region,
          rate: entry.rate,
          climate: entry.climate,
          source: entry.source,
          updated_at: entry.updated_at,
          is_estimate: true,
          note: `Reference tariff ₹${entry.rate.toFixed(1)}/kWh for ${city || entry.region} (${entry.source}, ${entry.updated_at}). Editable — actual slabs vary by DISCOM.`,
        };
      }
    }

    return {
      city: city || "",
      region: city || "India",
      rate: 8.0,
      climate: "General Indian residential usage",
      source: "Illustrative Indian residential reference",
      updated_at: "2026-12-01",
      is_estimate: true,
      note: "Default ₹8.0/kWh residential reference (editable). Actual tariffs depend on your electricity provider and slab.",
    };
  }
}

export default new LocationService();
