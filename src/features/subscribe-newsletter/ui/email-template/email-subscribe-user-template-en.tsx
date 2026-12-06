export const EmailSubscribeTemplateUserEn = ({
  status,
}: {
  status: "success" | "fail";
}) => `
  <div style="width: 100%; max-width: 500px; font-family: Arial;">
    ${
      status === "success"
        ? `<p>
             Dear Community Member, we are pleased to inform you that you have
             successfully subscribed to our newsletter.
           </p>
           <p>
             This will allow you to be among the first to learn about the progress of
             documenting Armenian culture, new films, and other important initiatives.
           </p>
           <p>We thank you for your trust and interest.</p>`
        : `<p>Unfortunately, we were unable to complete your newsletter subscription.</p>
           <p>
             Please try subscribing again in a few minutes. If the problem persists,
             write to us directly:
             <a href="mailto:info.armid.am@gmail.com">info.armid.am@gmail.com</a>.
           </p>
           <p>We apologise for the inconvenience.</p>`
    }
    <p>Sincerely, Identity Foundation</p>
  </div>
`;
