import { describe, it, expect } from 'vitest';
import {
  computeMatch,
  parseBudgetRange,
  parseMoveInDays,
  normalizeHabit,
  renderMatchBreakdownHtml,
} from './matchEngine';

describe('NestMate Core Match Engine (computeMatch)', () => {
  it('returns null score and unknown level when fewer than 3 factors are known', () => {
    // Only 2 factors known: Budget and Location
    const viewer = { budgetMax: 15000, city: 'Chennai' };
    const candidate = { monthlyRent: 15000, city: 'Chennai' };
    const res = computeMatch(viewer, candidate);

    expect(res.score).toBeNull();
    expect(res.level).toBe('unknown');
    expect(res.factors.filter(f => f.status !== 'unknown').length).toBe(2);
    expect(res.missingFactors).toContain('Move-in');
    expect(res.missingFactors).toContain('Gender');
    expect(res.missingFactors).toContain('Lifestyle');
  });

  it('caps match at 95% when only 3 factors are known and matching (100% requires >= 4 factors)', () => {
    // 3 factors: Budget, Location, Move-in all match perfectly
    const viewer = {
      budgetMax: 15000,
      city: 'Chennai',
      localities: ['Anna Nagar'],
      moveInDate: 'Immediately',
    };
    const listing = {
      monthlyRent: 14000,
      city: 'Chennai',
      locality: 'Anna Nagar',
      availableFrom: 'Immediately',
    };
    const res = computeMatch(viewer, listing);

    expect(res.factors.filter(f => f.status !== 'unknown').length).toBe(3);
    expect(res.score).toBe(95); // Capped at 95% because < 4 factors
    expect(res.level).toBe('high');
  });

  it('allows 100% high match only when at least 4 factors are known and all align perfectly', () => {
    const viewer = {
      budgetMax: 15000,
      city: 'Chennai',
      localities: ['Anna Nagar'],
      moveInDate: 'Immediately',
      gender: 'Male',
      roommateGenderPreference: 'Any',
      quizAnswers: {
        smoke: 'Non-smoker',
        diet: 'Vegetarian',
        pets: 'No pets',
        clean: 'Very tidy',
        sleep: 'Early riser',
      },
    };

    const listing = {
      monthlyRent: 14000,
      city: 'Chennai',
      locality: 'Anna Nagar',
      availableFrom: 'Now',
      preferredGender: 'Any',
      houseRules: {
        smoke: 'Non-smoker',
        diet: 'Vegetarian',
        pets: 'No pets',
        clean: 'Very tidy',
        sleep: 'Early riser',
      },
    };

    const res = computeMatch(viewer, listing);

    expect(res.factors.filter(f => f.status !== 'unknown').length).toBeGreaterThanOrEqual(4);
    expect(res.score).toBe(100);
    expect(res.level).toBe('high');
    expect(res.hasHardConflict).toBe(false);
    expect(res.chips).toContain('Fits budget');
    expect(res.chips).toContain('Same locality');
    expect(res.chips).toContain('Non-smoker');
  });

  it('strictly caps the score at 30 when there is a hard two-way gender conflict', () => {
    const seekerFemale = {
      budgetMax: 20000,
      city: 'Bengaluru',
      localities: ['Indiranagar'],
      moveInDate: 'Immediately',
      gender: 'Female',
      roommateGenderPreference: 'Female', // Only female flatmates
      quizAnswers: { smoke: 'Non-smoker' },
    };

    const hostMale = {
      monthlyRent: 18000, // Budget fits
      city: 'Bengaluru', // City matches
      locality: 'Indiranagar', // Locality matches
      availableFrom: 'Immediately', // Move-in matches
      gender: 'Male', // But host is male
      preferredGender: 'Any',
      quizAnswers: { smoke: 'Non-smoker' },
    };

    const res = computeMatch(seekerFemale, hostMale);

    expect(res.hasHardConflict).toBe(true);
    expect(res.score).toBeLessThanOrEqual(30);
    expect(res.level).toBe('low');
    const genderFactor = res.factors.find(f => f.key === 'gender');
    expect(genderFactor?.status).toBe('mismatch');
  });

  it('evaluates budget overlap accurately: within 15% yields partial', () => {
    const viewer = {
      budgetMax: 10000,
      city: 'Chennai',
    };
    const listing = {
      monthlyRent: 11200, // 12% above budget (within 15%)
      city: 'Chennai',
    };

    const res = computeMatch(viewer, listing);
    const budgetFactor = res.factors.find(f => f.key === 'budget');
    expect(budgetFactor?.status).toBe('partial');
    expect(budgetFactor?.score).toBe(0.6);
  });

  it('evaluates budget mismatch when rent exceeds budget by > 15%', () => {
    const viewer = {
      budgetMax: 10000,
      city: 'Chennai',
    };
    const listing = {
      monthlyRent: 15000, // 50% above budget
      city: 'Chennai',
    };

    const res = computeMatch(viewer, listing);
    const budgetFactor = res.factors.find(f => f.key === 'budget');
    expect(budgetFactor?.status).toBe('mismatch');
    expect(budgetFactor?.score).toBe(0.0);
  });

  it('excludes unknown factors from weights instead of penalizing as a mismatch', () => {
    // 3 factors are known (Budget, Location, Timeline); gender and habits missing on candidate
    const viewer = {
      budgetMax: 15000,
      city: 'Chennai',
      localities: ['Anna Nagar'],
      moveInDate: 'Immediately',
      gender: 'Male',
      quizAnswers: { smoke: 'Non-smoker' },
    };

    const bareListing = {
      monthlyRent: 14000,
      city: 'Chennai',
      locality: 'Anna Nagar',
      availableFrom: 'Immediately',
    };

    const res = computeMatch(viewer, bareListing);

    // Known factors (Budget + Location + Timeline) match perfectly
    // Total weight = 25 + 20 + 15 = 60. Score is 95% (capped for 3 factors, not penalized by unknown lifestyle/gender)
    expect(res.score).toBe(95);
    expect(res.level).toBe('high');
    expect(res.factors.find(f => f.key === 'timeline')?.status).toBe('match');
    expect(res.factors.find(f => f.key === 'gender')?.status).toBe('unknown');
    expect(res.factors.find(f => f.key === 'lifestyle')?.status).toBe('unknown');
  });

  it('evaluates roommate seeker-to-seeker budget ranges overlap', () => {
    const seeker1 = {
      budgetMin: 8000,
      budgetMax: 12000,
      city: 'Pune',
    };
    const seeker2 = {
      budgetMin: 10000,
      budgetMax: 14000,
      city: 'Pune',
    };

    const res = computeMatch(seeker1, seeker2);
    const budgetFactor = res.factors.find(f => f.key === 'budget');
    expect(budgetFactor?.status).toBe('match');
    expect(budgetFactor?.score).toBe(1.0);
  });

  it('evaluates move-in date proximity correctly', () => {
    expect(parseMoveInDays('Immediately')).toBe(0);
    expect(parseMoveInDays('Within 15 days')).toBe(15);
    expect(parseMoveInDays('Within a month')).toBe(30);

    const v1 = { moveInDate: 'Immediately', city: 'Chennai', budgetMax: 10000 };
    const c1 = { moveInDate: 'Within 15 days', city: 'Chennai', monthlyRent: 10000 };
    const res = computeMatch(v1, c1);
    expect(res.factors.find(f => f.key === 'timeline')?.status).toBe('match');

    const c2 = { moveInDate: 'Within 2 months', city: 'Chennai', monthlyRent: 10000 };
    const res2 = computeMatch(v1, c2);
    expect(res2.factors.find(f => f.key === 'timeline')?.status).toBe('mismatch');
  });

  it('normalizes lifestyle habit variations cleanly', () => {
    expect(normalizeHabit('smoke', 'Non-smoker')).toBe('non_smoker');
    expect(normalizeHabit('smoke', 'never')).toBe('non_smoker');
    expect(normalizeHabit('smoke', 'no')).toBe('non_smoker');
    expect(normalizeHabit('diet', 'Vegetarian')).toBe('vegetarian');
    expect(normalizeHabit('diet', 'veg')).toBe('vegetarian');
    expect(normalizeHabit('sleep', 'Night owl')).toBe('night_owl');
    expect(normalizeHabit('sleep', 'after_12')).toBe('night_owl');
  });

  it('evaluates host/listing viewing applicant correctly', () => {
    const listing = {
      rent: 14000,
      city: 'Chennai',
      locality: 'Anna Nagar',
      availableFrom: 'Immediately',
      preferredGender: 'Any',
      houseRules: { smoke: 'Non-smoker' },
    };
    const applicant = {
      budget: 15000,
      city: 'Chennai',
      localities: ['Anna Nagar'],
      moveInDate: 'Immediately',
      gender: 'Male',
      quizAnswers: { smoke: 'Non-smoker' },
    };

    const res = computeMatch(listing, applicant);
    expect(res.score).toBe(100);
    expect(res.level).toBe('high');
    expect(res.chips).toContain('Fits budget');
    expect(res.chips).toContain('Same locality');
  });

  it('evaluates budget edge at exactly 15% gap correctly', () => {
    // Seeker viewing listing: rent 10000, budget 8500 (exactly 15% below rent)
    const seeker = { budgetMax: 8500, city: 'Chennai' };
    const listing = { monthlyRent: 10000, city: 'Chennai' };
    const res = computeMatch(seeker, listing);
    const bFactor = res.factors.find(f => f.key === 'budget');
    expect(bFactor?.status).toBe('partial');
    expect(bFactor?.score).toBe(0.6);

    // 1 rupee below 15% threshold -> mismatch
    const seekerBelow = { budgetMax: 8499, city: 'Chennai' };
    const resBelow = computeMatch(seekerBelow, listing);
    const bFactorBelow = resBelow.factors.find(f => f.key === 'budget');
    expect(bFactorBelow?.status).toBe('mismatch');
    expect(bFactorBelow?.score).toBe(0.0);
  });

  it('evaluates move-in timeline at exactly 15 days and 45 days boundaries', () => {
    // Exactly 15 days -> match (1.0)
    const now = Date.now();
    const d15 = new Date(now + 15 * 24 * 60 * 60 * 1000).toISOString();
    const d45 = new Date(now + 45 * 24 * 60 * 60 * 1000).toISOString();
    const d46 = new Date(now + 46 * 24 * 60 * 60 * 1000).toISOString();

    const viewer = { moveInDate: 'Immediately', city: 'Chennai', budgetMax: 10000 };
    
    const cand15 = { moveInDate: d15, city: 'Chennai', monthlyRent: 10000 };
    const res15 = computeMatch(viewer, cand15);
    expect(res15.factors.find(f => f.key === 'timeline')?.status).toBe('match');
    expect(res15.factors.find(f => f.key === 'timeline')?.score).toBe(1.0);

    const cand45 = { moveInDate: d45, city: 'Chennai', monthlyRent: 10000 };
    const res45 = computeMatch(viewer, cand45);
    expect(res45.factors.find(f => f.key === 'timeline')?.status).toBe('partial');
    expect(res45.factors.find(f => f.key === 'timeline')?.score).toBe(0.6);

    const cand46 = { moveInDate: d46, city: 'Chennai', monthlyRent: 10000 };
    const res46 = computeMatch(viewer, cand46);
    expect(res46.factors.find(f => f.key === 'timeline')?.status).toBe('mismatch');
    expect(res46.factors.find(f => f.key === 'timeline')?.score).toBe(0.0);
  });

  it('handles blank city fallback cleanly from counterpart listing or profile', () => {
    const viewerWithoutCity = {
      budgetMax: 14000,
      localities: ['Anna Nagar'],
      moveInDate: 'Immediately',
    };
    const listingWithCity = {
      monthlyRent: 14000,
      city: 'Chennai',
      locality: 'Anna Nagar',
      availableFrom: 'Now',
    };

    const res = computeMatch(viewerWithoutCity, listingWithCity);
    const locFactor = res.factors.find(f => f.key === 'location');
    expect(locFactor?.status).toBe('match');
    expect(locFactor?.score).toBe(1.0);
    expect(res.chips).toContain('Same locality');
    expect(res.score).toBe(95);
  });

  it('evaluates host-viewing-applicant: returns null score if only rent and ID verified are known (<3 factors)', () => {
    const listing = { monthlyRent: 14000 };
    const applicant = { isVerified: true, verificationLevel: 2 };
    const res = computeMatch(listing, applicant);

    expect(res.score).toBeNull();
    expect(res.level).toBe('unknown');
    expect(res.factors.filter(f => f.status !== 'unknown').length).toBeLessThan(3);
    expect(res.chips).toContain('ID verified');
  });

  it('evaluates host-viewing-applicant: returns verified match when >=3 factors are known', () => {
    const listing = {
      monthlyRent: 14000,
      city: 'Chennai',
      locality: 'Anna Nagar',
      preferredGender: 'Male',
      houseRules: { smoke: 'Non-smoker' },
    };
    const applicant = {
      budgetMax: 15000,
      city: 'Chennai',
      locality: 'Anna Nagar',
      gender: 'Male',
      quizAnswers: { smoke: 'Non-smoker' },
      isVerified: true,
    };
    const res = computeMatch(listing, applicant);

    expect(res.factors.filter(f => f.status !== 'unknown').length).toBeGreaterThanOrEqual(4);
    expect(res.score).toBe(100);
    expect(res.level).toBe('high');
    expect(res.chips).toContain('Fits budget');
    expect(res.chips).toContain('Same locality');
    expect(res.chips).toContain('Non-smoker');
    expect(res.chips).toContain('ID verified');
  });

  it('renders rich factor breakdown HTML with icons and detail text', () => {
    const viewer = { budgetMax: 12000, city: 'Chennai', localities: ['Adyar'] };
    const candidate = { monthlyRent: 12000, city: 'Chennai', locality: 'Adyar' };
    const match = computeMatch(viewer, candidate);

    const html = renderMatchBreakdownHtml(match, 'Sunny 2BHK');
    expect(html).toContain('Compatibility Breakdown');
    expect(html).toContain('Sunny 2BHK');
    expect(html).toContain('Budget');
    expect(html).toContain('Fits budget');
    expect(html).toContain('Location');
  });

  it('returns null for missing or unparseable move-in timelines and parses standard windows', () => {
    expect(parseMoveInDays(null)).toBeNull();
    expect(parseMoveInDays(undefined)).toBeNull();
    expect(parseMoveInDays('Not provided')).toBeNull();
    expect(parseMoveInDays('Flexible')).toBeNull();
    expect(parseMoveInDays('Someday next quarter maybe')).toBeNull();
    expect(parseMoveInDays('Within 7 days')).toBe(7);
    expect(parseMoveInDays('Next month')).toBe(30);
  });

  it('escapes unsafe HTML characters in match breakdown markup', () => {
    const match = computeMatch(
      { budgetMax: 15000, city: 'Chennai' },
      { monthlyRent: 15000, city: 'Chennai' },
    );
    const html = renderMatchBreakdownHtml(match, '<script>alert(1)</script><img onerror="x">');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img onerror');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });
});
