const { normalizeServiceArea } = require("./normalizeServiceArea");

const getAssignedServiceAreas = (user) => {
  if (!user) return [];

  const assignments = [];

  // Normalize assigned LGA
  if (user.assignedLGA) {
    const normalized = normalizeServiceArea("LGA", user.assignedLGA);

    if (normalized?.value) {
      assignments.push({
        serviceRegion: "LGA",
        serviceArea: normalized.value,
      });
    }
  }

  // Normalize assigned RDAs
  if (Array.isArray(user.assignedRDAs)) {
    for (const rda of user.assignedRDAs) {
      const normalized = normalizeServiceArea("RDA", rda);

      if (normalized?.value) {
        assignments.push({
          serviceRegion: "RDA",
          serviceArea: normalized.value,
        });
      }
    }
  }

  return assignments;
};

/**
 * ==========================================
 * CHECK SERVICE AREA ACCESS
 * ==========================================
 */
const canAccessServiceArea = (user, serviceRegion, serviceArea) => {
  if (!user || !serviceRegion || !serviceArea) return false;

  const normalized = normalizeServiceArea(serviceRegion, serviceArea);

  if (!normalized?.value) return false;

  if (user.role === "superadmin") return true;

  // Commissioners can access every LGA, but not RDAs.
  if (user.role === "commissioner") {
    return serviceRegion === "LGA";
  }

  if (!["admin", "coordinator"].includes(user.role)) return false;

  const assignments = getAssignedServiceAreas(user);

  return assignments.some(
    (assignment) =>
      assignment.serviceRegion === serviceRegion &&
      assignment.serviceArea === normalized.value,
  );
};

/**
 * ==========================================
 * CHECK SERVANT ACCESS
 * ==========================================
 */
const canAccessServant = (user, servant) => {
  if (!user || !servant) {
    return false;
  }

  return canAccessServiceArea(user, servant.serviceRegion, servant.serviceArea);
};

/**
 * ==========================================
 * BUILD SERVANT ACCESS FILTER
 * ==========================================
 */
const getServantAccessFilter = (user) => {
  if (!user) {
    return { _id: { $exists: false } };
  }

  if (user.role === "superadmin") {
    return {};
  }

  // Commissioners can view all civil servants registered under LGAs.
  if (user.role === "commissioner") {
    return { serviceRegion: "LGA" };
  }

  if (!["admin", "coordinator"].includes(user.role)) {
    return { _id: { $exists: false } };
  }

  const assignments = getAssignedServiceAreas(user);

  if (!assignments.length) {
    return { _id: { $exists: false } };
  }

  return {
    $or: assignments.map((assignment) => ({
      serviceRegion: assignment.serviceRegion,
      serviceArea: assignment.serviceArea,
    })),
  };
};

/**
 * ==========================================
 * ADD SERVANT ACTIVITY
 * ==========================================
 */
const addServantActivity = (servant, userId, action, details = null) => {
  if (!servant || !userId || !action) {
    throw new Error("Servant, user ID and activity action are required.");
  }

  servant.lastUpdatedBy = userId;

  servant.activityLogs.push({
    action,
    performedBy: userId,
    performedAt: new Date(),
    details,
  });
};

module.exports = {
  getAssignedServiceAreas,
  canAccessServiceArea,
  canAccessServant,
  getServantAccessFilter,
  addServantActivity,
};
