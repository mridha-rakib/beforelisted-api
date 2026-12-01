import type { IPreMarketRequest } from "./pre-market.model.js";

/** Pure request presentation/query rules; no database or delivery side effects. */
export class RequestChangeFormatter {
  public buildChangedFieldsSummary(
    request: IPreMarketRequest,
    payload: Record<string, unknown>,
  ): { summary: string[]; newValues: string[] } {
    const fieldLabels: Record<string, string> = {
      movingDateRange: "Move Date",
      priceRange: "Budget",
      locations: "Location",
      bedrooms: "Bedrooms",
      bathrooms: "Bathrooms",
      unitFeatures: "Unit features",
      buildingFeatures: "Building features",
      petPolicy: "Pet policy",
      guarantorRequired: "Guarantor requirement",
      preferences: "Preferences By Order",
      description: "Description",
      shareConsent: "Share Your Search",
      scope: "Market Scope",
      visibility: "Visibility",
    };

    const summary: string[] = [];
    const newValues: string[] = [];

    Object.keys(payload).forEach((key) => {
      const originalValue = (request as unknown as Record<string, unknown>)[
        key
      ];
      const nextValue = payload[key];
      if (!this.areValuesEqual(originalValue, nextValue)) {
        summary.push(fieldLabels[key] || this.humanizeFieldName(key));
        newValues.push(this.formatChangedFieldValue(key, nextValue));
      }
    });

    if (summary.length === 0) {
      return {
        summary: [],
        newValues: [],
      };
    }

    return { summary, newValues };
  }

  public formatChangedFieldValue(key: string, value: unknown): string {
    if (value === null || value === undefined) {
      return "Not specified";
    }

    if (key === "shareConsent") {
      return value === true
        ? "Yes — consent given to share with other NY real estate agents"
        : "No";
    }

    if (key === "scope") {
      if (value === "All Market") {
        return "All Market — full publicly advertised rentals + BeforeListed";
      }
      if (value === "Upcoming") {
        return "BeforeListed only — upcoming rentals not publicly advertised";
      }
      return this.formatSimpleValue(value);
    }

    if (key === "visibility") {
      if (value === "SHARED") {
        return "Shared with other agents";
      }
      if (value === "PRIVATE") {
        return "Private";
      }
      return this.formatSimpleValue(value);
    }

    if (key === "priceRange" && this.isRecord(value)) {
      const min = value.min;
      const max = value.max;
      if (typeof min === "number" && typeof max === "number") {
        return `$${min} - $${max}`;
      }
    }

    if (key === "movingDateRange" && this.isRecord(value)) {
      const earliest = value.earliest;
      const latest = value.latest;
      if (earliest && latest) {
        return `${this.formatDateValue(earliest)} - ${this.formatDateValue(latest)}`;
      }
    }

    if (key === "locations" && Array.isArray(value)) {
      const formattedLocations = value
        .map((location) => {
          if (!this.isRecord(location)) {
            return this.formatSimpleValue(location);
          }

          const borough
            = typeof location.borough === "string"
              ? location.borough
              : "Unknown borough";
          const neighborhoods = Array.isArray(location.neighborhoods)
            ? location.neighborhoods
                .map(neighborhood => this.formatSimpleValue(neighborhood))
                .filter(Boolean)
            : [];

          return neighborhoods.length > 0
            ? `${borough} (${neighborhoods.join(", ")})`
            : borough;
        })
        .filter(Boolean);

      return formattedLocations.length > 0
        ? formattedLocations.join("; ")
        : "Not specified";
    }

    if (key === "preferences" && Array.isArray(value)) {
      return this.formatSimpleValue(value.slice(0, 4));
    }

    return this.formatSimpleValue(value);
  }

  public formatSimpleValue(value: unknown): string {
    if (value === null || value === undefined) {
      return "Not specified";
    }

    if (value instanceof Date) {
      return this.formatDateValue(value);
    }

    if (typeof value === "string") {
      return value.trim() || "Not specified";
    }

    if (typeof value === "number") {
      return String(value);
    }

    if (typeof value === "boolean") {
      return value ? "Yes" : "No";
    }

    if (Array.isArray(value)) {
      const normalized = value
        .map(item => this.formatSimpleValue(item))
        .filter(item => item !== "Not specified");
      return normalized.length > 0 ? normalized.join(", ") : "Not specified";
    }

    if (this.isRecord(value)) {
      const entries = Object.entries(value)
        .map(([field, fieldValue]) => {
          const formattedValue = this.formatSimpleValue(fieldValue);
          if (formattedValue === "Not specified") {
            return "";
          }
          return `${this.humanizeFieldName(field)}: ${formattedValue}`;
        })
        .filter(Boolean);

      return entries.length > 0 ? entries.join(", ") : "Not specified";
    }

    return String(value);
  }

  public formatDateValue(value: unknown): string {
    if (value instanceof Date) {
      return value.toLocaleDateString("en-US");
    }

    if (typeof value === "string" || typeof value === "number") {
      const parsed = new Date(value);
      if (!Number.isNaN(parsed.getTime())) {
        return parsed.toLocaleDateString("en-US");
      }
      return String(value);
    }

    return this.formatSimpleValue(value);
  }

  public isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }

  public areValuesEqual(valueA: unknown, valueB: unknown): boolean {
    return (
      JSON.stringify(this.normalizeValue(valueA))
      === JSON.stringify(this.normalizeValue(valueB))
    );
  }

  public normalizeValue(value: unknown): unknown {
    if (value instanceof Date) {
      return value.toISOString();
    }

    if (Array.isArray(value)) {
      return value.map(item => this.normalizeValue(item));
    }

    if (value && typeof value === "object") {
      return Object.keys(value as Record<string, unknown>)
        .sort()
        .reduce<Record<string, unknown>>((accumulator, key) => {
          accumulator[key] = this.normalizeValue(
            (value as Record<string, unknown>)[key],
          );
          return accumulator;
        }, {});
    }

    return value;
  }

  public humanizeFieldName(field: string): string {
    return field
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .replace(/^./, match => match.toUpperCase());
  }
}
