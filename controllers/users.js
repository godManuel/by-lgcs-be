const User = require("../models/User.js");
const Servant = require("../models/Servant.js");
const asyncHandler = require("../middlewares/async.js");
const ErrorResponse = require("../utils/errorResponse.js");
const { sendEmail } = require("../utils/sendEmail");
const { LGAs, RDAs } = require("../config/serviceAreas.js");
const {
  buildDateMatch,
  getServiceAreaLabel,
  validateRegion,
  classifyRegionalShare,
} = require("../utils/dashboard.js");
const {
  buildServantMatch,
  buildLocationAggregation,
  retirementDateExpression,
} = require("../utils/dashboardAggregation.js");

// @DESC        Register Superadmin
// @ROUTE       POST  /api/v1/users/register-superadmin
// @ACCESS      Private
exports.registerSuperAdmin = asyncHandler(async (req, res, next) => {
  const { email } = req.body;

  let user = await User.findOne({ email });
  if (user) return next(new ErrorResponse("User already exists", 400));

  user = await User.create({
    firstName: req.body.firstName,
    lastName: req.body.lastName,
    email: req.body.email,
    password: req.body.password,
    role: "superadmin",
  });
  await user.save();

  res.status(200).json({
    success: true,
    data: {
      email: user.email,
      role: user.role,
      firstName: user.firstName,
      lastName: user.lastName,
    },
  });
});

// @DESC        Register Admin
// @ROUTE       POST  /api/v1/users/add-admin
// @ACCESS      Private
// exports.addAdmin = asyncHandler(async (req, res, next) => {
//   const { email, assignedLGAs, assignedRDAs } = req.body;

//   let user = await User.findOne({ email });
//   if (user) return next(new ErrorResponse("User already exists", 400));

//   let updateFields = {};

//   if (assignedLGAs) {
//     const invalidLGAs = assignedLGAs.filter((lgaKey) => !(lgaKey in LGAs));
//     if (invalidLGAs.length > 0) {
//       return next(
//         new ErrorResponse(
//           `Invalid assignedLGAs provided: ${invalidLGAs.join(", ")}`,
//           400,
//         ),
//       );
//     }
//     updateFields.assignedLGAs = assignedLGAs.map((lgaKey) => LGAs[lgaKey]);
//   }

//   if (assignedRDAs) {
//     const invalidRDAs = assignedRDAs.filter((rdaKey) => !(rdaKey in RDAs));
//     if (invalidRDAs.length > 0) {
//       return next(
//         new ErrorResponse(
//           `Invalid assignedRDAs provided: ${invalidRDAs.join(", ")}`,
//           400,
//         ),
//       );
//     }
//     updateFields.assignedRDAs = assignedRDAs.map((rdaKey) => RDAs[rdaKey]);
//   }

//   if (Object.keys(updateFields).length === 0) {
//     return next(
//       new ErrorResponse(
//         "Only assignedLGAs or assignedRDAs can be updated",
//         400,
//       ),
//     );
//   }

//   user = await User.create({
//     email: req.body.email,
//     firstName: req.body.firstName,
//     lastName: req.body.lastName,
//     password: req.body.password,
//     assignedLGAs: updateFields.assignedLGAs || [],
//     assignedRDAs: updateFields.assignedRDAs || [],
//   });

//   await user.save();

//   try {
//     await sendEmail(user.email, "Invitation as Admin", "invite-admin", {
//       name: user.firstName,
//       email: user.email,
//       password: req.body.password,
//     });

