import { escapeHtml } from "@/shared/lib/email";

interface EmailTemplateProps {
  email: string;
  phone: string;
  fullName: string;
  message?: string;
  theme?: string;
}

export const EmailContactTemplate = ({
  email,
  phone,
  fullName,
  message,
  theme,
}: EmailTemplateProps) => `
  <table style="width: 100%; max-width: 500px; font-family: Arial;">
    <tbody>
      <tr>
        <td>
          <h2>New Contact Message</h2>
        </td>
      </tr>

      ${
        theme
          ? `<tr>
        <td>
          <strong>📝 Theme:</strong> ${escapeHtml(theme)}
        </td>
      </tr>`
          : ""
      }

      <tr>
        <td>
          <strong>📧 Email:</strong> ${escapeHtml(email)}
        </td>
      </tr>

      <tr>
        <td>
          <strong>📱 Phone:</strong> ${escapeHtml(phone)}
        </td>
      </tr>

      <tr>
        <td>
          <strong>👤 Full name:</strong> ${escapeHtml(fullName)}
        </td>
      </tr>

      <tr>
        <td>
          <strong>💬 Message:</strong> ${escapeHtml(message)}
        </td>
      </tr>

      <tr>
        <td>
          <strong>🕒 Date:</strong>
          ${new Date().toLocaleString("ru-RU", {
            timeZone: "Asia/Yerevan",
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          })}
        </td>
      </tr>
    </tbody>
  </table>
`;
