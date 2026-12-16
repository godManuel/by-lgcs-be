const fs = require("fs");
const path = require("path");
const Handlebars = require("handlebars");
const nodemailer = require("nodemailer");

const EMAIL_TEMPLATES_DIR = path.resolve(process.cwd(), "views/emails");

// Gmail SMTP transporter
const transporter = nodemailer.createTransport({
  service: "gmail",

  auth: {
    user: process.env.AUTH_EMAIL,
    pass: process.env.AUTH_PASS,
  },

  connectionTimeout: 30000,
  greetingTimeout: 30000,
  socketTimeout: 60000,
});

/**
 * Render an existing Handlebars email template.
 */
const renderEmailTemplate = async (template, context = {}) => {
  if (!template || typeof template !== "string") {
    throw new Error("A valid email template name is required.");
  }

  // Prevent directory traversal.
  const templateName = path.basename(template, ".hbs");

  if (templateName !== template.replace(/\.hbs$/i, "")) {
    throw new Error("Invalid email template name.");
  }

  const templatePath = path.join(EMAIL_TEMPLATES_DIR, `${templateName}.hbs`);

  if (!fs.existsSync(templatePath)) {
    throw new Error(`Email template not found: ${templateName}`);
  }

  const templateSource = await fs.promises.readFile(templatePath, "utf8");

  const compiledTemplate = Handlebars.compile(templateSource);

  return compiledTemplate(context);
};

/**
 * Send transactional emails through Gmail SMTP using Nodemailer.
 *
 * @param {string|string[]} to - Recipient email address(es)
 * @param {string} subject - Email subject
 * @param {string} template - Handlebars template name
 * @param {object} context - Template variables
 */
exports.sendEmail = async (to, subject, template, context = {}) => {
  try {
    const senderEmail = process.env.AUTH_EMAIL;
    const senderName = process.env.FROM_NAME || "BYLGSC";

    if (!senderEmail || !process.env.GMAIL_APP_PASSWORD) {
      throw new Error("Gmail SMTP configuration is incomplete.");
    }

    if (!to || !subject || !template) {
      throw new Error("Recipient, subject, and template are required.");
    }

    // Render Handlebars template.
    const htmlContent = await renderEmailTemplate(template, context);

    // Support both single and multiple recipients.
    const recipients = (Array.isArray(to) ? to : [to]).map((email) => {
      if (typeof email !== "string" || !email.trim()) {
        throw new Error("Invalid recipient email address.");
      }

      return email.trim();
    });

    const mailOptions = {
      from: {
        name: senderName,
        address: senderEmail,
      },

      to: recipients,

      subject,

      html: htmlContent,
    };

    const info = await transporter.sendMail(mailOptions);

    console.log("Transactional email sent successfully:", {
      messageId: info.messageId,
      recipients: recipients.length,
      accepted: info.accepted,
      rejected: info.rejected,
    });

    return info;
  } catch (error) {
    console.error("Email sending failed:", {
      message: error.message,
      code: error.code,
      command: error.command,
    });

    throw error;
  }
};
