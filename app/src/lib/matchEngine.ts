/**
 * NestMate Core Matching Engine (Single Source of Truth)
 * 
 * Computes dual-perspective compatibility between:
 * - Seeker <-> Listing
 * - Seeker <-> Seeker (Roommate Team-Up)
 * - Host <-> Applicant
 * 
 * Rules:
 * - Budget overlap: 25%
 * - City / locality: 20%
 * - Move-in date proximity: 15%
 * - Gender preference (two-way): 15% (hard conflict caps score at 30 and is flagged)
 * - Lifestyle (smoking, pets, diet, sleep, occupation): 25% (only counted when BOTH sides have data)
 * - Missing data is 'unknown' and excluded from weights (never treated as mismatch).
 * - If fewer than 2 factors are known, score is null (level: 'unknown').
 */

export type MatchStatus = 'match' | 'partial' | 'mismatch' | 'unknown';
export type MatchLevel = 'high' | 'mid' | 'low' | 'unknown';

export interface MatchFactor {
  key: 'budget' | 'location' | 'timeline' | 'gender' | 'lifestyle';
  status: MatchStatus;
  label: string;
  detail: string;
  score: number; // 0.0 to 1.0 (or -1 if unknown)
  weight: number; // nominal weight (e.g. 25, 20, 15, 15, 25)
}

export interface MatchResult {
  score: number | null;
  level: MatchLevel;
  hasHardConflict: boolean;
  factors: MatchFactor[];
  chips: string[];
}

/** Helper to normalize string tokens for habits and preferences */
export function norm(val: any): string {
  if (val === null || val === undefined) return '';
  return String(val).toLowerCase().trim().replace(/[-_]+/g, ' ');
}

/** Extract numeric budget or rent values */
export function parseNumber(val: any): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (!val) return 0;
  const cleaned = String(val).replace(/[^\d.]/g, '');
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : 0;
}

/** Parse budget range [min, max] */
export function parseBudgetRange(entity: any): { min: number; max: number } {
  if (!entity) return { min: 0, max: 0 };
  const max = parseNumber(
    entity.budgetMax ||
    entity.budget ||
    entity.monthlyRent ||
    entity.partnerShare ||
    entity.totalRent ||
    entity.rent ||
    (entity.housingPreferences && (entity.housingPreferences.budgetMax || entity.housingPreferences.budget))
  );
  const min = parseNumber(
    entity.budgetMin ||
    (entity.housingPreferences && entity.housingPreferences.budgetMin)
  );
  return { min: min > 0 ? min : 0, max: max > 0 ? max : (min > 0 ? min : 0) };
}

/** Helper to check whether an actual gender satisfies a gender preference */
export function genderMatches(pref: string, actual: string): boolean {
  const p = norm(pref);
  const a = norm(actual);
  if (!p || p === 'any' || p === 'all') return true;
  if (!a) return true;
  if (p === a) return true;
  if (p.includes('female') && a === 'female') return true;
  if (p.includes('male') && !p.includes('female') && a === 'male') return true;
  return false;
}

/** Parse move-in timeline into approximate day offset from today */
export function parseMoveInDays(val: any): number | null {
  if (!val) return null;
  const s = norm(val);
  if (!s || s === 'not provided' || s === 'unknown' || s === 'flexible') return null;
  if (s === 'immediately' || s === 'now' || s === 'immediate') return 0;
  if (s.includes('60') || s.includes('2 months') || s.includes('60 days')) return 60;
  if (s.includes('45')) return 45;
  if (s.includes('30') || s.includes('1 month') || s.includes('month')) return 30;
  if (s.includes('15') || s.includes('2 weeks') || s.includes('15 days')) return 14;

  // Try parsing date
  const parsed = Date.parse(val);
  if (!Number.isNaN(parsed)) {
    const diffDays = Math.round((parsed - Date.now()) / (1000 * 60 * 60 * 24));
    return Math.max(0, diffDays);
  }
  return null;
}

