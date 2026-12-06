const express = require("express");
const router = express.Router();

const {
  registerSuperAdmin,
  addAdmin,
  addCoordinator,
  getAllAdmins,
  updateAdmin,
  removeAdminAreas,
  fixServiceArea,
  deleteAdmin,
  deleteCoordinator,
  getDashboardOverview,
  getTopLocations,
  getRegionalShare,
} = require("../controllers/users");

const { protect, authorize } = require("../middlewares/auth");

// @POST - Create SuperAdmin
router.route("/register-superadmin").post(registerSuperAdmin);

/**
 * @swagger
 * components:
 *  schemas:
 *    User:
 *      type: object
 *      required:
 *          - email
 *          - password
 *      properties:
 *         id:
 *           type: string
 *           description: The auto-generated id of a user
 *         email:
 *           type: string
 *           description: The email address of a user
 *         password:
 *           type: string
 *           description: The password of a user
 *         firstName:
 *          type: string
 *          description: The first name of a user
 *         lastName:
 *          type: string
 *          description: The last name of a user
 *         assignedRDAs:
 *          type: array
 *          items:
 *            type: string
 *          description: The assigned RDA of a user
 *         assignedLGAs:
 *          type: array
 *          items:
 *            type: string
 *          description: The assigned LGA of a user
 *      example:
 *        id: 67eee18f085f05c65793ebcb
 *        email: johndoe@gmail.com
 *        password: 123456
 *        firstName: John
 *        lastName: Doe
 *        assignedRDAs: ['peremabiri', 'southern-ijaw']
 */

/**
 * @swagger
 * components:
 *   securitySchemes:
 *     bearerAuth:
 *       type: http
 *       scheme: bearer
 *       bearerFormat: JWT
 *   schemas:
 *     DashboardLocation:
 *       type: object
 *       properties:
 *         serviceRegion:
 *           type: string
 *           enum: [RDA, LGA]
 *         serviceArea:
 *           type: string
 *         name:
 *           type: string
 *         count:
 *           type: integer
 *         percentage:
 *           type: number
 *           format: float
 *     DashboardOverview:
 *       type: object
 *       properties:
 *         success:
 *           type: boolean
 *         data:
 *           type: object
 *           properties:
 *             totalCivilServants:
 *               type: integer
 *             duePromotions:
 *               type: integer
 *             retiringSoon:
 *               type: integer
 *             totalAdministrators:
 *               type: integer
 *             totalRecords:
 *               type: integer
 *     TopLocationsResponse:
 *       type: object
 *       properties:
 *         success:
 *           type: boolean
 *         data:
 *           type: object
 *           properties:
 *             period:
 *               type: string
 *               enum: [all, 7d, 30d, 90d, 1y]
 *             region:
 *               type: string
 *               enum: [RDA, LGA]
 *             totalRecords:
 *               type: integer
 *             locations:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/DashboardLocation'
 *     RegionalShareResponse:
 *       type: object
 *       properties:
 *         success:
 *           type: boolean
 *         data:
 *           type: object
 *           properties:
 *             period:
 *               type: string
 *               enum: [all, 7d, 30d, 90d, 1y]
 *             totalRecords:
 *               type: integer
 *             summary:
 *               type: array
 *               items:
 *                 type: object
 *                 properties:
 *                   category:
 *                     type: string
 *                     enum: [High, Medium, Average, Low]
 *                   count:
 *                     type: integer
 *                   percentage:
 *                     type: number
 *                     format: float
 *                   areas:
 *                     type: integer
 *             locations:
 *               type: array
 *               items:
 *                 allOf:
 *                   - $ref: '#/components/schemas/DashboardLocation'
 *                   - type: object
 *                     properties:
 *                       category:
 *                         type: string
 *                         enum: [High, Medium, Average, Low]
 */

/**
 * @swagger
 * tags:
 *  name: Users
 *  description: The users managing API
 *
 */

/**
 * @swagger
 * /users/add-admin:
 *  post:
 *    summary: Create a new admin
 *    tags: [Users]
 *    requestBody:
 *      required: true
 *      content:
 *        application/json:
 *          schema:
 *            $ref: '#/components/schemas/User'
 *    responses:
 *      200:
 *        description: Admin successfully created
 *        content:
 *          application/json:
 *            schema:
 *              $ref: '#/components/schemas/User'
 *      500:
 *        description: Some server error
 */
// @POST - Add Admin
router.route("/add-admin").post(protect, authorize("superadmin"), addAdmin);

/**
 * @swagger
 * /users/dashboard/overview:
 *   get:
 *     summary: Get dashboard overview statistics
 *     tags: [Users]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Dashboard overview statistics
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/DashboardOverview'
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Superadmin access required
 */
router
  .route("/dashboard/overview")
  .get(protect, authorize("superadmin"), getDashboardOverview);

/**
 * @swagger
 * /users/dashboard/top-locations:
 *   get:
 *     summary: Get the top service locations
 *     tags: [Users]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: period
 *         schema:
 *           type: string
 *           enum: [all, 7d, 30d, 90d, 1y]
 *           default: 7d
 *         description: Record creation period
 *       - in: query
 *         name: region
 *         schema:
 *           type: string
 *           enum: [RDA, LGA]
 *           default: RDA
 *         description: Service region to rank
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 50
 *           default: 10
 *         description: Maximum number of locations to return
 *     responses:
 *       200:
 *         description: Top service locations
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/TopLocationsResponse'
 *       400:
 *         description: Invalid period, region, or limit
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Superadmin access required
 */
router
  .route("/dashboard/top-locations")
  .get(protect, authorize("superadmin"), getTopLocations);

/**
 * @swagger
 * /users/dashboard/regional-share:
 *   get:
 *     summary: Get regional share and service-area classifications
 *     tags: [Users]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: period
 *         schema:
 *           type: string
 *           enum: [all, 7d, 30d, 90d, 1y]
 *           default: all
 *         description: Record creation period
 *     responses:
 *       200:
 *         description: Regional share summary and classified locations
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/RegionalShareResponse'
 *       400:
 *         description: Invalid period
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Superadmin access required
 */
router
  .route("/dashboard/regional-share")
  .get(protect, authorize("superadmin"), getRegionalShare);

// @POST - Add Coordinator
router
  .route("/add-coordinator")
  .post(protect, authorize("admin"), addCoordinator);

router.route("/admins").get(protect, authorize("superadmin"), getAllAdmins);

router.route("/admins").put(protect, authorize("superadmin"), updateAdmin);

router
  .route("/admins/remove-areas")
  .put(protect, authorize("superadmin"), removeAdminAreas);

router.route("/update-service-areas").put(fixServiceArea);

router.route("/admins/").delete(protect, authorize("superadmin"), deleteAdmin);

router
  .route("/coordinators")
  .delete(protect, authorize("admin"), deleteCoordinator);

module.exports = router;
