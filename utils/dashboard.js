const { RDAs, LGAs } = require("../config/serviceAreas");

const DATE_FILTERS = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
  "1y": 365,
};

const VALID_REGIONS = ["RDA", "LGA"];

const getDateRange = (period = "7d") => {
  const now = new Date();

  if (period === "all") {
    return null;
  }

  const days = DATE_FILTERS[period];

  if (!days) {
    throw new Error("Invalid date filter. Use 7d, 30d, 90d, 1y or all.");
  }

  const startDate = new Date(now);
  startDate.setDate(startDate.getDate() - days);

  return {
    $gte: startDate,
    $lte: now,
  };
};

const buildDateMatch = (period = "all", field = "createdAt") => {
  const range = getDateRange(period);

  return range ? { [field]: range } : {};
};

const getServiceAreaLabel = (region, serviceArea) => {
  const areas = region === "RDA" ? RDAs : LGAs;

  return areas?.[serviceArea] || serviceArea;
};

const validateRegion = (region) => {
  if (!VALID_REGIONS.includes(region)) {
    throw new Error("Invalid service region. Use RDA or LGA.");
  }

  return region;
};

/**
 * Calculate quartile boundaries.
 */
const getQuartile = (values, percentile) => {
  if (!values.length) return 0;

  const sorted = [...values].sort((a, b) => a - b);

  const index = (sorted.length - 1) * percentile;
  const lower = Math.floor(index);
  const upper = Math.ceil(index);

  if (lower === upper) return sorted[lower];

  return sorted[lower] + (sorted[upper] - sorted[lower]) * (index - lower);
};

/**
 * Classify service areas based on their relative record counts.
 *
 * These classifications are analytical categories, not stored
 * attributes of a civil servant.
 */
const classifyRegionalShare = (records) => {
  if (!records.length) return [];

  const counts = records.map((record) => record.count);

  const q1 = getQuartile(counts, 0.25);
  const q2 = getQuartile(counts, 0.5);
  const q3 = getQuartile(counts, 0.75);

  return records.map((record) => {
    let category;

    if (record.count >= q3) {
      category = "High";
    } else if (record.count >= q2) {
      category = "Medium";
    } else if (record.count >= q1) {
      category = "Average";
    } else {
      category = "Low";
    }

    return {
      ...record,
      category,
    };
  });
};

module.exports = {
  DATE_FILTERS,
  VALID_REGIONS,
  getDateRange,
  buildDateMatch,
  getServiceAreaLabel,
  validateRegion,
  classifyRegionalShare,
};
