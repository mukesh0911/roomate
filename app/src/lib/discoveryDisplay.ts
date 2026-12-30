// compatibilityListingId can belong to the viewer. It is never a request target.
export function candidateListingId(row?: unknown[]) {
  const raw = row?.[17] as Record<string, unknown> | undefined;
  const id = row?.[13] || raw?.listingId || raw?.associatedListingId;
  return typeof id === 'string' ? id.trim() : '';
}

export function searchBudget(profile: any) {
  const hp = profile?.housingPreferences;
  const min = Number(hp?.budgetMin ?? profile?.budgetMin ?? 0);
  const max = Number(hp?.budgetMax ?? profile?.budgetMax ?? profile?.budget);
  if (!Number.isFinite(max) || max <= 0 || !Number.isFinite(min) || min < 0 || min > max) return null;
  return { min, max };
}

export function stayDetails(raw: Record<string, unknown>, food?: string) {
  const unique = (...fields: unknown[]) => [...new Set(fields.flat()
    .filter((v): v is string => typeof v === 'string' && !!v.trim()).map(v => v.trim()))];
  return {
    amenities: unique(food, raw.amenities, raw.facilities, raw.includedInRent),
    rules: unique(raw.houseRules, raw.rules),
  };
}

export function visibleAlerts(alerts: any[], roomId: string, messages: any[]) {
  const ids = new Set(messages.filter(m => m?.[5] && m[0] === 't').map(m => m[5]));
  return alerts.filter(n => !n.r && n.ty === 'msg' && n.roomId === roomId && ids.has(n.raw?.messageId));
}

// The combined category "PG / Coliving" does not identify the property subtype.
export function managedType(data: {flatType?: unknown; propertyType?: unknown; roomType?: unknown}) {
  for (const field of [data.flatType, data.propertyType, data.roomType]) {
    const value = String(field || '').trim();
    if (/^co[- ]?living$/i.test(value)) return 'Coliving';
    if (/^hostel$/i.test(value)) return 'Hostel';
    if (/^pg$/i.test(value)) return 'PG';
  }
  return '';
}

export function pgOccupancy(label: unknown) {
  const text = String(label || '').toLowerCase().trim();
  if (/^(single|private|solo|1)(\b|$)/.test(text)) return 'Single';
  if (/^(shared|twin|double|triple|quad|[2-9])\b/.test(text)) return 'Shared';
  return '';
}

export function pgHasMeals(declared: unknown, description: unknown) {
  if (typeof declared === 'boolean') return declared;
  const text = String(description || '').trim();
  if (/\b(no|not|without|optional|extra|self|excluded|paid|chargeable)\b/i.test(text)) return false;
  return /\b(food|meals?)\s+(?:is |are )?(included|provided|free)\b|\b(includes?|free|complimentary)\s+(food|meals?)\b/i.test(text);
}
