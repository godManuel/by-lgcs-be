const buildServantMatch = (period = "all") => {
  return {
    ...require("./dashboard").buildDateMatch(period),
  };
};

/**
 * Aggregate servants by service region and service area.
 */
const buildLocationAggregation = ({ period = "all", region } = {}) => {
  const match = buildServantMatch(period);

  if (region) {
    match.serviceRegion = region;
  }

  return [
    {
      $match: match,
    },
    {
      $group: {
        _id: {
          region: "$serviceRegion",
          area: "$serviceArea",
        },
        count: {
          $sum: 1,
        },
      },
    },
    {
      $sort: {
        count: -1,
      },
    },
  ];
};

/**
 * Calculate retirement date using the earlier of the
 * retirement-by-age and retirement-by-service dates.
 */
const retirementDateExpression = {
  $min: [
    {
      $ifNull: ["$retireByAge", null],
    },
    {
      $ifNull: ["$retireByService", null],
    },
  ],
};

module.exports = {
  buildServantMatch,
  buildLocationAggregation,
  retirementDateExpression,
};
