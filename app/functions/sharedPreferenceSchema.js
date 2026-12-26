// Generated from src/lib/preferenceSchema.ts (3f2f2f4aa601ab81829563be8b3d1b42de387195470d57436e124e4970b6de06).
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// app/src/lib/preferenceSchema.ts
var preferenceSchema_exports = {};
__export(preferenceSchema_exports, {
  PREFERENCE_VERSION: () => PREFERENCE_VERSION,
  answerValue: () => answerValue,
  isCalendarDay: () => isCalendarDay,
  preferenceAnswers: () => preferenceAnswers,
  preferenceCompleteness: () => preferenceCompleteness,
  preferenceFields: () => preferenceFields,
  preferenceMirrors: () => preferenceMirrors,
  validatePreferencePatch: () => validatePreferencePatch
});
module.exports = __toCommonJS(preferenceSchema_exports);

// app/src/lib/staticData.ts
var cities = [
  "Bengaluru",
  "Mumbai",
  "Delhi NCR",
  "Hyderabad",
  "Pune",
  "Chennai",
  "Kolkata",
  "Ahmedabad",
  "Jaipur",
  "Chandigarh",
  "Kochi",
  "Goa",
  "Lucknow",
  "Indore",
  "Coimbatore"
];
var localitiesByCity = {
  Bengaluru: [
    "Koramangala",
    "HSR Layout",
    "Indiranagar",
    "Whitefield",
    "Electronic City",
    "BTM Layout",
    "Bellandur",
    "Marathahalli",
    "Jayanagar",
    "JP Nagar",
    "Sarjapur Road",
    "Hebbal",
    "Yelahanka",
    "Banashankari",
    "Malleshwaram",
    "Rajajinagar",
    "Frazer Town",
    "Domlur",
    "Kadubeesanahalli",
    "Mahadevapura"
  ],
  Hyderabad: [
    "Hitech City",
    "Gachibowli",
    "Madhapur",
    "Kondapur",
    "Banjara Hills",
    "Jubilee Hills",
    "Kukatpally",
    "Begumpet",
    "Miyapur",
    "Manikonda",
    "Financial District",
    "Nanakramguda",
    "Ameerpet",
    "Somajiguda",
    "Dilsukhnagar",
    "Uppal",
    "Secunderabad",
    "Tolichowki",
    "Mehdipatnam",
    "Nizampet",
    "Hafeezpet",
    "Chandanagar",
    "Attapur"
  ],
  Mumbai: [
    "Andheri West",
    "Andheri East",
    "Bandra West",
    "Bandra East",
    "Powai",
    "Juhu",
    "Malad West",
    "Goregaon West",
    "Worli",
    "Dadar",
    "Thane West",
    "Navi Mumbai",
    "Vashi",
    "Khar West",
    "Santacruz",
    "Lower Parel",
    "Chembur",
    "Ghatkopar",
    "Kandivali",
    "Borivali"
  ],
  "Delhi NCR": [
    "Gurgaon Sector 56",
    "Cyber City",
    "DLF Phase 1-5",
    "Golf Course Road",
    "Sohna Road",
    "Noida Sector 62",
    "Noida Sector 18",
    "Greater Noida",
    "Saket",
    "Hauz Khas",
    "Vasant Kunj",
    "Greater Kailash",
    "Dwarka",
    "Indirapuram",
    "Lajpat Nagar",
    "Connaught Place"
  ],
  Pune: [
    "Koregaon Park",
    "Kalyani Nagar",
    "Hinjewadi",
    "Magarpatta",
    "Viman Nagar",
    "Kothrud",
    "Baner",
    "Wakad",
    "Aundh",
    "Bavdhan",
    "Pimple Saudagar",
    "Kharadi",
    "Hadapsar",
    "Shivaji Nagar"
  ],
  Chennai: [
    "Anna Nagar",
    "Adyar",
    "T. Nagar",
    "Velachery",
    "OMR",
    "Nungambakkam",
    "Mylapore",
    "Kilpauk",
    "Besant Nagar",
    "Thiruvanmiyur",
    "Perungudi",
    "Thoraipakkam",
    "Sholinganallur",
    "Guindy",
    "Porur"
  ],
  Kolkata: [
    "Salt Lake",
    "New Town",
    "Park Street",
    "Ballygunge",
    "Dum Dum",
    "Howrah",
    "Gariahat",
    "Alipore",
    "Rajarhat",
    "Jadavpur",
    "Behala"
  ],
  Ahmedabad: [
    "Satellite",
    "Bodakdev",
    "SG Highway",
    "Navrangpura",
    "Prahlad Nagar",
    "Vastrapur",
    "Thaltej",
    "Bopal",
    "Maninagar",
    "Gota"
  ],
  Jaipur: [
    "Malviya Nagar",
    "Vaishali Nagar",
    "Mansarovar",
    "C-Scheme",
    "Raja Park",
    "Tonk Road",
    "Jagatpura",
    "Bani Park"
  ],
  Chandigarh: [
    "Sector 17",
    "Sector 35",
    "Sector 22",
    "Sector 43",
    "Sector 8",
    "Mohali Phase 7",
    "Panchkula Sector 5",
    "Zirakpur"
  ],
  Kochi: [
    "Kakkanad",
    "Edappally",
    "Marine Drive",
    "Kaloor",
    "Fort Kochi",
    "Palarivattom",
    "Aluva",
    "Vyttila",
    "Infopark"
  ],
  Goa: [
    "Panaji",
    "Porvorim",
    "Candolim",
    "Calangute",
    "Margao",
    "Vasco da Gama",
    "Anjuna",
    "Baga",
    "Assagao"
  ],
  Lucknow: [
    "Gomti Nagar",
    "Hazratganj",
    "Aliganj",
    "Indira Nagar",
    "Mahanagar",
    "Vibhuti Khand",
    "Ashiyana"
  ],
  Indore: [
    "Vijay Nagar",
    "Palasia",
    "Bhawarkua",
    "AB Road",
    "Rau",
    "Geeta Bhawan"
  ],
  Coimbatore: [
    "RS Puram",
    "Gandhipuram",
    "Peelamedu",
    "Saibaba Colony",
    "Saravanampatti",
    "Race Course"
  ]
};
var allIndiaLocalities = Object.entries(localitiesByCity).flatMap(
  ([cityName, locs]) => locs.map((locality) => ({ locality, city: cityName }))
);

