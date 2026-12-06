import type { PaginationQuery } from "@/ts/pagination.types";

/** Pure request presentation/query rules; no database or delivery side effects. */
export class AgentRequestFilters {
  public parseCsvQueryValue(value: unknown): string[] {
    if (Array.isArray(value)) {
      return value.flatMap(item => this.parseCsvQueryValue(item));
    }

    if (typeof value !== "string") {
      return [];
    }

    return value
      .split(",")
      .map(item => item.trim())
      .filter(Boolean);
  }

  public parseFilterDate(value: unknown, endOfDay = false): Date | null {
    if (typeof value !== "string" || !value.trim()) {
      return null;
    }

    const date = new Date(
      `${value.trim()}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`,
    );

    return Number.isNaN(date.getTime()) ? null : date;
  }

  public buildAgentRequestFilter(query: PaginationQuery): Record<string, any> {
    const filters: Array<Record<string, any>> = [];
    const borough
      = typeof query.borough === "string" ? query.borough.trim() : "";
    const bedrooms = this.parseCsvQueryValue(query.bedrooms).filter(value =>
      ["Studio", "1BR", "2BR", "3BR", "4BR+"].includes(value),
    );
    const bathrooms = this.parseCsvQueryValue(query.bathrooms).filter(value =>
      ["1", "2", "3", "4+"].includes(value),
    );
    const rent = Number(query.rent);
    const movingDateEarliest = this.parseFilterDate(query.movingDateEarliest);
    const movingDateLatest = this.parseFilterDate(query.movingDateLatest, true);
    const unitFeatureKeys = new Set([
      "laundryInUnit",
      "privateOutdoorSpace",
      "dishwasher",
    ]);
    const buildingFeatureKeys = new Set([
      "doorman",
      "elevator",
      "laundryInBuilding",
    ]);
    const petPolicyKeys = new Set(["catsAllowed", "dogsAllowed"]);
    const guarantorKeys = new Set(["personalGuarantor", "thirdPartyGuarantor"]);
    const availableFeatureAliases: Record<string, string[]> = {
      lotsOfStorage: ["Lots of Storage"],
      lotsOfLight: ["Lots of Light"],
      gymInBuilding: ["Gym in Building"],
      largeApartment: ["Large Apartment"],
      openViews: ["Open Views"],
      newRenovation: ["New Renovation", "New Ranovation"],
      openKitchen: ["Open Kitchen"],
      highCeilings: ["High Ceilings"],
      ifWalkUpBelow3rdFloor: [
        "If Walk-Up: Below 3rd Floor",
        "If Walk-Up: Prefer Lower Floors",
      ],
      notGroundFloor: [
        "Not Ground Floor",
        "Avoid Ground Floor",
        "Avoid the Ground Floor",
      ],
    };

    if (borough) {
      filters.push({ "locations.borough": borough });
    }

    if (bedrooms.length > 0) {
      filters.push({ bedrooms: { $in: bedrooms } });
    }

    if (bathrooms.length > 0) {
      filters.push({ bathrooms: { $in: bathrooms } });
    }

    if (Number.isFinite(rent) && rent >= 0) {
      filters.push({ "priceRange.max": { $gte: rent } });
    }

    if (movingDateEarliest) {
      filters.push({ "movingDateRange.latest": { $gte: movingDateEarliest } });
    }

    if (movingDateLatest) {
      filters.push({ "movingDateRange.earliest": { $lte: movingDateLatest } });
    }

    this.parseCsvQueryValue(query.unitFeatures)
      .filter(key => unitFeatureKeys.has(key))
      .forEach(key => filters.push({ [`unitFeatures.${key}`]: true }));

    this.parseCsvQueryValue(query.buildingFeatures)
      .filter(key => buildingFeatureKeys.has(key))
      .forEach(key => filters.push({ [`buildingFeatures.${key}`]: true }));

    this.parseCsvQueryValue(query.petPolicy)
      .filter(key => petPolicyKeys.has(key))
      .forEach(key => filters.push({ [`petPolicy.${key}`]: true }));

    this.parseCsvQueryValue(query.guarantorRequired)
      .filter(key => guarantorKeys.has(key))
      .forEach(key => filters.push({ [`guarantorRequired.${key}`]: true }));

    this.parseCsvQueryValue(query.availableFeatures).forEach((key) => {
      const aliases = availableFeatureAliases[key];
      if (aliases?.length) {
        filters.push({ preferences: { $in: aliases } });
      }
    });

    return this.mergeFilters(filters);
  }

  public mergeFilters(
    filters: Array<Record<string, any>>,
  ): Record<string, any> {
    const active = filters.filter(
      filter => filter && Object.keys(filter).length > 0,
    );
    if (active.length === 0) {
      return {};
    }
    if (active.length === 1) {
      return active[0];
    }
    return { $and: active };
  }
}
