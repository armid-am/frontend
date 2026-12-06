export const EmailDonorTemplateUserEn = ({
  status,
}: {
  status: "success" | "fail";
}) => `
  <div style="width: 100%; max-width: 500px; font-family: Arial;">
    ${
      status === "success"
        ? `<p>Thank you for your trust and support.</p>
           <p>We are pleased to inform you that your donation has been successfully processed.</p>
           <div>
             <p>It will have a significant impact on the work of documenting Armenian culture.</p>
             <p>We are grateful for joining the Identity Foundation community and creating value together.</p>
           </div>`
        : `<p>Unfortunately, your donation could not be processed at this time.</p>
           <p>
             Please try again or verify the accuracy of your payment information.
             If the problem persists, contact us directly at
             <a href="mailto:info.armid.am@gmail.com">info.armid.am@gmail.com</a>.
           </p>
           <p>We appreciate your desire to support the Identity Foundation.</p>`
    }
    <p>Sincerely, Identity Foundation</p>
  </div>
`;