//     res.status(200).json({
//       success: true,
//       data: {
//         email: user.email,
//         role: user.role,
//         message: "A confirmation code has been sent to your email",
//       },
//     });
//   } catch (error) {
//     console.log(error);
//     return next(new ErrorResponse("Email could not be sent", 500));
//   }
// });
exports.addAdmin = asyncHandler(async (req, res, next) => {
  const {
    email,
    assignedLGA,
    firstName,
    lastName,
    password,
    role = "admin",
  } = req.body;

  // Only superadmins can create administrators or commissioners.
  if (req.user.role !== "superadmin") {
    return next(
      new ErrorResponse("You are not authorized to perform this action", 403),
    );
  }

  // Only these two roles can be created through this controller.
  if (!["admin", "commissioner"].includes(role)) {
    return next(
      new ErrorResponse("Role must be either admin or commissioner", 400),
    );
  }

  const normalizedEmail =
    typeof email === "string" ? email.trim().toLowerCase() : "";

  if (!normalizedEmail || !firstName || !lastName || !password) {
    return next(
      new ErrorResponse(
        "Email, first name, last name and password are required",
        400,
      ),
    );
  }

  const existingUser = await User.findOne({ email: normalizedEmail });

  if (existingUser) {
    return next(new ErrorResponse("User already exists", 400));
  }

  let assignedLGAName = null;

  // An admin must be assigned to one valid LGA.
  if (role === "admin") {
    if (typeof assignedLGA !== "string" || !assignedLGA.trim()) {
      return next(
        new ErrorResponse("assignedLGA is required for an admin", 400),
      );
    }

    const lgaKey = assignedLGA.trim().toLowerCase();

    if (!Object.prototype.hasOwnProperty.call(LGAs, lgaKey)) {
      return next(
        new ErrorResponse(`Invalid assignedLGA provided: ${assignedLGA}`, 400),
      );
    }

    assignedLGAName = LGAs[lgaKey];
  }

  // Commissioners do not receive a single-LGA assignment.
  // Their access to all LGAs is handled by the authorization helpers.
  const roleLabel =
    role === "commissioner" ? "Commissioner" : "LGA Administrator";

  const assignmentMessage =
    role === "commissioner"
      ? "You have been granted administrative access to civil servant records across all Local Government Areas (LGAs)."
      : `Your assigned Local Government Area (LGA) is: <strong>${assignedLGAName}</strong>.`;

  const message = `Congratulations! You have been appointed as a ${roleLabel} on the Civil Servant Management System.

  ${assignmentMessage}

  As a ${roleLabel.toLowerCase()}, you are responsible for carrying out administrative duties within your authorized jurisdiction.

  Please log in using the credentials provided in this email.

  We wish you success in your new role.`;

  let user;

  try {
    user = await User.create({
      email: normalizedEmail,
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      password,
      assignedLGA: assignedLGAName,
      role,
    });

    await sendEmail(user.email, `Invitation as ${roleLabel}`, "invite-admin", {
      name: user.firstName,
      email: user.email,
      password,
      roleLabel,
      message,
    });
  } catch (error) {
    console.error("Administrator invitation error:", error);

    // Remove the newly created account if its invitation email fails.
    if (user?._id) {
      await User.findByIdAndDelete(user._id);
    }

    return next(
      new ErrorResponse(
        user
          ? "Invitation email could not be sent"
          : "Account could not be created",
        500,
      ),
    );
  }

  // Track the account under the superadmin who created it.
  await User.findByIdAndUpdate(req.user._id, {
    $addToSet: {
      admins: user._id,
    },
  });

  return res.status(201).json({
    success: true,
    data: {
      _id: user._id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role,
      assignedLGA: user.assignedLGA,
      message: `${roleLabel} account created successfully`,
    },
  });
});

exports.getDashboardOverview = asyncHandler(async (req, res) => {
  const now = new Date();

  const retirementDeadline = new Date(now);
  retirementDeadline.setFullYear(retirementDeadline.getFullYear() + 1);

  // const completedMatch = {
  //   formStatus: "completed",
  //   isComplete: true,
  // };

  const [totalServants, duePromotions, retiringSoon, totalAdministrators] =
    await Promise.all([
      // Total completed civil servants
      Servant.countDocuments(),

      // Servants whose promotion date has arrived or passed
      Servant.countDocuments({
        // ...completedMatch,
        isRetired: false,
        duePromDate: {
          $ne: null,
          $lte: now,
        },
      }),

      // Servants approaching retirement within 12 months
      Servant.aggregate([
        {
          $match: {
            // ...completedMatch,
            isRetired: false,
            $or: [
              {
                retireByAge: {
                  $gte: now,
                  $lte: retirementDeadline,
                },
              },
              {
                retireByService: {
                  $gte: now,
                  $lte: retirementDeadline,
                },
              },
            ],
          },
        },
        {
          $count: "total",
        },
      ]),

      // Administrators excluding the superadmin
      User.countDocuments({
        role: {
          $in: ["admin", "coordinator"],
        },
      }),
    ]);

  const retirementCount = retiringSoon[0]?.total || 0;

  return res.status(200).json({
    success: true,
    data: {
      totalCivilServants: totalServants,
      duePromotions,
      retiringSoon: retirementCount,
      totalAdministrators,
      totalRecords: totalServants,
    },
  });
});