/** Canonical habit token normalizer */
export function normalizeHabit(category: 'diet' | 'smoke' | 'sleep' | 'pets' | 'clean' | 'guests', val: any): string {
  const s = norm(val);
  if (!s || s === 'not provided' || s === 'none' || s === 'unknown') return '';

  if (category === 'smoke') {
    if (s.includes('non') || s === 'never' || s === 'no') return 'non_smoker';
    if (s.includes('outside')) return 'outside_only';
    if (s.includes('smoker') || s === 'yes' || s === 'regular') return 'smoker';
  }

  if (category === 'diet') {
    if (s.includes('non') || s.includes('meat')) return 'non_veg';
    if (s.includes('egg')) return 'eggetarian';
    if (s.includes('veg')) return 'vegetarian';
    if (s.includes('flex') || s.includes('any')) return 'flexible';
  }

  if (category === 'sleep') {
    if (s.includes('early') || s.includes('before 10')) return 'early_riser';
    if (s.includes('night') || s.includes('owl') || s.includes('after 12')) return 'night_owl';
    if (s.includes('flex')) return 'flexible';
  }

  if (category === 'pets') {
    if (s.includes('no') || s.includes('allergic')) return 'no_pets';
    if (s.includes('friendly')) return 'pet_friendly';
    if (s.includes('has') || s.includes('yes')) return 'has_pets';
  }

  return s;
}

/** Extract quiz answers map from entity */
export function getQuizAnswers(entity: any): Record<string, any> {
  if (!entity) return {};
  return entity.quizAnswers || entity.answers || entity.lifestyle || entity.houseRules || {};
}

/**
 * Computes unified match between a viewer (seeker or host) and candidate (listing, roommate, applicant).
 */
