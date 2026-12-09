export type LocalizedText = { en?: string; my?: string };

export type TripPlanBlockRow = {
  part?: string;
  title?: LocalizedText;
  detail?: LocalizedText;
};

export type TripPlanDayRow = {
  day: number;
  title?: LocalizedText;
  blocks?: TripPlanBlockRow[];
  suggestedTourSlug?: string | null;
  suggestedHomestaySlug?: string | null;
};

export type TripPlanRow = {
  id?: string;
  source?: string;
  estimatedUsd?: number;
  createdAt?: string;
  summary?: LocalizedText;
  days?: TripPlanDayRow[];
  userId?: string | null;
  checkIn?: string | null;
  checkOut?: string | null;
  guests?: number | null;
  interests?: string[] | null;
  notes?: string | null;
  disclaimer?: LocalizedText;
};

export function planSummaryEn(plan: TripPlanRow): string {
  return plan.summary?.en ?? plan.id ?? "Trip plan";
}