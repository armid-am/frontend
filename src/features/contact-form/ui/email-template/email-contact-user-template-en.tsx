export const EmailContactTemplateUserEn = ({
  status,
}: {
  status: "success" | "fail";
}) => `
  <div style="width: 100%; max-width: 500px; font-family: Arial;">
    ${
      status === "success"
        ? `<p>We are glad to inform you that your message has been received.</p>
           <p>
             The team at the Identity Foundation will review your message and get back
             to you as soon as possible.
           </p>
           <p>Thank you for your trust and interest.</p>`
        : `<p>Unfortunately, we were unable to deliver your message.</p>
           <p>
             Please try sending it again in a few minutes. If the problem persists,
             write to us directly:
             <a href="mailto:info.armid.am@gmail.com">info.armid.am@gmail.com</a>.
           </p>
           <p>We apologise for the inconvenience.</p>`
    }
    <p>Sincerely, Identity Foundation</p>
  </div>
`;