exports.getTopLocations = asyncHandler(async (req, res) => {
  const { period = "7d", region = "RDA", limit = 10 } = req.query;

  // Validate region
  validateRegion(region);

  // Validate period
  buildDateMatch(period);

  const parsedLimit = Number(limit);

  if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 50) {
    return res.status(400).json({
      success: false,
      message: "Limit must be an integer between 1 and 50.",
    });
  }

  const results = await Servant.aggregate(
    buildLocationAggregation({
      period,
      region,
    }),
  );

  const totalRecords = results.reduce(
    (total, record) => total + record.count,
    0,
  );

  const locations = results.slice(0, parsedLimit).map((record) => ({
    serviceRegion: record._id.region,
    serviceArea: record._id.area,
    name: getServiceAreaLabel(record._id.region, record._id.area),
    count: record.count,
    percentage: totalRecords
      ? Number(((record.count / totalRecords) * 100).toFixed(2))
      : 0,
  }));

  return res.status(200).json({
    success: true,
    data: {
      period,
      region,
      totalRecords,
      locations,
    },
  });
});

exports.getRegionalShare = asyncHandler(async (req, res) => {
  const { period = "all" } = req.query;

  // Validate period
  buildDateMatch(period);

  const results = await Servant.aggregate(
    buildLocationAggregation({
      period,
    }),
  );

  const totalRecords = results.reduce(
    (total, record) => total + record.count,
    0,
  );

  const regionalRecords = results.map((record) => ({
    serviceRegion: record._id.region,
    serviceArea: record._id.area,
    name: getServiceAreaLabel(record._id.region, record._id.area),
    count: record.count,
    percentage: totalRecords
      ? Number(((record.count / totalRecords) * 100).toFixed(2))
      : 0,
  }));

  const classifiedRecords = classifyRegionalShare(regionalRecords);

  const categories = ["High", "Medium", "Average", "Low"];

  const summary = categories.map((category) => {
    const matchingRecords = classifiedRecords.filter(
      (record) => record.category === category,
    );

    const count = matchingRecords.reduce(
      (total, record) => total + record.count,
      0,
    );

    return {
      category,
      count,
      percentage: totalRecords
        ? Number(((count / totalRecords) * 100).toFixed(2))
        : 0,
      areas: matchingRecords.length,
    };
  });

  return res.status(200).json({
    success: true,
    data: {
      period,
      totalRecords,
      summary,
      locations: classifiedRecords,
    },
  });
});

// @DESC        Register Superadmin
// @ROUTE       POST  /api/v1/users/add-admin
// @ACCESS      Private
exports.addCoordinator = asyncHandler(async (req, res, next) => {
  const { email, firstName, lastName, password } = req.body;

  let user = await User.findOne({ email });

  if (user) {
    return next(new ErrorResponse("User already exists", 400));
  }

  const assignedLGA = req.user.assignedLGA;

  if (!assignedLGA) {
    return next(
      new ErrorResponse("Your account is not assigned to any LGA.", 400),
    );
  }

  const message = `
  Congratulations! You have been appointed as a <strong>Coordinator</strong> on the Civil Servant Management System.

  Your assigned Local Government Area (LGA):<strong> ${assignedLGA}</strong>

  As a Coordinator, you will support the administration of civil servant records and other assigned activities within your Local Government Area.

  Please log in using the credentials provided in this email.

  We wish you every success in your new role.

`;

  user = await User.create({
    email,
    firstName,
    lastName,
    password,
    assignedLGA,
    role: "coordinator",
  });

  await User.findByIdAndUpdate(
    req.user._id,
    {
      $push: {
        coordinators: user._id,
      },
    },
    { new: true },
  );

  try {
    await sendEmail(user.email, "Invitation as Coordinator", "invite-admin", {
      name: user.firstName,
      email: user.email,
      password,
      message,
    });

    res.status(201).json({
      success: true,
      data: {
        email: user.email,
        role: user.role,
        firstName: user.firstName,
        lastName: user.lastName,
        assignedLGA: user.assignedLGA,
        statistics: user.statistics,
        message: "Coordinator account created successfully.",
      },
    });
  } catch (error) {
    console.error(error);

    // Optional: remove the created user if the email fails
    await User.findByIdAndDelete(user._id);

    await User.findByIdAndUpdate(req.user._id, {
      $pull: {
        coordinators: user._id,
      },
    });

    return next(new ErrorResponse("Email could not be sent", 500));
  }
});