// app/src/lib/preferenceSchema.ts
var PREFERENCE_VERSION = 2;
var preferenceFields = [
  { key: "search.cities", label: "Search cities", domain: "search", type: "choices", options: [...cities] },
  { key: "search.localities", label: "Search localities", domain: "search", type: "locations" },
  { key: "search.budgetMin", label: "Minimum monthly budget", domain: "search", type: "money" },
  { key: "search.budgetMax", label: "Maximum monthly budget", domain: "search", type: "money" },
  { key: "search.moveIn", label: "Move-in date", domain: "search", type: "date" },
  { key: "search.roomTypes", label: "Room preferences", domain: "search", type: "choices", options: ["Private room", "Shared room", "Entire flat", "PG / Coliving"], any: true },
  { key: "search.occupancy", label: "Preferred occupancy", domain: "search", type: "choice", options: ["single", "shared"], any: true },
  { key: "search.furnishing", label: "Furnishing preferences", domain: "search", type: "choices", options: ["Furnished", "Semi-furnished", "Unfurnished"], any: true },
  { key: "search.amenities", label: "Desired amenities", domain: "search", type: "locations", any: true },
  { key: "search.leaseMonths", label: "Preferred lease length in months", domain: "search", type: "months", any: true },
  ...["diet", "smoking", "drinking", "sleep", "cleanliness", "privacy", "guests", "workFromHome", "petsOwnership", "noise"].map((key) => ({ key: "personal." + key, label: { diet: "Diet", smoking: "Smoking", drinking: "Drinking", sleep: "Sleep", cleanliness: "Cleanliness", privacy: "Privacy", guests: "Guests", workFromHome: "Work from home", petsOwnership: "Pet ownership", noise: "Noise tolerance" }[key], domain: "personal", type: "choice", options: { diet: ["veg", "non_veg", "egg", "flexible"], smoking: ["never", "outside", "regular"], drinking: ["never", "occasionally", "regularly"], sleep: ["early", "late", "flexible"], cleanliness: ["high", "regular", "relaxed"], privacy: ["low", "moderate", "high"], guests: ["often", "sometimes", "rarely"], workFromHome: ["never", "hybrid", "daily"], petsOwnership: ["none", "has_pets"], noise: ["low", "moderate", "high"] }[key] })),
  ...["diet", "smoking", "drinking", "sleep", "cleanliness", "privacy", "guests", "workFromHome", "pets", "noise"].map((key) => ({ key: "desired." + key, label: "Roommate " + key.replace(/([A-Z])/g, " $1").toLowerCase(), domain: "desired", type: "choice", any: true, options: { diet: ["veg", "non_veg", "egg", "flexible"], smoking: ["never", "outside", "regular"], drinking: ["never", "occasionally", "regularly"], sleep: ["early", "late", "flexible"], cleanliness: ["high", "regular", "relaxed"], privacy: ["low", "moderate", "high"], guests: ["often", "sometimes", "rarely"], workFromHome: ["never", "hybrid", "daily"], pets: ["accepts", "not_accepts", "allergy"], noise: ["low", "moderate", "high"] }[key] })),
  { key: "desired.gender", label: "Preferred roommate gender", domain: "desired", type: "choice", options: ["female", "male"], any: true }
];
function isCalendarDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = /* @__PURE__ */ new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value && Number(value.slice(0, 4)) >= 1900;
}
function validatePreferencePatch(patch, intents, now) {
  if (!patch || typeof patch !== "object" || Array.isArray(patch) || Object.keys(patch).length > preferenceFields.length) throw Error("Choose a valid preference patch.");
  const result = {};
  for (const [key, raw] of Object.entries(patch)) {
    const f = preferenceFields.find((f2) => f2.key === key), a = raw;
    if (!f || !a || typeof a !== "object" || Array.isArray(a) || !["unanswered", "answered", "skipped", "not_applicable"].includes(a.state) || Object.keys(a).some((k) => !["state", "value", "skippedAt"].includes(k))) throw Error("Refresh NestMate before saving these preferences.");
    if (a.state === "not_applicable" && !(f.domain === "search" && !intents.some((i) => ["find_room", "team_up"].includes(i)))) throw Error("This preference is applicable. Answer it or skip it.");
    if (a.state !== "answered") {
      result[key] = a.state === "skipped" ? { state: "skipped", skippedAt: now } : { state: a.state };
      continue;
    }
    let v = a.value;
    if (v === "any" && f.any) {
      result[key] = { state: "answered", value: "any" };
      continue;
    }
    if (f.type === "money" || f.type === "months") {
      if (typeof v !== "number" || !Number.isFinite(v) || (f.key === "search.budgetMax" ? v <= 0 : v < 0) || v > 1e8 || f.type === "months" && (!Number.isInteger(v) || v < 1 || v > 60)) throw Error("Check " + f.label + ".");
    } else if (f.type === "date") {
      if (!isCalendarDay(v)) throw Error("Choose a real calendar date.");
    } else if (f.type === "choice") {
      if (typeof v !== "string" || !f.options?.includes(v)) throw Error("Check " + f.label + ".");
    } else {
      if (!Array.isArray(v) || v.length > 30 || v.some((x) => typeof x !== "string" || !x.trim() || x.length > 128 || f.options && !f.options.includes(x))) throw Error("Check " + f.label + ".");
      v = [...new Set(v.map((x) => x.trim()))];
      if (!v.length) throw Error("Choose a value or mark this unanswered.");
    }
    result[key] = { state: "answered", value: v };
  }
  return result;
}
function preferenceAnswers(profile) {
  const explicit = profile?.preferencesV2?.schemaVersion === 2 ? profile.preferencesV2.answers || {} : {};
  const legacyBudget = explicit.budget;
  const out = {}, p = profile || {}, h = p.housingPreferences || {};
  const set = (key, v) => {
    if (v !== void 0 && v !== null && v !== "" && v !== 0 && (!Array.isArray(v) || v.length)) out[key] = { state: "answered", value: v };
  };
  const roomTypes = p.preferredRoomTypes ?? h.preferredRoomTypes;
  const normalizedRoomTypes = Array.isArray(roomTypes) ? roomTypes.map((t) => t === "Full flat" ? "Entire flat" : t) : roomTypes;
  set("search.cities", h.preferredCities);
  set("search.localities", h.preferredLocalities);
  set("search.budgetMin", h.budgetMin);
  set("search.budgetMax", legacyBudget ? legacyBudget.state === "answered" ? legacyBudget.value?.max : void 0 : h.budgetMax || p.budgetMax || p.budget);
  set("search.moveIn", h.moveInDate || p.moveInDate);
  set("search.roomTypes", normalizedRoomTypes);
  set("search.occupancy", p.occupancyPreference ?? h.occupancyPreference);
  const rawGenderPref = p.roommateGenderPreference || p.quizAnswers?.roommate_gender;
  const genderPrefRaw = typeof rawGenderPref === "string" ? rawGenderPref.trim().toLowerCase() : "";
  if (["any", "female", "male"].includes(genderPrefRaw)) set("desired.gender", genderPrefRaw);
  if (p.personalLifestyle?.version === 1) {
    for (const [key, v] of Object.entries(p.personalLifestyle.answers || {})) if (!["pets", "smoke", "clean"].includes(key)) set("personal." + key, v);
  }
  for (const [alias, key] of [["smoke", "smoking"], ["clean", "cleanliness"]]) {
    const old = explicit["personal." + alias];
    if (old) out["personal." + key] = old;
    else if (p.personalLifestyle?.version === 1 && !out["personal." + key]) set("personal." + key, p.personalLifestyle.answers?.[alias]);
  }
  for (const [key, v] of Object.entries(p.desiredRoommatePreferences || {})) set("desired." + key, v);
  const valid = {};
  for (const [key, value] of Object.entries(out)) {
    try {
      Object.assign(valid, validatePreferencePatch({ [key]: value }, h.activeIntents || [], Date.now()));
    } catch {
    }
  }
  for (const field of preferenceFields) {
    if (Object.hasOwn(explicit, field.key)) valid[field.key] = explicit[field.key];
  }
  return valid;
}
var answerValue = (answers, key) => answers[key]?.state === "answered" ? answers[key].value : void 0;
function preferenceCompleteness(answers, intents) {
  const applicable = preferenceFields.filter((f) => f.domain !== "search" || intents.some((i) => ["find_room", "team_up"].includes(i)));
  const answered = applicable.filter((f) => answers[f.key]?.state === "answered").length;
  return { answered, applicable: applicable.length, missing: applicable.filter((f) => !answers[f.key] || answers[f.key].state === "unanswered").map((f) => f.key), complete: applicable.length > 0 && answered === applicable.length };
}
function preferenceMirrors(answers, previous) {
  const value = (key, fallback) => answerValue(answers, key) ?? fallback;
  const habits = {}, desired = {};
  for (const f of preferenceFields) {
    const v = answerValue(answers, f.key);
    if (typeof v === "string") {
      if (f.domain === "personal" && v !== "any") habits[f.key.split(".")[1]] = v;
      if (f.domain === "desired") desired[f.key.split(".")[1]] = v;
    }
  }
  const genderDesired = answerValue(answers, "desired.gender");
  const genderMirror = genderDesired === "female" ? "Female" : genderDesired === "male" ? "Male" : genderDesired === "any" ? "Any" : void 0;
  return { housingPreferences: { ...previous.housingPreferences, preferredCities: value("search.cities", []), preferredLocalities: value("search.localities", []), budgetMin: value("search.budgetMin", 0), budgetMax: value("search.budgetMax", 0), moveInDate: value("search.moveIn", "") }, budget: value("search.budgetMax", 0), budgetMin: value("search.budgetMin", 0), moveInDate: value("search.moveIn", ""), preferredRoomTypes: value("search.roomTypes", []) === "any" ? [] : value("search.roomTypes", []), occupancyPreference: value("search.occupancy", "") === "any" ? "" : value("search.occupancy", ""), ...genderMirror ? { roommateGenderPreference: genderMirror } : {}, personalLifestyle: { version: 1, answers: habits }, desiredRoommatePreferences: desired };
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  PREFERENCE_VERSION,
  answerValue,
  isCalendarDay,
  preferenceAnswers,
  preferenceCompleteness,
  preferenceFields,
  preferenceMirrors,
  validatePreferencePatch
});
