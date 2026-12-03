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
    match: /hyderabad|secunderabad|telangana|warangal/i,
    pinPrefix: "50",
    region: "Telangana",
    rate: 8.0,
    climate: "Hot & semi-arid summer climate",
  },
  {
    match: /bengaluru|bangalore|mysuru|karnataka/i,
    pinPrefix: "56",
    region: "Karnataka",
    rate: 7.5,
    climate: "Moderate tropical climate",
  },
  {
    match: /mumbai|pune|nagpur|thane|maharashtra/i,
    pinPrefix: "40",
    region: "Maharashtra",
    rate: 9.5,
    climate: "Warm & humid coastal/inland climate",
  },
  {
    match: /delhi|new delhi|noida|gurgaon|gurugram|ncr/i,
    pinPrefix: "11",
    region: "Delhi NCR",
    rate: 7.0,
    climate: "Extreme summer heat",
  },
  {
    match: /chennai|coimbatore|madurai|tamil nadu/i,
    pinPrefix: "60",
    region: "Tamil Nadu",
    rate: 6.5,
    climate: "Hot & humid coastal climate",
  },
  {
    match: /kolkata|howrah|west bengal/i,
    pinPrefix: "70",
    region: "West Bengal",
    rate: 7.5,
    climate: "Humid subtropical climate",
  },
  {
    match: /ahmedabad|surat|vadodara|gujarat/i,
    pinPrefix: "38",
    region: "Gujarat",
    rate: 7.0,
    climate: "Hot & dry summer climate",
  },
];

class LocationService {
  constructor() {
    this._location = null;
    this._loaded = false;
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
    return this._location;
  }

  async clearLocation() {
    this._location = null;
    try {
      await AsyncStorage.removeItem(LOCATION_STORAGE_KEY);
    } catch {}
  }

  /**
   * Returns an editable regional electricity tariff reference (₹/kWh) and climate context
   * for Local Intelligence (AC True Cost & appliance recommendations).
   */
  getRegionalTariff(cityOverride, pincodeOverride) {
    const loc = this.getLocation();
    const city = String(cityOverride ?? loc.city ?? "").trim();
    const pincode = String(pincodeOverride ?? loc.pincode ?? "").trim();

    for (const entry of REGIONAL_TARIFF_TABLE) {
      if ((city && entry.match.test(city)) || (pincode && pincode.startsWith(entry.pinPrefix))) {
        return {
          city: city || entry.region,
          region: entry.region,
          rate: entry.rate,
          climate: entry.climate,
          is_estimate: true,
          note: `Reference residential tariff for ${city || entry.region} (editable). Actual slabs vary by DISCOM.`,
        };
      }
    }

    return {
      city: city || "India",
      region: city || "India",
      rate: 8.0,
      climate: "General Indian residential usage",
      is_estimate: true,
      note: "Default ₹8.0/kWh residential reference (editable). Actual tariffs depend on your electricity provider and slab.",
    };
  }
}

export default new LocationService();