// @DESC        Get all users with role of admin. Only allowed for Superadmin
// @ROUTE       GET /api/v1/users/admins
// @ACCESS      Private (Superadmin only)
exports.getAllAdmins = asyncHandler(async (req, res, next) => {
  const admins = await User.find({ role: "admin" }).select("-password");
  if (!admins) return next(new ErrorResponse("No admins yet!"), 404);

  res.status(200).json({
    success: true,
    data: admins,
  });
});

// @DESC        Update an admin's details. Only allowed for Superadmin
// @ROUTE       PUT /api/v1/users/admins/:id
// @ACCESS      Private (Superadmin only)
exports.updateAdmin = asyncHandler(async (req, res, next) => {
  const { email, assignedLGAs, assignedRDAs } = req.body;
  if (!email) return next(new ErrorResponse("No admin selected", 400));

  let updateFields = {};

  // const parseAssignedLGAs = JSON.parse(assignedLGAs)
  // const parseAssignedRDAs = JSON.parse(assignedRDAs)

  if (assignedLGAs) {
    const invalidLGAs = assignedLGAs.filter((lgaKey) => !(lgaKey in LGAs));
    if (invalidLGAs.length > 0) {
      return next(
        new ErrorResponse(
          `Invalid assignedLGAs provided: ${invalidLGAs.join(", ")}`,
          400,
        ),
      );
    }
    updateFields.assignedLGAs = assignedLGAs.map((lgaKey) => LGAs[lgaKey]);
  }

  if (assignedRDAs) {
    const invalidRDAs = assignedRDAs.filter((rdaKey) => !(rdaKey in RDAs));
    if (invalidRDAs.length > 0) {
      return next(
        new ErrorResponse(
          `Invalid assignedRDAs provided: ${invalidRDAs.join(", ")}`,
          400,
        ),
      );
    }
    updateFields.assignedRDAs = assignedRDAs.map((rdaKey) => RDAs[rdaKey]);
  }

  if (Object.keys(updateFields).length === 0) {
    return next(
      new ErrorResponse(
        "Only assignedLGAs or assignedRDAs can be updated",
        400,
      ),
    );
  }

  const admin = await User.findOneAndUpdate(
    { email: email, role: "admin" },
    { $addToSet: updateFields },
    { new: true, runValidators: true },
  ).select("-password");

  if (!admin) {
    return next(new ErrorResponse("Admin not found", 404));
  }

  res.status(200).json({
    success: true,
    data: admin,
  });
});