export function computeMatch(viewer: any, candidate: any): MatchResult {
  if (!viewer || !candidate) {
    return {
      score: null,
      level: 'unknown',
      hasHardConflict: false,
      factors: [],
      chips: [],
    };
  }

  const factors: MatchFactor[] = [];
  const chips: string[] = [];

  const isCandidateListing = Boolean(candidate.rent || candidate.monthlyRent || candidate.partnerShare || candidate.price);
  const isViewerListing = Boolean(viewer.rent || viewer.monthlyRent || viewer.partnerShare || viewer.price);

  // ==========================================
  // Factor 1: Budget Overlap (25%)
  // ==========================================
  const vBudget = parseBudgetRange(viewer);
  const cBudget = parseBudgetRange(candidate);

  if (vBudget.max > 0 && cBudget.max > 0) {
    if (isCandidateListing && !isViewerListing) {
      // Seeker viewing listing
      const rent = cBudget.max;
      const budget = vBudget.max;
      if (budget >= rent) {
        factors.push({
          key: 'budget',
          status: 'match',
          label: 'Budget',
          detail: `Fits budget (₹${budget.toLocaleString('en-IN')} vs rent ₹${rent.toLocaleString('en-IN')})`,
          score: 1.0,
          weight: 25,
        });
        chips.push('Fits budget');
      } else if (budget >= rent * 0.85) {
        factors.push({
          key: 'budget',
          status: 'partial',
          label: 'Budget',
          detail: `Within 15% of rent (₹${budget.toLocaleString('en-IN')} vs rent ₹${rent.toLocaleString('en-IN')})`,
          score: 0.6,
          weight: 25,
        });
      } else {
        factors.push({
          key: 'budget',
          status: 'mismatch',
          label: 'Budget',
          detail: `Budget below rent (₹${budget.toLocaleString('en-IN')} vs rent ₹${rent.toLocaleString('en-IN')})`,
          score: 0.0,
          weight: 25,
        });
      }
    } else if (isViewerListing && !isCandidateListing) {
      // Host / Listing viewing Seeker / Applicant
      const rent = vBudget.max;
      const budget = cBudget.max;
      if (budget >= rent) {
        factors.push({
          key: 'budget',
          status: 'match',
          label: 'Budget',
          detail: `Fits rent (₹${budget.toLocaleString('en-IN')} budget vs ₹${rent.toLocaleString('en-IN')} rent)`,
          score: 1.0,
          weight: 25,
        });
        chips.push('Fits budget');
      } else if (budget >= rent * 0.85) {
        factors.push({
          key: 'budget',
          status: 'partial',
          label: 'Budget',
          detail: `Within 15% of rent (₹${budget.toLocaleString('en-IN')} budget vs ₹${rent.toLocaleString('en-IN')} rent)`,
          score: 0.6,
          weight: 25,
        });
      } else {
        factors.push({
          key: 'budget',
          status: 'mismatch',
          label: 'Budget',
          detail: `Budget below rent (₹${budget.toLocaleString('en-IN')} budget vs ₹${rent.toLocaleString('en-IN')} rent)`,
          score: 0.0,
          weight: 25,
        });
      }
    } else {
      // Both are people with ranges
      const vMin = vBudget.min || vBudget.max * 0.7;
      const vMax = vBudget.max;
      const cMin = cBudget.min || cBudget.max * 0.7;
      const cMax = cBudget.max;

      const overlapMin = Math.max(vMin, cMin);
      const overlapMax = Math.min(vMax, cMax);

      if (overlapMin <= overlapMax) {
        factors.push({
          key: 'budget',
          status: 'match',
          label: 'Budget',
          detail: `Budgets overlap (₹${Math.round(overlapMin).toLocaleString('en-IN')} – ₹${Math.round(overlapMax).toLocaleString('en-IN')})`,
          score: 1.0,
          weight: 25,
        });
        chips.push('Fits budget');
      } else {
        const gap = overlapMin - overlapMax;
        const refMax = Math.max(vMax, cMax);
        if (gap <= refMax * 0.15) {
          factors.push({
            key: 'budget',
            status: 'partial',
            label: 'Budget',
            detail: `Budgets within 15% of each other`,
            score: 0.6,
            weight: 25,
          });
        } else {
          factors.push({
            key: 'budget',
            status: 'mismatch',
            label: 'Budget',
            detail: `Budget gap > 15% (₹${vMax.toLocaleString('en-IN')} vs ₹${cMax.toLocaleString('en-IN')})`,
            score: 0.0,
            weight: 25,
          });
        }
      }
    }
  } else {
    factors.push({
      key: 'budget',
      status: 'unknown',
      label: 'Budget',
      detail: 'Budget not specified',
      score: -1,
      weight: 25,
    });
  }

  // ==========================================
  // Factor 2: City / Locality (20%)
  // ==========================================
  let vCity = norm(viewer.city || (viewer.housingPreferences && viewer.housingPreferences.preferredCities?.[0]));
  let cCity = norm(candidate.city || candidate.locCity || (candidate.f && candidate.f.city) || (candidate.housingPreferences && candidate.housingPreferences.preferredCities?.[0]));

  const vLocs: string[] = (
    viewer.localities ||
    (viewer.housingPreferences && viewer.housingPreferences.preferredLocalities) ||
    [viewer.locality]
  ).map(norm).filter(Boolean);

  const cLocs: string[] = (
    candidate.localities ||
    (candidate.housingPreferences && candidate.housingPreferences.preferredLocalities) ||
    [candidate.locality || candidate.loc]
  ).map(norm).filter(Boolean);

  // Blank city fallback: if one side has a blank city, fall back to the other entity's city or listing city
  if (!vCity && cCity) vCity = cCity;
  if (!cCity && vCity) cCity = vCity;

  if (vCity && cCity) {
    if (vCity !== cCity) {
      factors.push({
        key: 'location',
        status: 'mismatch',
        label: 'Location',
        detail: `Different cities (${viewer.city || vCity} vs ${candidate.city || cCity})`,
        score: 0.0,
        weight: 20,
      });
    } else {
      // Same city - check localities
      const hasLocOverlap = vLocs.some(vl => cLocs.some(cl => vl.includes(cl) || cl.includes(vl)));
      if (hasLocOverlap) {
        const matchedLoc = vLocs.find(vl => cLocs.some(cl => vl.includes(cl) || cl.includes(vl))) || '';
        factors.push({
          key: 'location',
          status: 'match',
          label: 'Location',
          detail: `Same locality (${matchedLoc})`,
          score: 1.0,
          weight: 20,
        });
        chips.push('Same locality');
      } else if (vLocs.length && cLocs.length) {
        factors.push({
          key: 'location',
          status: 'partial',
          label: 'Location',
          detail: `Same city (${vCity}), different localities`,
          score: 0.6,
          weight: 20,
        });
      } else {
        factors.push({
          key: 'location',
          status: 'match',
          label: 'Location',
          detail: `Same city (${vCity})`,
          score: 0.85,
          weight: 20,
        });
      }
    }
  } else {
    factors.push({
      key: 'location',
      status: 'unknown',
      label: 'Location',
      detail: 'Location not fully specified',
      score: -1,
      weight: 20,
    });
  }

  // ==========================================
  // Factor 3: Move-in Date Proximity (15%)
  // ==========================================
  const vMove = parseMoveInDays(viewer.moveInDate || (viewer.housingPreferences && viewer.housingPreferences.moveInDate));
  const cMove = parseMoveInDays(candidate.moveInDate || candidate.availableFrom || candidate.available || (candidate.housingPreferences && candidate.housingPreferences.moveInDate));

  if (vMove !== null && cMove !== null) {
    const diff = Math.abs(vMove - cMove);
    if (diff <= 15) {
      factors.push({
        key: 'timeline',
        status: 'match',
        label: 'Move-in',
        detail: diff === 0 ? 'Move-in timelines align immediately' : `Move-in within ${diff} days of each other`,
        score: 1.0,
        weight: 15,
      });
    } else if (diff <= 45) {
      factors.push({
        key: 'timeline',
        status: 'partial',
        label: 'Move-in',
        detail: `Move-in dates ~${Math.round(diff / 7)} weeks apart`,
        score: 0.6,
        weight: 15,
      });
    } else {
      factors.push({
        key: 'timeline',
        status: 'mismatch',
        label: 'Move-in',
        detail: `Move-in dates > 6 weeks apart (${diff} days)`,
        score: 0.0,
        weight: 15,
      });
    }
  } else {
    factors.push({
      key: 'timeline',
      status: 'unknown',
      label: 'Move-in',
      detail: 'Move-in timeline not specified',
      score: -1,
      weight: 15,
    });
  }

  // ==========================================
  // Factor 4: Gender Preference (Two-Way) (15%)
  // ==========================================
  const vGender = norm(viewer.gender);
  const vPref = norm(
    viewer.roommateGenderPreference ||
    viewer.preferredGender ||
    viewer.genderPreference ||
    (viewer.housingPreferences && viewer.housingPreferences.preferredGender)
  );

  const cGender = norm(candidate.gender);
  const cPref = norm(
    candidate.roommateGenderPreference ||
    candidate.preferredGender ||
    candidate.genderPreference ||
    (candidate.housingPreferences && candidate.housingPreferences.preferredGender) ||
    (isCandidateListing ? candidate.gender : '')
  );

  let hasHardConflict = false;

  const hasVGenderInfo = Boolean(vGender || (vPref && vPref !== 'any'));
  const hasCGenderInfo = Boolean(cGender || (cPref && cPref !== 'any'));

  if (hasVGenderInfo && hasCGenderInfo) {
    // Two-way check: Viewer accepts Candidate AND Candidate accepts Viewer
    const vRejectsC = !genderMatches(vPref, cGender);
    const cRejectsV = !genderMatches(cPref, vGender);

    if (vRejectsC || cRejectsV) {
      hasHardConflict = true;
      factors.push({
        key: 'gender',
        status: 'mismatch',
        label: 'Gender',
        detail: 'Gender requirement conflict (score capped at 30%)',
        score: 0.0,
        weight: 15,
      });
    } else {
      factors.push({
        key: 'gender',
        status: 'match',
        label: 'Gender',
        detail: 'Gender preferences align',
        score: 1.0,
        weight: 15,
      });
    }
  } else {
    factors.push({
      key: 'gender',
      status: 'unknown',
      label: 'Gender',
      detail: 'Gender preference open / not specified',
      score: -1,
      weight: 15,
    });
  }

  // ==========================================
  // Factor 5: Lifestyle (25%)
  // (smoking, pets, diet, sleep schedule, occupation)
  // Only counted when BOTH sides have data
  // ==========================================
  const vQuiz = getQuizAnswers(viewer);
  const cQuiz = getQuizAnswers(candidate);

  const lifestyleItems: { key: string; score: number; text: string; chip?: string }[] = [];

  // 1. Smoking
  const vSmoke = normalizeHabit('smoke', vQuiz.smoke || vQuiz.smoking || viewer.smoke || viewer.smoking);
  const cSmoke = normalizeHabit('smoke', cQuiz.smoke || cQuiz.smoking || candidate.smoke || candidate.smoking);
  if (vSmoke && cSmoke) {
    if (vSmoke === cSmoke) {
      lifestyleItems.push({ key: 'smoke', score: 1.0, text: 'Smoking policy matches', chip: vSmoke === 'non_smoker' ? 'Non-smoker' : undefined });
    } else if (vSmoke === 'outside_only' || cSmoke === 'outside_only') {
      lifestyleItems.push({ key: 'smoke', score: 0.5, text: 'Smoking permitted outside only' });
    } else {
      lifestyleItems.push({ key: 'smoke', score: 0.0, text: 'Smoking habits differ' });
    }
  }

  // 2. Diet
  const vDiet = normalizeHabit('diet', vQuiz.diet || vQuiz.food_pref || viewer.diet);
  const cDiet = normalizeHabit('diet', cQuiz.diet || cQuiz.food_pref || candidate.diet);
  if (vDiet && cDiet) {
    if (vDiet === cDiet || vDiet === 'flexible' || cDiet === 'flexible') {
      lifestyleItems.push({ key: 'diet', score: 1.0, text: 'Dietary preferences align', chip: vDiet === 'vegetarian' && cDiet === 'vegetarian' ? 'Vegetarian' : undefined });
    } else {
      lifestyleItems.push({ key: 'diet', score: 0.2, text: 'Dietary preferences differ' });
    }
  }

  // 3. Pets
  const vPets = normalizeHabit('pets', vQuiz.pets || viewer.pets);
  const cPets = normalizeHabit('pets', cQuiz.pets || candidate.pets);
  if (vPets && cPets) {
    if (vPets === cPets || (vPets === 'pet_friendly' && cPets === 'has_pets') || (vPets === 'has_pets' && cPets === 'pet_friendly')) {
      lifestyleItems.push({ key: 'pets', score: 1.0, text: 'Pet policy matches' });
    } else if (vPets === 'no_pets' && cPets === 'has_pets') {
      lifestyleItems.push({ key: 'pets', score: 0.0, text: 'Pet conflict (no pets vs has pets)' });
    } else {
      lifestyleItems.push({ key: 'pets', score: 0.5, text: 'Pet policy acceptable' });
    }
  }

  // 4. Sleep Schedule
  const vSleep = normalizeHabit('sleep', vQuiz.sleep || vQuiz.sleep_time || viewer.sleep);
  const cSleep = normalizeHabit('sleep', cQuiz.sleep || cQuiz.sleep_time || candidate.sleep);
  if (vSleep && cSleep) {
    if (vSleep === cSleep || vSleep === 'flexible' || cSleep === 'flexible') {
      lifestyleItems.push({ key: 'sleep', score: 1.0, text: 'Sleep schedule aligns' });
    } else {
      lifestyleItems.push({ key: 'sleep', score: 0.3, text: 'Sleep schedule differs (early vs night owl)' });
    }
  }

  // 5. Cleanliness
  const vClean = normalizeHabit('clean', vQuiz.clean || vQuiz.cleanliness || viewer.clean);
  const cClean = normalizeHabit('clean', cQuiz.clean || cQuiz.cleanliness || candidate.clean);
  if (vClean && cClean) {
    if (vClean === cClean) {
      lifestyleItems.push({ key: 'clean', score: 1.0, text: 'Cleanliness standards match' });
    } else {
      lifestyleItems.push({ key: 'clean', score: 0.5, text: 'Slight difference in cleanliness routine' });
    }
  }

  if (lifestyleItems.length > 0) {
    const avgLifeScore = lifestyleItems.reduce((acc, it) => acc + it.score, 0) / lifestyleItems.length;
    const lifeStatus: MatchStatus = avgLifeScore >= 0.8 ? 'match' : avgLifeScore >= 0.4 ? 'partial' : 'mismatch';
    factors.push({
      key: 'lifestyle',
      status: lifeStatus,
      label: 'Lifestyle',
      detail: lifestyleItems.map(it => it.text).join(' · '),
      score: avgLifeScore,
      weight: 25,
    });
    // Add chips
    lifestyleItems.forEach(it => {
      if (it.chip && !chips.includes(it.chip)) chips.push(it.chip);
    });
  } else {
    factors.push({
      key: 'lifestyle',
      status: 'unknown',
      label: 'Lifestyle',
      detail: 'Habits not compared (missing on one or both sides)',
      score: -1,
      weight: 25,
    });
  }

  // ==========================================
  // Overall Weighted Score Aggregation
  // ==========================================
  const knownFactors = factors.filter(f => f.status !== 'unknown' && f.score >= 0);

  // If fewer than 2 factors are known, show no % (null). Never show fake or default %.
  if (knownFactors.length < 2) {
    return {
      score: null,
      level: 'unknown',
      hasHardConflict,
      factors,
      chips: chips.slice(0, 3),
    };
  }

  const totalKnownWeight = knownFactors.reduce((acc, f) => acc + f.weight, 0);
  const rawWeightedScore = knownFactors.reduce((acc, f) => acc + (f.score * f.weight), 0) / totalKnownWeight;
  let finalScore = Math.round(rawWeightedScore * 100);

  // Hard conflict penalty: caps score at 30
  if (hasHardConflict) {
    finalScore = Math.min(30, finalScore);
  }

  finalScore = Math.max(0, Math.min(100, finalScore));

  let level: MatchLevel = 'low';
  if (finalScore >= 75) level = 'high';
  else if (finalScore >= 50) level = 'mid';

  // Add verified ID chip if candidate is verified
  if (candidate.isVerified || candidate.verificationLevel >= 2 || candidate[6] === 1) {
    if (!chips.includes('ID verified')) chips.push('ID verified');
  }

  return {
    score: finalScore,
    level,
    hasHardConflict,
    factors,
    chips: chips.slice(0, 3),
  };
}

