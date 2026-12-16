const { normalizeServiceArea } = require("./normalizeServiceArea");
const { parseBooleanFields } = require("./parseBooleanFields");

const booleanFields = [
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

module.exports = (body, photo = null) => {
  // Avoid mutating the original request body
  const data = { ...body };

  // Backward compatibility with the old API field name
  if (data.hasJChew === undefined && data.hasJchew !== undefined) {
    data.hasJChew = data.hasJchew;
  }

  parseBooleanFields(data, booleanFields);

  const normalized = normalizeServiceArea(data.serviceRegion, data.serviceArea);

  if (!normalized) {
    const error = new Error(
      `Invalid service area "${data.serviceArea}" for region "${data.serviceRegion}".`,
    );

    error.statusCode = 400;
    throw error;
  }

  return {
    // Service information
    serviceRegion: data.serviceRegion,
    serviceArea: normalized.value,

    // Personal information
    firstName: data.firstName,
    middleName: data.middleName,
    lastName: data.lastName,
    sex: data.sex,
    phone: data.phone,
    dateOfBirth: data.dateOfBirth,
    originLGA: data.originLGA,

    // Employment information
    firstApptDate: data.firstApptDate,
    lastPromDate: data.lastPromDate,
    duePromDate: data.duePromDate,
    retireByAge: data.retireByAge,
    retireByService: data.retireByService,
    qualification: data.qualification,
    department: data.department,
    currentRank: data.currentRank,
    currentGradeLevel: data.currentGradeLevel,

    // Document selections
    hasFirstApptLetter: data.hasFirstApptLetter,
    hasConfirmationLetter: data.hasConfirmationLetter,
    hasLastPromLetter: data.hasLastPromLetter,
    hasProfessionalCert: data.hasProfessionalCert,
    hasFSLC: data.hasFSLC,
    hasSSCE: data.hasSSCE,
    hasNCE: data.hasNCE,
    hasOND: data.hasOND,
    hasHND: data.hasHND,
    hasBL: data.hasBL,
    hasBachelorsDegree: data.hasBachelorsDegree,
    hasLLB: data.hasLLB,
    hasLLD: data.hasLLD,
    hasLLM: data.hasLLM,
    hasNabteb: data.hasNabteb,
    hasNabtebAdvanced: data.hasNabtebAdvanced,
    hasJChew: data.hasJChew,
    hasChew: data.hasChew,
    hasFirstDegree: data.hasFirstDegree,
    hasNYSCORExemptionLetter: data.hasNYSCORExemptionLetter,
    hasAgeDeclarationORBirthCert: data.hasAgeDeclarationORBirthCert,
    hasLGACert: data.hasLGACert,
    hasChangeOfName: data.hasChangeOfName,
    hasAnyOtherCert: data.hasAnyOtherCert,
    hasPGD: data.hasPGD,
    hasMasters: data.hasMasters,
    hasPhD: data.hasPhD,
    hasTradeTestOne: data.hasTradeTestOne,
    hasTradeTestTwo: data.hasTradeTestTwo,
    hasTradeTestThree: data.hasTradeTestThree,
    hasCertificate: data.hasCertificate,

    // Only accept this from a trusted server-side argument
    ...(photo ? { displayPhoto: photo } : {}),
  };
};
