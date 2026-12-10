const fs = require("fs");
const path = require("path");
const Handlebars = require("handlebars");

const EMAIL_TEMPLATES_DIR = path.resolve(process.cwd(), "views/emails");

const BREVO_API_URL = "https://api.brevo.com/v3/smtp/email";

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
 * Send transactional emails through Brevo API.
 *
 * @param {string|string[]} to - Recipient email address(es)
 * @param {string} subject - Email subject
 * @param {string} template - Handlebars template name
 * @param {object} context - Template variables
 */
exports.sendEmail = async (to, subject, template, context = {}) => {
  try {
    const apiKey = process.env.BREVO_API_KEY;
    const senderEmail = process.env.FROM_EMAIL;
    const senderName = process.env.FROM_NAME;

    if (!apiKey) {
      throw new Error("BREVO_API_KEY is not configured.");
    }

    if (!senderEmail || !senderName) {
      throw new Error("Email sender configuration is incomplete.");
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

      return {
        email: email.trim(),
      };
    });

    const payload = {
      sender: {
        name: senderName,
        email: senderEmail,
      },

      to: recipients,

      subject,

      htmlContent,
    };

    const response = await fetch(BREVO_API_URL, {
      method: "POST",

      headers: {
        accept: "application/json",
        "content-type": "application/json",
        "api-key": apiKey,
      },

      body: JSON.stringify(payload),

      signal: AbortSignal.timeout(60000),
    });

    const responseText = await response.text();

    let result = {};

    try {
      result = responseText ? JSON.parse(responseText) : {};
    } catch {
      result = { message: responseText };
    }

    if (!response.ok) {
      console.error("Brevo API Error:", {
        status: response.status,
        response: result,
      });

      throw new Error(
        result.message ||
          `Brevo API request failed with status ${response.status}`,
      );
    }

    console.log("Transactional email accepted by Brevo:", {
      messageId: result.messageId,
      recipientCount: recipients.length,
    });

    return result;
  } catch (error) {
    console.error("Email sending failed:", {
      message: error.message,
      status: error.status,
    });

    throw error;
  }
};
