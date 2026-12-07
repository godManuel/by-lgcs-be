const { RDAs, LGAs } = require("../config/serviceAreas");

exports.normalizeServiceArea = (type, input) => {
  if (typeof input !== "string" || !input.trim()) {
    return null;
  }

  const key = input.trim().toLowerCase();

  if (type === "RDA") {
    return RDAs[key] ? { value: RDAs[key] } : null;
  }

  if (type === "LGA") {
    return LGAs[key] ? { value: LGAs[key] } : null;
  }

  return null;
};
