const { RDAs, LGAs } = require("../config/serviceAreas");

const normalizeKey = (value) => {
  if (typeof value !== "string") return "";

  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
};

exports.normalizeServiceArea = (type, input) => {
  if (typeof input !== "string" || !input.trim()) {
    return null;
  }

  const region = typeof type === "string" ? type.trim().toUpperCase() : "";

  const serviceAreas = {
    RDA: RDAs,
    LGA: LGAs,
  };

  const areas = serviceAreas[region];

  if (!areas) return null;

  const inputKey = normalizeKey(input);

  const matchedArea = Object.entries(areas).find(
    ([key, value]) =>
      normalizeKey(key) === inputKey || normalizeKey(value) === inputKey,
  );

  if (!matchedArea) return null;

  return {
    region,
    value: matchedArea[1],
  };
};
