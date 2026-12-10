const mongoose = require("mongoose");
const fs = require("fs");
const Servant = require("../models/Servant.js");
const User = require("../models/User.js");
const asyncHandler = require("../middlewares/async.js");
const ErrorResponse = require("../utils/errorResponse.js");
const cloudinary = require("../utils/cloudinary.js");
const { getRetirementStatus } = require("../utils/retireStatus.js");
const { createDraft } = require("../utils/createFormDraft.js");
const escapeRegex = require("../utils/escapeRegex");

const {
  canAccessServant,
  getServantAccessFilter,
  addServantActivity,
} = require("../utils/servantHelpers.js");

const removeLocalFile = (filePath) => {
  if (filePath && fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
};

const removeLocalFiles = (files = []) => {
  files.forEach((file) => removeLocalFile(file.path));
};

const getServantId = (req) => req.params.id || req.params.servantId;

const documentSelectionFields = [
  "hasFirstApptLetter",
  "hasConfirmationLetter",
  "hasLastPromLetter",
  "hasProfessionalCert",
  "hasFSLC",
  "hasSSCE",
  "hasNCE",
  "hasOND",
  "hasHND",
  "hasBL",
  "hasBachelorsDegree",
  "hasLLB",
  "hasLLD",
  "hasLLM",
  "hasNabteb",
  "hasNabtebAdvanced",
  "hasJChew",
  "hasChew",
  "hasFirstDegree",
  "hasNYSCORExemptionLetter",
  "hasAgeDeclarationORBirthCert",
  "hasLGACert",
  "hasChangeOfName",
  "hasAnyOtherCert",
  "hasPGD",
  "hasMasters",
  "hasPhD",
  "hasTradeTestOne",
  "hasTradeTestTwo",
  "hasTradeTestThree",
  "hasCertificate",
];

const personalInformationFields = [
  "firstName",
  "middleName",
  "lastName",
  "sex",
  "phone",
  "dateOfBirth",
  "originLGA",
  "firstApptDate",
  "lastPromDate",
  "duePromDate",
  "retireByAge",
  "retireByService",
  "qualification",
  "department",
  "currentRank",
  "currentGradeLevel",
];

const pickFields = (body, allowedFields) => {
  return Object.fromEntries(
    allowedFields
      .filter((field) => Object.prototype.hasOwnProperty.call(body, field))
      .map((field) => [field, body[field]]),
  );
};

exports.addPersonalInformation = asyncHandler(async (req, res, next) => {
  return createDraft(req, res, next);
});

exports.uploadBiometricPhoto = asyncHandler(async (req, res, next) => {
  const servant = await Servant.findById(getServantId(req));

  if (!servant) {
    return next(new ErrorResponse("Servant not found", 404));
  }

  // Check access against the servant's saved service area.
  if (!canAccessServant(req.user, servant)) {
    return next(
      new ErrorResponse("You are not authorized to access this servant.", 403),
    );
  }

  if (!req.file) {
    return next(
      new ErrorResponse("Please upload a biometric photograph.", 400),
    );
  }

  let uploadedPhoto;

  try {
    uploadedPhoto = await cloudinary.uploads(req.file.path, "civil-servants");

    servant.displayPhoto = uploadedPhoto.url;
    servant.photoUploadedBy = req.user._id;

    servant.currentStep = Math.max(servant.currentStep || 1, 2);

    addServantActivity(
      servant,
      req.user._id,
      "biometric_photo_uploaded",
      "Civil servant biometric photograph uploaded.",
    );

    await servant.save();

    return res.status(200).json({
      success: true,
      message: "Biometric photo added successfully.",
      data: servant,
    });
  } catch (error) {
    // If the database save fails after Cloudinary succeeds,
    // remove the uploaded image to avoid an orphaned file.
    if (uploadedPhoto?.public_id) {
      await cloudinary.uploader
        .destroy(uploadedPhoto.public_id)
        .catch(() => {});
    }

    return next(
      new ErrorResponse(
        error.message || "Error uploading biometric photograph.",
        500,
      ),
    );
  } finally {
    removeLocalFile(req.file.path);
  }
});

exports.saveSelectedDocuments = asyncHandler(async (req, res, next) => {
  const servant = await Servant.findById(getServantId(req));

  if (!servant) {
    return next(new ErrorResponse("Servant not found", 404));
  }

  if (!canAccessServant(req.user, servant)) {
    return next(
      new ErrorResponse("You are not authorized to access this servant.", 403),
    );
  }

  // Prevent changes to document selection after completion.
  // if (servant.formStatus === "completed") {
  //   return next(
  //     new ErrorResponse(
  //       "Document selection cannot be changed after submission.",
  //       400,
  //     ),
  //   );
  // }

  const selectedDocuments = pickFields(req.body, documentSelectionFields);

  if (!Object.keys(selectedDocuments).length) {
    return next(
      new ErrorResponse(
        "No valid document-selection fields were provided.",
        400,
      ),
    );
  }

  // Update only the approved document-selection fields.
  Object.assign(servant, selectedDocuments);

  // Check whether at least one document has been selected.
  servant.documentsSelected = documentSelectionFields.some(
    (field) => servant[field] === true,
  );

  servant.documentsUpdatedBy = req.user._id;
  servant.currentStep = Math.max(servant.currentStep || 1, 3);

  addServantActivity(
    servant,
    req.user._id,
    "documents_selected",
    "Civil servant document selections updated.",
  );

  await servant.save();

  return res.status(200).json({
    success: true,
    message: "Documents for upload selected successfully.",
    data: servant,
  });
});

exports.submitCivilServant = asyncHandler(async (req, res, next) => {
  const session = await mongoose.startSession();

  try {
    let submittedServant;

    await session.withTransaction(async () => {
      const servant = await Servant.findById(getServantId(req)).session(
        session,
      );

      if (!servant) {
        throw new ErrorResponse("Servant not found", 404);
      }

      if (!canAccessServant(req.user, servant)) {
        throw new ErrorResponse(
          "You are not authorized to access this servant.",
          403,
        );
      }

      // Make submission idempotent. Do not increment statistics again
      // if this servant has already been completed.
      if (servant.formStatus === "completed" || servant.isComplete) {
        submittedServant = servant;
        return;
      }

      // Validate submission requirements before advancing to step 4.
      if (!servant.displayPhoto) {
        throw new ErrorResponse(
          "Please upload a biometric photograph before submitting.",
          400,
        );
      }

      if (
        !servant.documentsSelected &&
        (!servant.certificates || servant.certificates.length === 0)
      ) {
        throw new ErrorResponse(
          "Please select or upload at least one document before submitting.",
          400,
        );
      }

      servant.currentStep = 4;

      addServantActivity(
        servant,
        req.user._id,
        "servant_submitted",
        "Civil servant registration submitted.",
      );

      await servant.save({ session });

      // Your pre-save middleware determines whether the record is complete.
      if (servant.formStatus !== "completed" || !servant.isComplete) {
        throw new ErrorResponse(
          "The servant record does not meet the completion requirements.",
          400,
        );
      }

      servant.completedBy = req.user._id;

      addServantActivity(
        servant,
        req.user._id,
        "servant_completed",
        "Civil servant registration completed successfully.",
      );

      await servant.save({ session });

      // These statistics are updated only on the draft -> completed transition.
      const user = await User.findByIdAndUpdate(
        servant.createdBy || servant.admin,
        {
          $inc: {
            "statistics.completedServants": 1,
            "statistics.totalDrafts": -1,
          },
        },
        {
          new: true,
          session,
        },
      );

      if (!user) {
        throw new Error("Servant creator account could not be found.");
      }

      submittedServant = servant;
    });

    return res.status(200).json({
      success: true,
      status: submittedServant.formStatus,
      progress: submittedServant.progress,
      message:
        submittedServant.formStatus === "completed"
          ? "Civil servant record completed."
          : "Civil servant record has already been submitted.",
      data: submittedServant,
    });
  } finally {
    await session.endSession();
  }
});

exports.getCivilServants = asyncHandler(async (req, res) => {
  const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);

  const limit = Math.min(
    Math.max(Number.parseInt(req.query.limit, 10) || 100, 1),
    100,
  );

  const startIndex = (page - 1) * limit;
  const endIndex = startIndex + limit;

  const accessFilter = getServantAccessFilter(req.user);

  // Build separate match conditions so authorization,
  // search, and other filters cannot overwrite each other.
  const matchConditions = [];

  if (Object.keys(accessFilter).length) {
    matchConditions.push(accessFilter);
  }

  // ==========================================
  // UNIVERSAL SEARCH
  // ==========================================

  if (req.query.search?.trim()) {
    const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    const rawSearch = req.query.search.trim();

    const searchTerms = rawSearch
      .split(/[\s-]+/)
      .filter(Boolean)
      .map(escapeRegex);

    const searchConditions = [
      {
        applicantID: {
          $regex: escapeRegex(rawSearch),
          $options: "i",
        },
      },
    ];

    if (searchTerms.length) {
      searchConditions.push({
        $and: searchTerms.map((term) => ({
          $or: [
            {
              firstName: {
                $regex: term,
                $options: "i",
              },
            },
            {
              middleName: {
                $regex: term,
                $options: "i",
              },
            },
            {
              lastName: {
                $regex: term,
                $options: "i",
              },
            },
          ],
        })),
      });
    }

    matchConditions.push({
      $or: searchConditions,
    });
  }

  // ==========================================
  // GENDER FILTER
  // ==========================================

  // Your original Servant schema uses "sex", not "gender".
  // Accept both query parameter names for compatibility.
  const gender = req.query.gender || req.query.sex;

  if (gender?.trim()) {
    matchConditions.push({
      sex: {
        $regex: `^${gender.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
        $options: "i",
      },
    });
  }

  if (req.query.department?.trim()) {
    const department = req.query.department
      .trim()
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    matchConditions.push({
      department: {
        $regex: department,
        $options: "i",
      },
    });
  }

  const matchStage = matchConditions.length
    ? { $match: { $and: matchConditions } }
    : null;

  const filterPipeline = matchStage ? [matchStage] : [];

  // Count all records matching the filters before pagination.
  const totalResult = await Servant.aggregate([
    ...filterPipeline,
    {
      $count: "total",
    },
  ]);

  const total = totalResult.length ? totalResult[0].total : 0;

  const sort = {};

  if (req.query.sort?.trim()) {
    req.query.sort.split(",").forEach((field) => {
      const trimmedField = field.trim();

      if (!trimmedField) return;

      const descending = trimmedField.startsWith("-");

      const fieldName = descending ? trimmedField.substring(1) : trimmedField;

      // Prevent invalid field names from entering the pipeline.
      if (!/^[a-zA-Z_][a-zA-Z0-9_.]*$/.test(fieldName)) {
        return;
      }

      sort[fieldName] = descending ? -1 : 1;
    });
  }

  if (!Object.keys(sort).length) {
    sort.createdAt = -1;
  }

  // Add a stable secondary sort to prevent records from
  // shifting unpredictably between pages when values tie.
  if (!Object.prototype.hasOwnProperty.call(sort, "_id")) {
    sort._id = -1;
  }

  let projection = null;

  if (req.query.select?.trim()) {
    const fields = req.query.select
      .split(",")
      .map((field) => field.trim())
      .filter((field) => /^[a-zA-Z_][a-zA-Z0-9_.]*$/.test(field));

    if (fields.length) {
      projection = fields.reduce(
        (acc, field) => {
          acc[field] = 1;
          return acc;
        },
        { _id: 1 },
      );
    }
  }

  const aggregatePipeline = [
    ...filterPipeline,

    {
      $sort: sort,
    },
  ];

  if (projection) {
    aggregatePipeline.push({
      $project: projection,
    });
  }

  aggregatePipeline.push(
    {
      $skip: startIndex,
    },
    {
      $limit: limit,
    },
  );

  const results = await Servant.aggregate(aggregatePipeline);

  const data = results.map(getRetirementStatus);

  const pagination = {};

  if (endIndex < total) {
    pagination.next = {
      page: page + 1,
      limit,
    };
  }

  if (startIndex > 0) {
    pagination.prev = {
      page: page - 1,
      limit,
    };
  }

  return res.status(200).json({
    success: true,
    total,
    nbHits: data.length,
    pagination,
    data,
  });
});

exports.getCivilServant = asyncHandler(async (req, res, next) => {
  const servant = await Servant.findById(getServantId(req)).populate([
    { path: "admin", select: "name email role" },
    { path: "createdBy", select: "name email role" },
    { path: "lastUpdatedBy", select: "name email role" },
    { path: "completedBy", select: "name email role" },
    { path: "photoUploadedBy", select: "name email role" },
    { path: "documentsUpdatedBy", select: "name email role" },
    { path: "certificates.uploadedBy", select: "name email role" },
    { path: "activityLogs.performedBy", select: "name email role" },
  ]);

  if (!servant) {
    return next(new ErrorResponse("Civil servant not found.", 404));
  }

  if (!canAccessServant(req.user, servant)) {
    return next(
      new ErrorResponse("You are not authorized to access this servant.", 403),
    );
  }

  return res.status(200).json({
    success: true,
    data: {
      servant: getRetirementStatus(servant),
    },
  });
});

exports.updateCivilServant = asyncHandler(async (req, res, next) => {
  const servant = await Servant.findById(getServantId(req));

  if (!servant) {
    return next(new ErrorResponse("Civil servant not found.", 404));
  }

  if (!canAccessServant(req.user, servant)) {
    return next(
      new ErrorResponse("You are not authorized to access this servant.", 403),
    );
  }

  const updateBody = pickFields(req.body, personalInformationFields);

  if (!Object.keys(updateBody).length) {
    return next(
      new ErrorResponse(
        "No valid personal-information fields were provided.",
        400,
      ),
    );
  }

  // Completed records cannot be changed through this endpoint.
  // if (servant.formStatus === "completed" || servant.isComplete) {
  //   return next(
  //     new ErrorResponse(
  //       "This servant record has been completed and cannot be edited.",
  //       400,
  //     ),
  //   );
  // }

  Object.assign(servant, updateBody);

  addServantActivity(
    servant,
    req.user._id,
    "personal_information_updated",
    "Civil servant personal and employment information updated.",
  );

  await servant.save();

  return res.status(200).json({
    success: true,
    message: "Civil servant information updated successfully.",
    data: servant,
  });
});

exports.deleteCivilServant = asyncHandler(async (req, res, next) => {
  const servant = await Servant.findById(getServantId(req));

  if (!servant) {
    return next(new ErrorResponse("Civil servant not found.", 404));
  }

  if (!canAccessServant(req.user, servant)) {
    return next(
      new ErrorResponse("You are not authorized to access this servant.", 403),
    );
  }

  // Keep deletion auditable by recording the action before removal.
  // For permanent audit history, use a separate ServantActivity collection.
  const servantId = servant._id;

  await Servant.findByIdAndDelete(servantId);

  return res.status(200).json({
    success: true,
    message: "Civil servant deleted successfully.",
  });
});

exports.uploadCerts = asyncHandler(async (req, res, next) => {
  const servant = await Servant.findById(getServantId(req));

  if (!servant) {
    removeLocalFiles(req.files);

    return next(new ErrorResponse("Civil servant not found.", 404));
  }

  if (!canAccessServant(req.user, servant)) {
    removeLocalFiles(req.files);

    return next(
      new ErrorResponse("You are not authorized to access this servant.", 403),
    );
  }

  if (!req.files?.length) {
    return next(new ErrorResponse("Please upload at least one document.", 400));
  }

  if (servant.formStatus === "completed" || servant.isComplete) {
    removeLocalFiles(req.files);

    return next(
      new ErrorResponse(
        "Documents cannot be added after the servant record is completed.",
        400,
      ),
    );
  }

  const parsedNames = Array.isArray(req.body.names)
    ? req.body.names
    : req.body.names
      ? [req.body.names]
      : [];

  const uploadedDocs = [];

  try {
    for (let i = 0; i < req.files.length; i++) {
      const file = req.files[i];

      const uploadResult = await cloudinary.uploads(file.path, {
        folder: "user_documents",
        resource_type: "auto",
      });

      uploadedDocs.push({
        name: parsedNames[i] || `Document ${i + 1}`,
        url: uploadResult.url,
        publicId: uploadResult.public_id,
        uploadedBy: req.user._id,
        uploadedAt: new Date(),
      });
    }

    servant.certificates.push(...uploadedDocs);

    addServantActivity(
      servant,
      req.user._id,
      "certificates_uploaded",
      `${uploadedDocs.length} certificate/document(s) uploaded.`,
    );

    await servant.save();

    await User.findByIdAndUpdate(req.user._id, {
      $inc: {
        "statistics.totalDocumentsUploaded": uploadedDocs.length,
      },
    });

    return res.status(200).json({
      success: true,
      message: "Documents uploaded successfully.",
      data: servant,
    });
  } catch (error) {
    // Remove successfully uploaded Cloudinary files if the database
    // operation fails.
    await Promise.all(
      uploadedDocs
        .filter((document) => document.publicId)
        .map((document) =>
          cloudinary.uploader.destroy(document.publicId).catch(() => {}),
        ),
    );

    return next(
      new ErrorResponse(
        error.message || "An error occurred while uploading documents.",
        500,
      ),
    );
  } finally {
    removeLocalFiles(req.files);
  }
});

exports.getActivityLogs = asyncHandler(async (req, res, next) => {
  const { role } = req.user;

  // Only superadmins, admins and commissioners can view activity logs.
  if (!["superadmin", "admin", "commissioner"].includes(role)) {
    return next(
      new ErrorResponse("You are not authorized to view activity logs.", 403),
    );
  }

  // Pagination
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);

  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 100);

  const skip = (page - 1) * limit;

  // Reuse the centralized servant authorization filter.
  const servantAccessFilter = getServantAccessFilter(req.user);

  // Base servant filter
  const servantMatch = {
    ...servantAccessFilter,
  };

  // Optional search by servant name or applicant ID.
  if (req.query.search?.trim()) {
    const search = escapeRegex(req.query.search.trim());

    servantMatch.$or = [
      { applicantID: { $regex: search, $options: "i" } },
      { firstName: { $regex: search, $options: "i" } },
      { middleName: { $regex: search, $options: "i" } },
      { lastName: { $regex: search, $options: "i" } },
    ];
  }

  // Extract servant activity logs.
  const pipeline = [
    {
      $match: servantMatch,
    },
    {
      $unwind: "$activityLogs",
    },
  ];

  // Optional activity action filter.
  if (req.query.action?.trim()) {
    pipeline.push({
      $match: {
        "activityLogs.action": {
          $regex: escapeRegex(req.query.action.trim()),
          $options: "i",
        },
      },
    });
  }

  // Count matching activity logs before pagination.
  const countResult = await Servant.aggregate([
    ...pipeline,
    {
      $count: "total",
    },
  ]);

  const total = countResult[0]?.total || 0;

  // Retrieve paginated activity logs.
  const logs = await Servant.aggregate([
    ...pipeline,

    {
      $sort: {
        "activityLogs.performedAt": -1,
        _id: -1,
      },
    },

    {
      $skip: skip,
    },

    {
      $limit: limit,
    },

    // Get the user who performed the activity.
    {
      $lookup: {
        from: User.collection.name,
        localField: "activityLogs.performedBy",
        foreignField: "_id",
        as: "performedByUser",
      },
    },

    {
      $unwind: {
        path: "$performedByUser",
        preserveNullAndEmptyArrays: true,
      },
    },

    // Format response.
    {
      $project: {
        _id: 0,

        activity: {
          _id: "$activityLogs._id",
          action: "$activityLogs.action",
          details: "$activityLogs.details",
          performedAt: "$activityLogs.performedAt",
        },

        performedBy: {
          _id: "$performedByUser._id",
          firstName: "$performedByUser.firstName",
          lastName: "$performedByUser.lastName",
          email: "$performedByUser.email",
          role: "$performedByUser.role",
        },

        servant: {
          _id: "$_id",
          applicantID: "$applicantID",
          firstName: "$firstName",
          middleName: "$middleName",
          lastName: "$lastName",
          serviceRegion: "$serviceRegion",
          serviceArea: "$serviceArea",
          createdAt: "$createdAt",
          updatedAt: "$updatedAt",
        },
      },
    },
  ]);

  const totalPages = Math.ceil(total / limit);

  return res.status(200).json({
    success: true,
    total,
    nbHits: logs.length,

    pagination: {
      currentPage: page,
      totalPages,
      limit,

      ...(page < totalPages && {
        next: {
          page: page + 1,
          limit,
        },
      }),

      ...(page > 1 && {
        prev: {
          page: page - 1,
          limit,
        },
      }),
    },

    data: logs,
  });
});