// @DESC        Remove assignedLGAs or assignedRDAs from an admin
// @ROUTE       PUT /api/v1/users/admins/remove-areas
// @ACCESS      Private (Superadmin only)
exports.removeAdminAreas = asyncHandler(async (req, res, next) => {
  const { email, removeLGAs, removeRDAs } = req.body;
  if (!email) return next(new ErrorResponse("No admin selected", 400));

  // Find the admin first
  const admin = await User.findOne({ email: email, role: "admin" });
  if (!admin) {
    return next(new ErrorResponse("Admin not found", 404));
  }

  let update = {};

  // Check LGAs
  if (removeLGAs && removeLGAs.length > 0) {
    const invalidLGAs = removeLGAs.filter((lgaKey) => !(lgaKey in LGAs));
    if (invalidLGAs.length > 0) {
      return next(
        new ErrorResponse(
          `Invalid LGAs provided: ${invalidLGAs.join(", ")}`,
          400,
        ),
      );
    }
    const lgaValues = removeLGAs.map((lgaKey) => LGAs[lgaKey]);
    const notAssignedLGAs = lgaValues.filter(
      (lga) => !admin.assignedLGAs.includes(lga),
    );
    if (notAssignedLGAs.length > 0) {
      return next(
        new ErrorResponse(
          `Some LGAs are not assigned to this admin: ${notAssignedLGAs.join(
            ", ",
          )}`,
          400,
        ),
      );
    }
    update["assignedLGAs"] = { $in: lgaValues };
  }

  // Check RDAs
  if (removeRDAs && removeRDAs.length > 0) {
    const invalidRDAs = removeRDAs.filter((rdaKey) => !(rdaKey in RDAs));
    if (invalidRDAs.length > 0) {
      return next(
        new ErrorResponse(
          `Invalid RDAs provided: ${invalidRDAs.join(", ")}`,
          400,
        ),
      );
    }
    const rdaValues = removeRDAs.map((rdaKey) => RDAs[rdaKey]);
    const notAssignedRDAs = rdaValues.filter(
      (rda) => !admin.assignedRDAs.includes(rda),
    );
    if (notAssignedRDAs.length > 0) {
      return next(
        new ErrorResponse(
          `Some RDAs are not assigned to this admin: ${notAssignedRDAs.join(
            ", ",
          )}`,
          400,
        ),
      );
    }
    update["assignedRDAs"] = { $in: rdaValues };
  }

  if (Object.keys(update).length === 0) {
    return next(new ErrorResponse("No LGAs or RDAs provided for removal", 400));
  }

  const updatedAdmin = await User.findOneAndUpdate(
    { email: email, role: "admin" },
    { $pull: update },
    { new: true },
  ).select("-password");

  res.status(200).json({
    success: true,
    message: "Areas removed successfully",
    data: updatedAdmin,
  });
});

exports.fixServiceArea = asyncHandler(async (req, res) => {
  try {
    const BATCH_SIZE = 20;
    const query = { serviceArea: "Alabiri (Ekeremor)" };
    const totalToUpdate = await Servant.countDocuments(query);
    console.log(`Total records to update: ${totalToUpdate}`);

    if (totalToUpdate === 0) {
      return res.status(200).json({ message: "No records to update." });
    }

    const totalBatches = Math.ceil(totalToUpdate / BATCH_SIZE);
    let updatedCount = 0;

    for (let i = 0; i < totalBatches; i++) {
      const users = await Servant.find(query).limit(BATCH_SIZE);

      const userIds = users.map((user) => user._id);

      await Servant.updateMany(
        { _id: { $in: userIds } },
        { $set: { serviceArea: "Aleibiri (Ekeremor)" } },
      );

      updatedCount += users.length;

      // Optional: Introduce a small delay to prevent DB overload
      await new Promise((resolve) => setTimeout(resolve, 100)); // 100ms delay
    }

    return res.status(200).json({
      message: `Successfully updated ${updatedCount} records from "Alaibiri (Ekeremor)" to "Aleibiri (Ekeremor)".`,
    });
  } catch (error) {
    console.error("Error updating serviceArea:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
});

exports.deleteAdmin = asyncHandler(async (req, res, next) => {
  const { email } = req.query;
  if (!email) return next(new ErrorResponse("No admin selected", 400));

  const admin = await User.findOneAndDelete({ email, role: "admin" });
  if (!admin) {
    return next(new ErrorResponse("Admin not found", 404));
  }

  res.status(200).json({
    success: true,
    message: "Admin removed successfully",
    data: {},
  });
});

exports.deleteCoordinator = asyncHandler(async (req, res, next) => {
  const { email } = req.query;
  if (!email) return next(new ErrorResponse("No coordinator selected", 400));

  const coordinator = await User.findOneAndDelete({
    email,
    role: "coordinator",
  });
  if (!coordinator) {
    return next(new ErrorResponse("Coordinator not found", 404));
  }

  res.status(200).json({
    success: true,
    message: "Coordinator removed successfully",
    data: {},
  });
});
