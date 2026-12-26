export const SAMPLES: Record<string, { label: string; raw: string }> = {
  paypal: {
    label: "PayPal warning",
    raw: `From: PayPal Support <support@paypa1-security.com>
Reply-To: billing@random-domain.ru
To: victim@example.com
Subject: Your account has been suspended
Content-Type: text/plain; charset="utf-8"

Dear customer,

We noticed unusual activity. Verify your account within 24 hours:
http://paypa1-security.com/login

PayPal Team
`,
  },
  dhl: {
    label: "DHL parcel",
    raw: `From: DHL <info@dhl-track.top>
To: victim@example.com
Subject: Parcel on hold
Content-Type: text/plain; charset="utf-8"

Your parcel is waiting. Pay the customs fee of 1.99 EUR to receive it:
http://dhl-track.top/pay
`,
  },
  lunch: {
    label: "Lunch with Sam",
    raw: `From: Sam <sam@corp.com>
To: alex@corp.com
Subject: lunch tomorrow
Content-Type: text/plain; charset="utf-8"

Hi Alex, are we still on for lunch tomorrow at noon? The usual place is fine.

Sam
`,
  },
};

// the email that visitors judge on the start page
export const QUIZ = `From: Microsoft Account Team <security@rnicrosoft.com>
To: you@example.com
Subject: New sign-in to your account
Content-Type: text/html; charset="utf-8"

<p>We noticed a new sign-in from Windows. If this was you, you can ignore this email.
If not, check your recent activity:</p>
<p><a href="http://rnicrosoft.com/activity">https://account.microsoft.com/activity</a></p>
`;
