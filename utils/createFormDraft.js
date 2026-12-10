const mongoose = require("mongoose");

const buildServantPayload = require("./buildServantPayload");

const Servant = require("../models/Servant");
const User = require("../models/User");
const Counter = require("../models/Counter");

const { canAccessServiceArea } = require("./servantHelpers");

const { normalizeServiceArea } = require("./normalizeServiceArea");

const escapeRegex = require("./escapeRegex");

exports.createDraft = async (req, res, next) => {
  const session = await mongoose.startSession();

  try {
    const userId = req.user._id;
    const payload = buildServantPayload(req.body);
    const { serviceRegion, serviceArea } = payload;

    if (
      !["RDA", "LGA"].includes(serviceRegion) ||
      typeof serviceArea !== "string" ||
      !serviceArea.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "A valid service region and service area are required.",
      });
    }

    // Normalize the service area using the existing helper.
    const normalized = normalizeServiceArea(serviceRegion, serviceArea);

    if (!normalized?.value) {
      return res.status(400).json({
        success: false,
        message: "The selected service area is invalid.",
      });
    }

    const normalizedServiceArea = normalized.value;

    const hasAccess = canAccessServiceArea(
      req.user,
      serviceRegion,
      normalizedServiceArea,
    );

    if (!hasAccess) {
      return res.status(403).json({
        success: false,
        message:
          "You are not authorized to register a servant in this service area.",
      });
    }

    const firstName = payload.firstName?.trim();
    const middleName = payload.middleName?.trim() || "";
    const lastName = payload.lastName?.trim();

    if (!firstName || !lastName) {
      return res.status(400).json({
        success: false,
        message: "First name and last name are required.",
      });
    }

    const existingServant = await Servant.findOne({
      firstName: {
        $regex: `^${escapeRegex(firstName)}$`,
        $options: "i",
      },
      middleName: {
        $regex: `^${escapeRegex(middleName)}$`,
        $options: "i",
      },
      lastName: {
        $regex: `^${escapeRegex(lastName)}$`,
        $options: "i",
      },
      serviceRegion,
      serviceArea: normalizedServiceArea,
    });

    if (existingServant) {
      const hasCertificates =
        Array.isArray(existingServant.certificates) &&
        existingServant.certificates.length > 0;

      return res.status(409).json({
        success: false,
        exists: true,
        message: hasCertificates
          ? "A record already exists for this civil servant, and documents have been uploaded. The existing record is available below."
          : "A record already exists for this civil servant, but no certificates have been uploaded. Please upload the required documents to complete the registration.",
        action: hasCertificates ? "record_exists" : "upload_documents",
        data: existingServant,
      });
    }

    let createdServant;

    await session.withTransaction(async () => {
      const counter = await Counter.findOneAndUpdate(
        {
          serviceRegion,
          serviceArea: normalizedServiceArea,
        },
        {
          $inc: { sequence: 1 },
        },
        {
          new: true,
          upsert: true,
          setDefaultsOnInsert: true,
          session,
        },
      );

      const serviceRegionCode = serviceRegion.toUpperCase();

      const serviceAreaCode = normalizedServiceArea
        .substring(0, 3)
        .toUpperCase();

      const applicantID = [
        "BY",
        "LGSC",
        serviceRegionCode,
        serviceAreaCode,
        counter.sequence.toString().padStart(3, "0"),
      ].join("/");

      const servant = new Servant({
        ...payload,

        serviceArea: normalizedServiceArea,
        applicantID,

        currentStep: 1,
        completedSteps: [],
        lastSavedStep: 1,
        completionPercentage: 0,

        formStatus: "draft",
        documentsSelected: false,
        isComplete: false,

        // Ownership and audit information
        admin: userId,
        createdBy: userId,
        lastUpdatedBy: userId,

        activityLogs: [
          {
            action: "draft_created",
            performedBy: userId,
            details: "Civil servant registration started.",
          },
        ],
      });

      await servant.save({ session });

      const user = await User.findByIdAndUpdate(
        userId,
        {
          $inc: {
            "statistics.totalServants": 1,
            "statistics.totalDrafts": 1,
          },
        },
        {
          new: true,
          session,
        },
      );

      if (!user) {
        throw new Error("Authenticated user account not found.");
      }

      createdServant = servant;
    });

    return res.status(201).json({
      success: true,
      message: "Personal information saved successfully.",
      data: createdServant,
    });
  } catch (error) {
    return next(error);
  } finally {
    await session.endSession();
  }
};