/** Render HTML for match breakdown bottom sheet / popover */
export function renderMatchBreakdownHtml(result: MatchResult, candidateName = 'Candidate'): string {
  if (!result || result.score === null) {
    return `
      <div class="nm-mb-sheet">
        <div class="nm-mb-header">
          <h3>Compatibility Breakdown</h3>
          <p class="nm-mb-sub">Not enough shared data between you and ${candidateName} to calculate a verified match percentage.</p>
        </div>
        <div class="nm-mb-notice">Complete your matching preferences to enable accurate compatibility scores.</div>
      </div>
    `;
  }

  const levelClass = result.level === 'high' ? 'match-high' : result.level === 'mid' ? 'match-mid' : 'match-low';

  const rowsHtml = result.factors.map(f => {
    const icon = f.status === 'match' ? '✓' : f.status === 'partial' ? '〜' : f.status === 'mismatch' ? '✕' : '?';
    const statusClass = `status-${f.status}`;
    return `
      <div class="nm-mb-row ${statusClass}">
        <div class="nm-mb-icon">${icon}</div>
        <div class="nm-mb-content">
          <div class="nm-mb-factor-title"><b>${f.label}</b></div>
          <div class="nm-mb-detail">${f.detail}</div>
        </div>
      </div>
    `;
  }).join('');

  return `
    <div class="nm-mb-sheet">
      <div class="nm-mb-header">
        <div class="nm-mb-badge">Compatibility Breakdown</div>
        <div class="nm-mb-score-ring ${levelClass}">
          <span class="nm-mb-score">${result.score}%</span>
          <span class="nm-mb-score-lbl">Match</span>
        </div>
        <div>
          <h3>Match with ${candidateName}</h3>
          <p class="nm-mb-sub">${result.hasHardConflict ? '⚠️ Gender preference conflict detected' : result.level === 'high' ? 'Great potential fit based on verified preferences' : 'Moderate fit across verified criteria'}</p>
        </div>
      </div>
      <div class="nm-mb-factors-list">
        ${rowsHtml}
      </div>
    </div>
  `;
}
